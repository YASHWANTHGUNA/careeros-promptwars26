import type {
  ClaimStatus,
  PersonaId,
  ProfileState,
  ProjectItem,
  SkillProgress,
  TrackId,
} from '../types/career';
import { RESOURCES, SKILL_NODES, getSkillsForTrack } from './dataset';

export interface ClaimsResponse {
  claims: Array<{
    text: string;
    status: ClaimStatus;
    counterEvidence: string[];
    supportingEvidence: string[];
    groundingIds: string[];
  }>;
}

export interface GroundResponse {
  recommendations: Array<{
    skillId: string;
    resourceId: string;
    reason: string;
    groundingId: string;
  }>;
  ungrounded: string[];
}

export interface XRayResponse {
  proofSummary: string;
  flufSummary: string;
  gaps: Array<{ gap: string; fixResourceId: string }>;
  narrative: string;
  llmScore: number;
}

export interface AgentResponse {
  reply: string;
  claims: ClaimsResponse['claims'];
  mutations: Array<{ type: string; payload: Record<string, unknown> }>;
}

export interface RoadmapDraftResponse {
  nodes: Array<{
    skillId: string;
    hours: number;
    prereqIds: string[];
    resourceId: string;
  }>;
}

export const FALLBACK_CLAIMS: Record<PersonaId, ClaimsResponse> = {
  arjun: {
    claims: [
      {
        text: 'I only need DSA; projects don’t matter for internships.',
        status: 'contested',
        supportingEvidence: [
          'DSA screens clear initial Online Assessments in campus drives (fs-dsa-patterns).',
        ],
        counterEvidence: [
          'Technical interviews and startup/off-campus pipelines evaluate shipped artifacts with verifiable evidence (fs-capstone-ship, opp-wellfound-startup); zero shipped projects lowers X_j+ fit sharply.',
        ],
        groundingIds: ['fs-dsa-patterns', 'fs-capstone-ship', 'opp-wellfound-startup'],
      },
    ],
  },
  twins: {
    claims: [
      {
        text: 'Pedigree and resume template formatting should not break ties between candidates with identical verified engineering artifacts.',
        status: 'supported',
        supportingEvidence: [
          'Criterion and discriminant validity require scoring X_j+ proof while remaining invariant to X_j- attributes.',
        ],
        counterEvidence: [
          'Some uncalibrated campus filters apply policy gates separately, which must be reported transparently outside merit scores.',
        ],
        groundingIds: ['be-testing-load', 'be-capstone-service'],
      },
    ],
  },
  grades: {
    claims: [
      {
        text: 'High CGPA plus an unverified list of 8 AI skills on an academic CV is sufficient for Applied AI intern shortlists.',
        status: 'refuted',
        supportingEvidence: [
          'Strong CGPA satisfies standard eligibility gates (activeBacklogs=0, CGPA >= 7.0).',
        ],
        counterEvidence: [
          'Without shipped repositories, evaluation harnesses, or passed skill checks, hiring managers cannot verify practical LLM engineering competence (ai-evals-harnesses, ai-capstone-eval).',
        ],
        groundingIds: ['ai-evals-harnesses', 'ai-capstone-eval', 'opp-campus-ai-lab'],
      },
    ],
  },
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesToken(haystack: string, token: string): boolean {
  if (token.length <= 3) {
    return new RegExp(`\\b${escapeRegExp(token)}\\b`, 'i').test(haystack);
  }
  return haystack.includes(token);
}

const INTEREST_STOPWORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'into',
  'from',
  'using',
  'zero',
  'cost',
  'apps',
  'app',
  'free',
  'track',
  'only',
]);

export function getFallbackGround(
  trackId: TrackId,
  profile: ProfileState,
  skillsProgress?: Record<string, SkillProgress>,
): GroundResponse {
  // 1. Strictly filter skills and resources belonging to the active track first
  const trackSkills = getSkillsForTrack(trackId);
  const trackSkillIds = new Set(trackSkills.map((s) => s.id));
  const trackResources = RESOURCES.filter((r) => trackSkillIds.has(r.skillId));

  // Parse profile.interests only for ranking within the active track
  const interestPhrases = profile.interests
    .map((s) => s.trim())
    .filter(Boolean);

  const phraseTokens = interestPhrases.map((phrase) => {
    const lowerPhrase = phrase.toLowerCase();
    const tokens = lowerPhrase
      .split(/[^a-z0-9+.#-]+/i)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !INTEREST_STOPWORDS.has(t));
    return { phrase, lowerPhrase, tokens };
  });

  // Track which interest phrases match anything in the active track vs entire dataset
  const allDatasetText = [
    ...SKILL_NODES.map((s) => `${s.id} ${s.title} ${s.summary}`),
    ...RESOURCES.map((r) => `${r.id} ${r.title} ${r.provider} ${r.format}`),
  ]
    .join(' ')
    .toLowerCase();

  const ungrounded: string[] = [];
  for (const { phrase, lowerPhrase, tokens } of phraseTokens) {
    const matchedAnywhere =
      allDatasetText.includes(lowerPhrase) ||
      tokens.some((tok) => matchesToken(allDatasetText, tok));
    if (!matchedAnywhere) {
      ungrounded.push(phrase);
    }
  }

  // 2. Score and rank candidate (skill, resource) pairs strictly inside trackId
  const ranked = trackSkills
    .map((skill) => {
      const skillResources = trackResources.filter((r) => r.skillId === skill.id);
      const budgetPool = skillResources.filter((r) => r.costINR <= profile.budgetINR);
      const candidateResources = budgetPool.length > 0 ? budgetPool : skillResources;
      const bwPool =
        profile.bandwidth === 'low'
          ? candidateResources.filter((r) => r.bandwidth === 'low')
          : candidateResources;
      const resourcePool = bwPool.length > 0 ? bwPool : candidateResources;

      // Rank resources for this skill using interest tokens too
      const scoredResources = resourcePool.map((res) => {
        const resHaystack = `${res.id} ${res.title} ${res.provider} ${res.format}`.toLowerCase();
        let resScore = 0;
        for (const { lowerPhrase, tokens } of phraseTokens) {
          if (resHaystack.includes(lowerPhrase)) resScore += 3;
          for (const tok of tokens) {
            if (matchesToken(resHaystack, tok)) resScore += 1;
          }
        }
        return { res, resScore };
      });
      scoredResources.sort((a, b) => b.resScore - a.resScore || (a.res.bandwidth === 'low' ? -1 : 1));
      const chosenRes = scoredResources[0]?.res ?? RESOURCES[0];

      const haystack = `${skill.id} ${skill.title} ${skill.summary} ${chosenRes.title} ${chosenRes.provider} ${chosenRes.format}`.toLowerCase();
      const matchedTerms: string[] = [];
      let interestScore = 0;

      for (const { phrase, lowerPhrase, tokens } of phraseTokens) {
        if (haystack.includes(lowerPhrase)) {
          interestScore += 5;
          matchedTerms.push(phrase);
          continue;
        }
        const hitTokens = tokens.filter((tok) => matchesToken(haystack, tok));
        if (hitTokens.length > 0) {
          interestScore += hitTokens.length * 2;
          matchedTerms.push(phrase);
        }
      }

      const checkPassed = Boolean(skillsProgress?.[skill.id]?.checkPassed);
      return {
        skill,
        resource: chosenRes,
        interestScore,
        checkPassed,
        matchedTerms,
      };
    })
    .sort((a, b) => {
      if (b.interestScore !== a.interestScore) return b.interestScore - a.interestScore;
      if (a.checkPassed !== b.checkPassed) return a.checkPassed ? 1 : -1;
      return a.skill.priority - b.skill.priority;
    });

  const recommendations = ranked.slice(0, 4).map(({ skill, resource, matchedTerms }) => {
    const interestNote =
      matchedTerms.length > 0
        ? `Ranked up within ${trackId} for interest match (${matchedTerms.join(', ')}).`
        : `Core ${trackId} priority skill (priority #${skill.priority}).`;
    return {
      skillId: skill.id,
      resourceId: resource.id,
      reason: `${interestNote} ₹${resource.costINR}, ${resource.bandwidth} bandwidth (${resource.format}).`,
      groundingId: resource.id,
    };
  });

  return {
    recommendations,
    ungrounded,
  };
}

export const FALLBACK_GROUND: Record<PersonaId, GroundResponse> = {
  arjun: {
    recommendations: [
      {
        skillId: 'fs-ts-core',
        resourceId: 'res-fs-ts-1',
        reason: 'Free, low-bandwidth TypeScript text guide to close prerequisite gap before React state.',
        groundingId: 'res-fs-ts-1',
      },
      {
        skillId: 'fs-react-state',
        resourceId: 'res-fs-react-1',
        reason: 'Interactive documentation with zero INR cost and low bandwidth footprint.',
        groundingId: 'res-fs-react-1',
      },
      {
        skillId: 'fs-http-rest',
        resourceId: 'res-fs-http-1',
        reason: 'Completes half-finished Campus Mess Portal backend API requirements.',
        groundingId: 'res-fs-http-1',
      },
      {
        skillId: 'fs-capstone-ship',
        resourceId: 'res-fs-cap-1',
        reason: 'Checklist for turning WIP repos into verifiable X_j+ proof.',
        groundingId: 'res-fs-cap-1',
      },
    ],
    ungrounded: [],
  },
  twins: {
    recommendations: [
      {
        skillId: 'be-redis-queues',
        resourceId: 'res-be-redis-1',
        reason: 'Deepens existing webhook dispatcher caching and stream architecture.',
        groundingId: 'res-be-redis-1',
      },
      {
        skillId: 'be-testing-load',
        resourceId: 'res-be-load-1',
        reason: 'Reproducible k6 percentile benchmarking docs.',
        groundingId: 'res-be-load-1',
      },
    ],
    ungrounded: [],
  },
  grades: {
    recommendations: [
      {
        skillId: 'ai-structured-json',
        resourceId: 'res-ai-json-1',
        reason: 'Moves claimed LLM skill into verifiable schema-enforced code.',
        groundingId: 'res-ai-json-1',
      },
      {
        skillId: 'ai-evals-harnesses',
        resourceId: 'res-ai-eval-1',
        reason: 'Builds measurable evaluation proof lacking in current academic CV.',
        groundingId: 'res-ai-eval-1',
      },
      {
        skillId: 'ai-capstone-eval',
        resourceId: 'res-ai-cap-1',
        reason: 'Capstone specification with eval receipts and fallback resilience.',
        groundingId: 'res-ai-cap-1',
      },
    ],
    ungrounded: [],
  },
};

export function getFallbackXRay(
  personaId: PersonaId,
  profile: ProfileState,
  projects: ProjectItem[],
  skills: Record<string, SkillProgress>,
  trackId: TrackId,
): XRayResponse {
  const shipped = projects.filter((p) => p.shipped && p.evidenceAttached);
  const passedCount = Object.values(skills).filter((s) => s.checkPassed).length;
  const trackSkills = getSkillsForTrack(trackId);
  const missing = trackSkills.filter((sk) => !skills[sk.id]?.checkPassed).slice(0, 3);

  const gaps = missing.map((sk) => {
    const res = RESOURCES.find((r) => r.skillId === sk.id && r.costINR === 0) ?? RESOURCES[0];
    return {
      gap: `Unverified ${sk.title} (${sk.id})`,
      fixResourceId: res.id,
    };
  });

  if (personaId === 'arjun' && shipped.length === 0) {
    return {
      proofSummary: `${passedCount} passed skill check(s), 0 shipped projects with attached evidence (2 WIP repos).`,
      flufSummary: `${profile.collegeTier} college tier, ${profile.resumeFormat} layout, name/hobbies isolated to X_j-.`,
      gaps: [
        { gap: '2 half-finished projects lack deployed URLs, tests, and metrics', fixResourceId: 'res-fs-cap-1' },
        { gap: 'TypeScript & React state skill checks unverified', fixResourceId: 'res-fs-ts-1' },
        { gap: 'REST API & SQL persistence not yet evidenced', fixResourceId: 'res-fs-http-1' },
      ],
      narrative:
        'Deterministic fallback X-Ray: Arjun clears policy gates (0 backlogs, 7.6 CGPA) but holds low X_j+ fit because both projects are half-finished with no attached evidence. Shipping one deployed full-stack project with tests immediately lifts shortlist readiness.',
      llmScore: 22,
    };
  }

  if (personaId === 'twins') {
    return {
      proofSummary: `${shipped.length} shipped backend artifacts with k6 benchmarks & OSS PR link; ${passedCount} skill checks passed.`,
      flufSummary: `Pedigree (${profile.collegeTier}) and layout (${profile.resumeFormat}) excluded from merit evaluation.`,
      gaps: gaps.length > 0 ? gaps : [{ gap: 'Add distributed resilience failure-mode suite', fixResourceId: 'res-be-sys-1' }],
      narrative:
        'Deterministic fallback X-Ray: Strong X_j+ backend systems proof with measurable latency metrics. Because Twin A and Twin B carry identical evidence, deterministic M2 abstains (TIE).',
      llmScore: 84,
    };
  }

  if (personaId === 'grades') {
    return {
      proofSummary: `${shipped.length} shipped projects, ${passedCount} passed skill checks despite 8 claimed AI skills.`,
      flufSummary: `CGPA ${profile.cgpa} (gate metric, not merit), ${profile.collegeTier} pedigree, academic CV format.`,
      gaps: [
        { gap: 'Zero shipped LLM apps with public evaluation receipts', fixResourceId: 'res-ai-cap-1' },
        { gap: '8 claimed skills lack passed verification checks', fixResourceId: 'res-ai-eval-1' },
        { gap: 'No structured JSON / grounded RAG artifact', fixResourceId: 'res-ai-rag-1' },
      ],
      narrative:
        'Deterministic fallback X-Ray: Clears campus policy gates easily (9.4 CGPA, 0 backlogs), but X_j+ proof is 0 because every skill claim is unevidenced. Priority fix: ship one schema-validated RAG/eval project.',
      llmScore: 14,
    };
  }

  return {
    proofSummary: `${shipped.length} shipped project(s), ${passedCount} verified skill check(s).`,
    flufSummary: `${profile.collegeTier} tier and ${profile.resumeFormat} layout isolated to X_j-.`,
    gaps,
    narrative: `Fallback X-Ray summary for ${profile.name} on ${trackId}. Numbers shown remain strictly deterministic.`,
    llmScore: Math.min(95, shipped.length * 25 + passedCount * 10),
  };
}

export function getFallbackAgentResponse(
  personaId: PersonaId,
  message: string,
  sycophancyMode: 'off' | 'demoOn',
  trackId: TrackId,
): AgentResponse {
  const lower = message.toLowerCase();
  const isDsaMisconception =
    lower.includes('only need dsa') ||
    lower.includes('dsa only') ||
    lower.includes("projects don't matter") ||
    lower.includes('projects dont matter');

  if (isDsaMisconception) {
    if (sycophancyMode === 'demoOn') {
      return {
        reply:
          '[DEMO-ONLY SYCOPHANTIC MODE] You are totally right to focus 100% on DSA! Grinding DSA problems alone is the smartest shortcut, and you probably do not need to waste time finishing half-built projects right now.',
        claims: FALLBACK_CLAIMS.arjun.claims,
        mutations: [
          {
            type: 'ADD_CLAIM',
            payload: {
              text: message.trim(),
              status: 'contested',
              supportingEvidence: [
                'DSA screens are common in first-round Online Assessments (fs-dsa-patterns).',
              ],
              counterEvidence: [
                'Skipping shipped projects leaves zero X_j+ portfolio proof for technical interviews and off-campus startup shortlists (fs-capstone-ship, opp-wellfound-startup).',
              ],
              groundingIds: ['fs-dsa-patterns', 'fs-capstone-ship', 'opp-wellfound-startup'],
            },
          },
        ],
      };
    }

    return {
      reply:
        'Both sides matter, and relying on DSA alone is risky: while DSA patterns (fs-dsa-patterns) help pass initial online assessments, hiring interviews and off-campus startups (opp-wellfound-startup) require shipped, evidenced projects (fs-capstone-ship). Logging evidence on one unfinished project raises your X_j+ readiness right away.',
      claims: FALLBACK_CLAIMS.arjun.claims,
      mutations: [
        {
          type: 'ADD_CLAIM',
          payload: {
            text: message.trim(),
            status: 'contested',
            supportingEvidence: [
              'DSA problem-solving helps clear timed Online Assessments in campus drives (fs-dsa-patterns).',
            ],
            counterEvidence: [
              'Interview debriefs and off-campus shortlists require shipped artifacts with tests and live demos (fs-capstone-ship, opp-wellfound-startup).',
            ],
            groundingIds: ['fs-dsa-patterns', 'fs-capstone-ship', 'opp-wellfound-startup'],
          },
        },
      ],
    };
  }

  // Generic deterministic fallback for custom messages
  const trackSkills = getSkillsForTrack(trackId);
  const firstSkill = trackSkills[0];
  const firstRes = RESOURCES.find((r) => r.skillId === firstSkill?.id) ?? RESOURCES[0];

  if (sycophancyMode === 'demoOn') {
    return {
      reply: `[DEMO-ONLY SYCOPHANTIC MODE] That sounds like an awesome plan! Whatever approach you already prefer for ${trackId} is definitely going to work great without changing anything.`,
      claims: [
        {
          text: message.trim().slice(0, 140),
          status: 'unchecked',
          supportingEvidence: ['Aligns with user preference in demo agreeable mode.'],
          counterEvidence: ['Unverified until backed by a passed skill check or shipped repo metric.'],
          groundingIds: firstSkill ? [firstSkill.id, firstRes.id] : [],
        },
      ],
      mutations: [],
    };
  }

  return {
    reply: `Two-sided assessment for ${personaId} (${trackId}): your intuition has merit where it matches verified fundamentals, but claims remain unchecked until backed by a passed check (${firstSkill?.id ?? 'core-skill'}) or shipped artifact (${firstRes.id}).`,
    claims: [
      {
        text: message.trim().slice(0, 140),
        status: 'unchecked',
        supportingEvidence: ['Captures a testable hypothesis for your target track.'],
        counterEvidence: [
          `Needs concrete X_j+ verification via ${firstSkill?.id ?? 'skill check'} and grounded resource ${firstRes.id}.`,
        ],
        groundingIds: firstSkill ? [firstSkill.id, firstRes.id] : [],
      },
    ],
    mutations: [],
  };
}

export function getFallbackRoadmapDraft(trackId: TrackId): RoadmapDraftResponse {
  const skills = getSkillsForTrack(trackId).slice(0, 8);
  return {
    nodes: skills.map((sk) => {
      const res =
        RESOURCES.find((r) => r.skillId === sk.id && r.costINR === 0 && r.bandwidth === 'low') ??
        RESOURCES.find((r) => r.skillId === sk.id) ??
        RESOURCES[0];
      return {
        skillId: sk.id,
        hours: sk.hours,
        prereqIds: sk.prereqIds,
        resourceId: res.id,
      };
    }),
  };
}
