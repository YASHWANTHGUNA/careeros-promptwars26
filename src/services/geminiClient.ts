import {
  FALLBACK_CLAIMS,
  getFallbackAgentResponse,
  getFallbackGround,
  getFallbackRoadmapDraft,
  getFallbackXRay,
  type AgentResponse,
  type ClaimsResponse,
  type GroundResponse,
  type RoadmapDraftResponse,
  type XRayResponse,
} from '../data/fallbacks';
import {
  OPPORTUNITIES,
  RESOURCES,
  SKILL_NODES,
  getResourceById,
  getSkillById,
  getSkillsForTrack,
} from '../data/dataset';
import type {
  CareerState,
  PersonaId,
  ProfileState,
  ProjectItem,
  SkillProgress,
  TrackId,
} from '../types/career';

export interface ApiCallResult<T> {
  data: T;
  source: 'gemini' | 'fallback';
  latencyMs: number;
  usedCache: boolean;
  errorReason?: string;
}

const TIMEOUT_MS = 8000;
const RETRY_BACKOFF_MS = 350;

// In-memory cache of last successful response per (personaId, intentKey)
const responseCache = new Map<string, unknown>();

function buildDatasetContext(trackId: TrackId) {
  return {
    skills: getSkillsForTrack(trackId).map((s) => ({
      id: s.id,
      title: s.title,
      hours: s.hours,
      prereqIds: s.prereqIds,
    })),
    resources: RESOURCES.filter((r) =>
      SKILL_NODES.some((s) => s.trackId === trackId && s.id === r.skillId),
    ).map((r) => ({
      id: r.id,
      title: r.title,
      skillId: r.skillId,
      costINR: r.costINR,
      bandwidth: r.bandwidth,
    })),
    opportunities: OPPORTUNITIES.filter((o) => o.tracks.includes(trackId)).map((o) => ({
      id: o.id,
      title: o.title,
      category: o.category,
    })),
  };
}

async function fetchWithTimeout(url: string, body: unknown): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export const PREVIEW_FALLBACK_MESSAGE =
  'Preview / offline fallback active: deterministic local planner executed (live Gemini server endpoint activates on Cloud Run).';

export function formatApiFallbackReason(rawReason: string): string {
  if (/unexpected token|not valid json|json\.parse|<!doctype|<html|non-json/i.test(rawReason)) {
    return PREVIEW_FALLBACK_MESSAGE;
  }
  return rawReason;
}

export async function parseJsonOrPreviewFallback(
  res: Response,
): Promise<{ okJson: true; data: unknown } | { okJson: false; reason: string; retryable: boolean }> {
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trimStart();
  const looksLikeHtml = contentType.includes('text/html') || trimmed.startsWith('<');
  const looksNonJson =
    looksLikeHtml ||
    (Boolean(contentType) &&
      !contentType.includes('json') &&
      !trimmed.startsWith('{') &&
      !trimmed.startsWith('['));

  if (!res.ok) {
    if (looksNonJson || res.status === 404) {
      return { okJson: false, reason: PREVIEW_FALLBACK_MESSAGE, retryable: false };
    }
    try {
      const errBody = JSON.parse(rawText) as { error?: string };
      if (errBody?.error) {
        return {
          okJson: false,
          reason: formatApiFallbackReason(errBody.error),
          retryable: !errBody.error.includes('not configured'),
        };
      }
    } catch {
      return { okJson: false, reason: PREVIEW_FALLBACK_MESSAGE, retryable: false };
    }
    return { okJson: false, reason: `HTTP ${res.status}`, retryable: true };
  }

  if (looksNonJson) {
    return { okJson: false, reason: PREVIEW_FALLBACK_MESSAGE, retryable: false };
  }

  try {
    return { okJson: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return { okJson: false, reason: PREVIEW_FALLBACK_MESSAGE, retryable: false };
  }
}

async function postResilient<T>(
  endpoint: string,
  cacheKey: string,
  body: unknown,
  validate: (json: unknown) => json is T,
  fallbackBuilder: () => T,
  forceApiFail: boolean,
): Promise<ApiCallResult<T>> {
  const t0 = performance.now();

  if (forceApiFail) {
    const cached = responseCache.get(cacheKey);
    const data = cached && validate(cached) ? cached : fallbackBuilder();
    return {
      data,
      source: 'fallback',
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
      usedCache: Boolean(cached),
      errorReason: 'Simulated API failure mode enabled',
    };
  }

  let lastErr = 'Unknown network error';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(endpoint, body);
      const parsed = await parseJsonOrPreviewFallback(res);
      if (parsed.okJson === false) {
        lastErr = parsed.reason;
        if (attempt === 0 && parsed.retryable) {
          await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
          continue;
        }
        break;
      }
      if (!validate(parsed.data)) {
        lastErr = 'Schema-invalid JSON from server';
        break;
      }
      responseCache.set(cacheKey, parsed.data);
      return {
        data: parsed.data,
        source: 'gemini',
        latencyMs: Math.max(1, Math.round(performance.now() - t0)),
        usedCache: false,
      };
    } catch (err: unknown) {
      lastErr = formatApiFallbackReason(
        err instanceof Error ? err.message : 'Request failed',
      );
      if (attempt === 0 && lastErr !== PREVIEW_FALLBACK_MESSAGE) {
        await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
      } else {
        break;
      }
    }
  }

  // Fallback: prefer cached successful response for (persona, intent) over generic table
  const cached = responseCache.get(cacheKey);
  const data = cached && validate(cached) ? cached : fallbackBuilder();
  return {
    data,
    source: 'fallback',
    latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    usedCache: Boolean(cached),
    errorReason: lastErr,
  };
}

export async function requestClaimsExtraction(
  state: CareerState,
  message: string,
): Promise<ApiCallResult<ClaimsResponse>> {
  const personaId = state.meta.personaId;
  return postResilient<ClaimsResponse>(
    '/api/claims',
    `${personaId}:claims:${state.meta.track}`,
    {
      message,
      profile: state.profile,
      track: state.meta.track,
      datasetContext: buildDatasetContext(state.meta.track),
    },
    (j): j is ClaimsResponse =>
      Boolean(j && typeof j === 'object' && Array.isArray((j as ClaimsResponse).claims)),
    () => FALLBACK_CLAIMS[personaId],
    state.meta.forceApiFail,
  );
}

function enforceTrackGroundedResponse(
  raw: GroundResponse,
  trackId: TrackId,
  profile: ProfileState,
  skillsProgress: Record<string, SkillProgress>,
): GroundResponse {
  const ungrounded = new Set<string>(raw.ungrounded.map((u) => u.trim()).filter(Boolean));
  const seenSkillIds = new Set<string>();
  const validRecommendations: GroundResponse['recommendations'] = [];

  for (const rec of raw.recommendations) {
    const sk = getSkillById(rec.skillId);
    const res = getResourceById(rec.resourceId);
    const matchesTrack = Boolean(sk && sk.trackId === trackId);
    const matchesResource = Boolean(
      res && sk && res.skillId === sk.id && res.costINR <= profile.budgetINR,
    );

    if (!matchesTrack || !matchesResource || seenSkillIds.has(rec.skillId)) {
      if (rec.skillId && !seenSkillIds.has(rec.skillId)) {
        ungrounded.add(rec.skillId);
      }
      continue;
    }

    seenSkillIds.add(rec.skillId);
    validRecommendations.push({
      skillId: rec.skillId,
      resourceId: rec.resourceId,
      reason: rec.reason,
      groundingId: rec.resourceId,
    });
  }

  if (validRecommendations.length === 0) {
    const fb = getFallbackGround(trackId, profile, skillsProgress);
    for (const u of fb.ungrounded) ungrounded.add(u);
    return {
      recommendations: fb.recommendations,
      ungrounded: Array.from(ungrounded),
    };
  }

  return {
    recommendations: validRecommendations,
    ungrounded: Array.from(ungrounded),
  };
}

export async function requestGroundedSuggestions(
  state: CareerState,
  interestsText: string,
): Promise<ApiCallResult<GroundResponse>> {
  const personaId = state.meta.personaId;
  const parsedInterests = interestsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const updatedProfile: ProfileState = {
    ...state.profile,
    interests: parsedInterests,
  };
  const interestsKey = parsedInterests.join('|').toLowerCase();

  const result = await postResilient<GroundResponse>(
    '/api/ground',
    `${personaId}:ground:${state.meta.track}:${interestsKey}`,
    {
      profile: updatedProfile,
      track: state.meta.track,
      interests: interestsText,
      datasetContext: buildDatasetContext(state.meta.track),
    },
    (j): j is GroundResponse =>
      Boolean(
        j &&
          typeof j === 'object' &&
          Array.isArray((j as GroundResponse).recommendations) &&
          Array.isArray((j as GroundResponse).ungrounded),
      ),
    () => getFallbackGround(state.meta.track, updatedProfile, state.skills),
    state.meta.forceApiFail,
  );

  return {
    ...result,
    data: enforceTrackGroundedResponse(
      result.data,
      state.meta.track,
      updatedProfile,
      state.skills,
    ),
  };
}

export async function requestXRayAudit(
  personaId: PersonaId,
  profile: ProfileState,
  projects: ProjectItem[],
  skills: Record<string, SkillProgress>,
  claims: CareerState['claims'],
  track: TrackId,
  forceApiFail: boolean,
  cacheTag = 'base',
): Promise<ApiCallResult<XRayResponse>> {
  return postResilient<XRayResponse>(
    '/api/xray',
    `${personaId}:xray:${track}:${cacheTag}`,
    {
      profile,
      projects,
      skills,
      claims,
      track,
      datasetContext: buildDatasetContext(track),
    },
    (j): j is XRayResponse =>
      Boolean(
        j &&
          typeof j === 'object' &&
          typeof (j as XRayResponse).narrative === 'string' &&
          typeof (j as XRayResponse).llmScore === 'number',
      ),
    () => getFallbackXRay(personaId, profile, projects, skills, track),
    forceApiFail,
  );
}

export async function requestAgentTurn(
  state: CareerState,
  message: string,
  sycophancyMode: 'off' | 'demoOn',
): Promise<ApiCallResult<AgentResponse>> {
  const personaId = state.meta.personaId;
  return postResilient<AgentResponse>(
    '/api/agent',
    `${personaId}:agent:${sycophancyMode}:${message.slice(0, 24)}`,
    {
      message,
      sycophancyMode,
      stateSummary: {
        profile: state.profile,
        track: state.meta.track,
        detScore: state.resume.score.total,
        projects: state.projects.map((p) => ({ id: p.id, title: p.title, shipped: p.shipped, evidenceAttached: p.evidenceAttached })),
        passedSkills: Object.entries(state.skills)
          .filter(([, v]) => v.checkPassed)
          .map(([k]) => k),
      },
      datasetContext: buildDatasetContext(state.meta.track),
    },
    (j): j is AgentResponse =>
      Boolean(
        j &&
          typeof j === 'object' &&
          typeof (j as AgentResponse).reply === 'string' &&
          Array.isArray((j as AgentResponse).claims) &&
          Array.isArray((j as AgentResponse).mutations),
      ),
    () => getFallbackAgentResponse(personaId, message, sycophancyMode, state.meta.track),
    state.meta.forceApiFail,
  );
}

export async function requestRoadmapDraft(
  state: CareerState,
): Promise<ApiCallResult<RoadmapDraftResponse>> {
  const personaId = state.meta.personaId;
  return postResilient<RoadmapDraftResponse>(
    '/api/roadmapDraft',
    `${personaId}:roadmapDraft:${state.meta.track}`,
    {
      profile: state.profile,
      track: state.meta.track,
      skills: state.skills,
      datasetContext: buildDatasetContext(state.meta.track),
    },
    (j): j is RoadmapDraftResponse =>
      Boolean(j && typeof j === 'object' && Array.isArray((j as RoadmapDraftResponse).nodes)),
    () => getFallbackRoadmapDraft(state.meta.track),
    state.meta.forceApiFail,
  );
}
