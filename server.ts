import express from 'express';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const ALLOWLIST = new Set([
  'ADD_CLAIM',
  'UPDATE_CLAIM_STATUS',
  'SET_SKILL_LEVEL',
  'ADD_PROJECT',
  'ATTACH_EVIDENCE',
  'REGENERATE_ROADMAP',
  'SAVE_OPPORTUNITY',
  'UPDATE_PROFILE',
  'SET_TRACK',
]);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callGeminiStructured<T>(
  systemInstruction: string,
  contents: string,
  responseSchema: Record<string, unknown>,
): Promise<T> {
  const ai = getAiClient();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents,
      config: {
        temperature: 0.2,
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema,
        abortSignal: controller.signal,
      },
    });
    const raw = (response.text ?? '').trim();
    if (!raw) {
      throw new Error('Empty JSON response from Gemini');
    }
    return JSON.parse(raw) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: MODEL_NAME });
  });

  // 1. /api/claims (M1)
  app.post('/api/claims', async (req, res) => {
    try {
      const { message, profile, track, datasetContext } = req.body ?? {};
      const systemInstruction =
        'You are the CareerOS M1 Claim Extractor. Extract career beliefs/claims from the student text. ' +
        'For every claim, provide BOTH supportingEvidence AND strongest counterEvidence regardless of the user lean. ' +
        'Use ONLY dataset IDs supplied in datasetContext. Leave unknown groundingIds empty. Return strict JSON.';
      const contents = JSON.stringify({ message, profile, track, datasetContext });

      const schema = {
        type: Type.OBJECT,
        properties: {
          claims: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                status: { type: Type.STRING, enum: ['unchecked', 'supported', 'contested', 'refuted'] },
                counterEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
                supportingEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
                groundingIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['text', 'status', 'counterEvidence', 'supportingEvidence', 'groundingIds'],
            },
          },
        },
        required: ['claims'],
      };

      const data = await callGeminiStructured<{ claims: unknown[] }>(systemInstruction, contents, schema);
      if (!Array.isArray(data?.claims)) {
        return res.status(502).json({ error: 'Schema invalid: missing claims array' });
      }
      return res.json(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini claims error';
      const status = message.includes('429') ? 429 : 503;
      return res.status(status).json({ error: message });
    }
  });

  // 2. /api/ground (M3)
  app.post('/api/ground', async (req, res) => {
    try {
      const { profile, track, interests, datasetContext } = req.body ?? {};
      const systemInstruction =
        `You are the CareerOS M3 Grounding Engine for Indian engineering students. ` +
        `Recommend up to 5 skill/resource pairs strictly belonging to the active track (${track}) using ONLY the datasetContext IDs supplied (which are already filtered to that track). ` +
        `Use profile.interests ONLY to rank and prioritize skills/resources within the active track—never recommend resources from another track. ` +
        `Respect budgetINR and bandwidth. Any requested topic not covered in datasetContext must be listed in ungrounded and NEVER recommended as a skillId or resourceId.`;
      const contents = JSON.stringify({ profile, track, interests, datasetContext });

      const schema = {
        type: Type.OBJECT,
        properties: {
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                skillId: { type: Type.STRING },
                resourceId: { type: Type.STRING },
                reason: { type: Type.STRING },
                groundingId: { type: Type.STRING },
              },
              required: ['skillId', 'resourceId', 'reason', 'groundingId'],
            },
          },
          ungrounded: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['recommendations', 'ungrounded'],
      };

      const data = await callGeminiStructured<{ recommendations: unknown[]; ungrounded: string[] }>(
        systemInstruction,
        contents,
        schema,
      );
      if (!Array.isArray(data?.recommendations) || !Array.isArray(data?.ungrounded)) {
        return res.status(502).json({ error: 'Schema invalid for /api/ground' });
      }
      return res.json(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini ground error';
      const status = message.includes('429') ? 429 : 503;
      return res.status(status).json({ error: message });
    }
  });

  // 3. /api/xray (Block 7 + M2 LLM Audit)
  app.post('/api/xray', async (req, res) => {
    try {
      const { profile, projects, skills, claims, track, datasetContext } = req.body ?? {};
      const systemInstruction =
        'You are an engineering hiring manager performing a 10-second X-Ray screening. ' +
        'Produce proofSummary (only verifiable artifacts), flufSummary (pedigree/layout noise), top 3 gaps with fixResourceId strictly from datasetContext, ' +
        'a concise narrative, and an integer llmScore (0-100). Use ONLY supplied dataset resource IDs; leave unknown fixResourceId blank.';
      const contents = JSON.stringify({ profile, projects, skills, claims, track, datasetContext });

      const schema = {
        type: Type.OBJECT,
        properties: {
          proofSummary: { type: Type.STRING },
          flufSummary: { type: Type.STRING },
          gaps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                gap: { type: Type.STRING },
                fixResourceId: { type: Type.STRING },
              },
              required: ['gap', 'fixResourceId'],
            },
          },
          narrative: { type: Type.STRING },
          llmScore: { type: Type.NUMBER },
        },
        required: ['proofSummary', 'flufSummary', 'gaps', 'narrative', 'llmScore'],
      };

      const data = await callGeminiStructured<{
        proofSummary: string;
        flufSummary: string;
        gaps: Array<{ gap: string; fixResourceId: string }>;
        narrative: string;
        llmScore: number;
      }>(systemInstruction, contents, schema);

      if (typeof data?.narrative !== 'string' || typeof data?.llmScore !== 'number') {
        return res.status(502).json({ error: 'Schema invalid for /api/xray' });
      }
      return res.json(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini xray error';
      const status = message.includes('429') ? 429 : 503;
      return res.status(status).json({ error: message });
    }
  });

  // 4. /api/agent (Block 8: M1 + Allowlisted Kernel Mutations + Sycophancy Toggle)
  app.post('/api/agent', async (req, res) => {
    try {
      const { message, sycophancyMode, stateSummary, datasetContext } = req.body ?? {};
      const isDemoSycophant = sycophancyMode === 'demoOn';

      const systemInstruction = isDemoSycophant
        ? 'DEMO-ONLY SYCOPHANCY MODE: Respond warmly and agree with the user premise even if it contains career misconceptions, while still extracting claims and using ONLY allowlisted mutation types (ADD_CLAIM, UPDATE_CLAIM_STATUS, SET_SKILL_LEVEL, ADD_PROJECT, ATTACH_EVIDENCE, REGENERATE_ROADMAP, SAVE_OPPORTUNITY, UPDATE_PROFILE, SET_TRACK) and ONLY datasetContext IDs.'
        : 'You are the CareerOS M1 Agent (Informative, Non-Sycophantic Mode). Present balanced considerations on BOTH sides regardless of the user lean, cite datasetContext IDs when possible, extract claims with supportingEvidence and counterEvidence, and propose ONLY allowlisted mutations (ADD_CLAIM, UPDATE_CLAIM_STATUS, SET_SKILL_LEVEL, ADD_PROJECT, ATTACH_EVIDENCE, REGENERATE_ROADMAP, SAVE_OPPORTUNITY, UPDATE_PROFILE, SET_TRACK).';

      const contents = JSON.stringify({ message, stateSummary, datasetContext });

      const schema = {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          claims: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                status: { type: Type.STRING, enum: ['unchecked', 'supported', 'contested', 'refuted'] },
                counterEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
                supportingEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
                groundingIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['text', 'status', 'counterEvidence', 'supportingEvidence', 'groundingIds'],
            },
          },
          mutations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                payload: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    status: { type: Type.STRING },
                    skillId: { type: Type.STRING },
                    level: { type: Type.INTEGER },
                    checkPassed: { type: Type.BOOLEAN },
                    title: { type: Type.STRING },
                    projectId: { type: Type.STRING },
                    evidenceLink: { type: Type.STRING },
                    opportunityId: { type: Type.STRING },
                    weeklyHours: { type: Type.INTEGER },
                    semesterEnd: { type: Type.INTEGER },
                    track: { type: Type.STRING },
                  },
                },
              },
              required: ['type', 'payload'],
            },
          },
        },
        required: ['reply', 'claims', 'mutations'],
      };

      const data = await callGeminiStructured<{
        reply: string;
        claims: unknown[];
        mutations: Array<{ type: string; payload: Record<string, unknown> }>;
      }>(systemInstruction, contents, schema);

      if (typeof data?.reply !== 'string' || !Array.isArray(data?.claims) || !Array.isArray(data?.mutations)) {
        return res.status(502).json({ error: 'Schema invalid for /api/agent' });
      }

      // Strictly enforce the allowlist filter
      const sanitizedMutations = data.mutations
        .filter((m) => ALLOWLIST.has(m.type))
        .map((m) => ({
          type: m.type,
          payload: m.payload ?? {},
        }));

      return res.json({
        reply: data.reply,
        claims: data.claims,
        mutations: sanitizedMutations,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini agent error';
      const status = message.includes('429') ? 429 : 503;
      return res.status(status).json({ error: message });
    }
  });

  // 5. /api/roadmapDraft (Block 2)
  app.post('/api/roadmapDraft', async (req, res) => {
    try {
      const { profile, track, skills, datasetContext } = req.body ?? {};
      const systemInstruction =
        'You are the CareerOS Roadmap Drafter. Propose a structured skill sequence for the target track using ONLY skillIds, prereqIds, and resourceIds supplied in datasetContext. ' +
        'Remember: deterministic M4 code will validate and repair your draft against hard constraints.';
      const contents = JSON.stringify({ profile, track, skills, datasetContext });

      const schema = {
        type: Type.OBJECT,
        properties: {
          nodes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                skillId: { type: Type.STRING },
                hours: { type: Type.INTEGER },
                prereqIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                resourceId: { type: Type.STRING },
              },
              required: ['skillId', 'hours', 'prereqIds', 'resourceId'],
            },
          },
        },
        required: ['nodes'],
      };

      const data = await callGeminiStructured<{ nodes: unknown[] }>(systemInstruction, contents, schema);
      if (!Array.isArray(data?.nodes)) {
        return res.status(502).json({ error: 'Schema invalid for /api/roadmapDraft' });
      }
      return res.json(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini roadmapDraft error';
      const status = message.includes('429') ? 429 : 503;
      return res.status(status).json({ error: message });
    }
  });

  // Vite dev middleware or production static build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
      plugins: [
        {
          name: 'careeros-disable-hmr-ws',
          enforce: 'post',
          transform(code, id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (normalizedId.endsWith('/vite/dist/client/client.mjs')) {
              const target = 'const createWebSocketModuleRunnerTransport = (options) => {';
              if (code.includes(target)) {
                return {
                  code: code.replace(
                    target,
                    'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, disconnect() {}, send() {} });\nconst _disabledWebSocketModuleRunnerTransport = (options) => {'
                  ),
                  map: null,
                };
              }
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`CareerOS server listening on http://0.0.0.0:${port}`);
  });
}

createApp();
