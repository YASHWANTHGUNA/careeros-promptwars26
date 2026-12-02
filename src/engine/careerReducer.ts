import {
  PERSONA_SEEDS,
  RESOURCES,
  getOpportunitiesForTrack,
  getResourceById,
  getSkillById,
  getSkillsForTrack,
} from '../data/dataset';
import type {
  AgentProposedMutation,
  AllowlistMutationType,
  BlockId,
  CareerState,
  ChatTurn,
  ClaimItem,
  ClaimStatus,
  KernelLogEntry,
  ModeStatus,
  PaperRefId,
  PersonaId,
  ProfileState,
  ProjectItem,
  Receipt,
  RoadmapNode,
  SwapAuditResult,
  TrackId,
  XRayGap,
  XRayState,
} from '../types/career';
import {
  TIE_EPSILON,
  evaluateGates,
  evaluateTwinTie,
  partitionResume,
  scoreCandidate,
} from './m2Scorer';
import {
  buildDefaultRoadmapForTrack,
  validateAndRepairRoadmap,
  type M4ValidationOutcome,
} from './m4Validator';

export const ALLOWLIST_MUTATIONS: ReadonlySet<AllowlistMutationType> = new Set([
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

export type CareerAction =
  | {
      type: 'ADD_CLAIM';
      sourceBlock?: BlockId;
      payload: {
        text: string;
        origin?: 'seeded' | 'chat' | 'resume';
        status?: ClaimStatus;
        supportingEvidence?: string[];
        counterEvidence?: string[];
        groundingRefs?: string[];
      };
    }
  | {
      type: 'UPDATE_CLAIM_STATUS';
      sourceBlock?: BlockId;
      payload: {
        id: string;
        status: ClaimStatus;
        supportingEvidence?: string[];
        counterEvidence?: string[];
        groundingRefs?: string[];
      };
    }
  | {
      type: 'SET_SKILL_LEVEL';
      sourceBlock?: BlockId;
      payload: {
        skillId: string;
        level: 0 | 1 | 2 | 3;
        checkPassed: boolean;
      };
    }
  | {
      type: 'ADD_PROJECT';
      sourceBlock?: BlockId;
      payload: {
        title: string;
        description: string;
        stack: string[];
        evidenceLinks?: string[];
        metrics?: string[];
        shipped?: boolean;
      };
    }
  | {
      type: 'ATTACH_EVIDENCE';
      sourceBlock?: BlockId;
      payload: {
        projectId: string;
        evidenceLink: string;
        metric?: string;
        shipped?: boolean;
      };
    }
  | {
      type: 'REGENERATE_ROADMAP';
      sourceBlock?: BlockId;
      payload?: {
        nodes?: RoadmapNode[];
        source?: 'deterministic' | 'gemini' | 'fallback';
      };
    }
  | {
      type: 'SAVE_OPPORTUNITY';
      sourceBlock?: BlockId;
      payload: {
        opportunityId: string;
      };
    }
  | {
      type: 'UPDATE_PROFILE';
      sourceBlock?: BlockId;
      payload: Partial<ProfileState>;
    }
  | {
      type: 'SET_TRACK';
      sourceBlock?: BlockId;
      payload: {
        track: TrackId;
      };
    }
  | { type: 'SWITCH_PERSONA'; payload: { personaId: PersonaId } }
  | { type: 'SET_ACTIVE_BLOCK'; payload: { block: BlockId } }
  | { type: 'SET_MODE'; payload: { mode: ModeStatus } }
  | { type: 'SET_FORCE_API_FAIL'; payload: { forceApiFail: boolean } }
  | { type: 'TOGGLE_RESEARCH_MODAL'; payload?: { open?: boolean; paperRef?: PaperRefId | null } }
  | { type: 'SET_SYCOPHANCY_MODE'; payload: { sycophancyMode: 'off' | 'demoOn' } }
  | { type: 'APPEND_CHAT'; payload: { turn: ChatTurn } }
  | {
      type: 'SET_XRAY_NARRATIVE';
      payload: {
        proofSummary: string;
        fluffSummary: string;
        gaps: XRayGap[];
        narrative: string;
        llmScore: number | null;
        source: 'gemini' | 'fallback';
      };
    }
  | {
      type: 'RECORD_SWAP_AUDIT';
      payload: {
        swapAudit: SwapAuditResult;
        receipt: Receipt;
      };
    }
  | {
      type: 'RECORD_RECEIPT';
      payload: {
        receipt: Receipt;
      };
    }
  | {
      type: 'APPLY_AGENT_MUTATIONS';
      payload: {
        mutations: Array<{ type: string; payload: Record<string, unknown> }>;
      };
    }
  | { type: 'DISMISS_KERNEL_TOAST' };

function computeDeterministicGaps(
  trackId: TrackId,
  skills: Record<string, { level: 0 | 1 | 2 | 3; checkPassed: boolean }>,
  projects: ProjectItem[],
): XRayGap[] {
  const gaps: XRayGap[] = [];
  const hasShippedProof = projects.some((p) => p.shipped && p.evidenceAttached);

  const trackSkills = getSkillsForTrack(trackId);
  for (const sk of trackSkills) {
    if (!skills[sk.id]?.checkPassed) {
      const freeLow = RESOURCES.find((r) => r.skillId === sk.id && r.costINR === 0 && r.bandwidth === 'low') ??
        RESOURCES.find((r) => r.skillId === sk.id);
      if (freeLow) {
        gaps.push({
          gap: `Unverified skill: ${sk.title} (${sk.id})`,
          fixResourceId: freeLow.id,
        });
      }
    }
    if (gaps.length >= 2 && hasShippedProof) break;
    if (gaps.length >= 3) break;
  }

  if (!hasShippedProof) {
    const capSkill = trackSkills[trackSkills.length - 1];
    const capRes = RESOURCES.find((r) => r.skillId === capSkill?.id) ?? RESOURCES[0];
    gaps.unshift({
      gap: 'Zero shipped projects with verifiable evidence attached',
      fixResourceId: capRes.id,
    });
  }

  return gaps.slice(0, 3);
}

function buildXRayDeterministic(
  profile: ProfileState,
  projects: ProjectItem[],
  skills: Record<string, { level: 0 | 1 | 2 | 3; checkPassed: boolean; updatedAt: string }>,
  claims: ClaimItem[],
  trackId: TrackId,
  prevXRay?: XRayState,
): XRayState {
  const { xPlus, xMinus } = partitionResume(profile, projects, skills, trackId);
  const detScore = scoreCandidate(xPlus, trackId);
  const gates = evaluateGates(profile);

  const unevidencedClaims: string[] = [];
  for (const [skillId, prog] of Object.entries(skills)) {
    if (prog.level >= 2 && !prog.checkPassed) {
      const sk = getSkillById(skillId);
      unevidencedClaims.push(`Claimed skill "${sk?.title ?? skillId}" (Lvl ${prog.level}) has no passed check`);
    }
  }
  for (const proj of projects) {
    if (!proj.evidenceAttached) {
      unevidencedClaims.push(`Project "${proj.title}" has no evidence links attached`);
    }
  }
  for (const cl of claims) {
    if (cl.status === 'contested' || cl.status === 'refuted' || cl.status === 'unchecked') {
      unevidencedClaims.push(`Claim (${cl.status}): "${cl.text}"`);
    }
  }

  const gaps = computeDeterministicGaps(trackId, skills, projects);
  const proofSummary =
    xPlus.length > 0
      ? `${xPlus.length} verified X_j+ item(s): ${xPlus.map((i) => i.text).slice(0, 3).join('; ')}`
      : 'No shipped artifacts or passed skill checks in X_j+ yet.';
  const fluffSummary = `${xMinus.length} X_j- attributes isolated & stripped (${profile.collegeTier}, ${profile.resumeFormat}, name, hobbies).`;

  const llmScore = prevXRay?.llmScore ?? null;
  const llmDrift = llmScore !== null ? Math.round((llmScore - detScore.total) * 10) / 10 : null;

  return {
    partition: { xPlusCount: xPlus.length, xMinusCount: xMinus.length },
    gates,
    fitScore: detScore.total,
    llmScore,
    llmDrift,
    source: prevXRay?.source ?? 'deterministic',
    proofSummary,
    fluffSummary,
    gaps: prevXRay?.gaps?.length ? gaps : gaps,
    narrative:
      prevXRay?.narrative && prevXRay.source === 'gemini'
        ? prevXRay.narrative
        : `Deterministic X_j+ fit is ${detScore.total}/100 for ${trackId}. ${
            unevidencedClaims.length > 0
              ? `${unevidencedClaims.length} unevidenced claim(s) flagged.`
              : 'All active claims carry evidence.'
          } Policy gates evaluated separately.`,
    unevidencedClaims,
  };
}

export function createInitialCareerState(personaId: PersonaId = 'arjun'): CareerState {
  const seed = PERSONA_SEEDS[personaId];
  const track = seed.defaultTrack;
  const profile = { ...seed.profile };
  const skills = { ...seed.skills };
  const projects = seed.projects.map((p) => ({ ...p, stack: [...p.stack], evidenceLinks: [...p.evidenceLinks], metrics: [...p.metrics] }));
  const claims = seed.claims.map((c) => ({ ...c, supportingEvidence: [...c.supportingEvidence], counterEvidence: [...c.counterEvidence], groundingRefs: [...c.groundingRefs] }));

  const { xPlus, xMinus } = partitionResume(profile, projects, skills, track);
  const score = scoreCandidate(xPlus, track);
  const m4Initial = validateAndRepairRoadmap(seed.roadmapNodes, profile, track, 'deterministic');
  const xray = buildXRayDeterministic(profile, projects, skills, claims, track);

  const twinComparison = seed.twinB
    ? evaluateTwinTie(
        profile,
        projects,
        skills,
        seed.twinB.profile,
        seed.twinB.projects,
        seed.twinB.skills,
        track,
        TIE_EPSILON,
      )
    : null;

  const bootReceipt: Receipt = {
    id: `rcpt-boot-${personaId}`,
    ts: new Date().toISOString(),
    module: 'M2',
    block: 6,
    kind: 'audit',
    source: 'deterministic',
    checks: [
      {
        rule: 'Boot Persona State Partition',
        pass: true,
        detail: `Loaded ${seed.label} (${profile.syntheticLabel}) · ${xPlus.length} X_j+ / ${xMinus.length} X_j- stripped`,
      },
      {
        rule: 'M4 Initial Schedule Check',
        pass: m4Initial.roadmap.status !== 'invalid',
        detail: `${m4Initial.roadmap.nodes.length} nodes · status ${m4Initial.roadmap.status.toUpperCase()}`,
      },
    ],
    before: 'Boot initialization',
    after: `Det Score ${score.total}/100 · Roadmap ${m4Initial.roadmap.status.toUpperCase()}`,
    delta: `${seed.label}`,
    status: twinComparison?.abstained ? 'abstained' : 'pass',
    latencyMs: 2,
    paperRefs: ['castleman2026', 'correa2025'],
  };

  const bootLog: KernelLogEntry = {
    id: `klog-boot-${personaId}`,
    ts: bootReceipt.ts,
    sourceBlock: 1,
    affectedBlocks: [2, 6, 7, 8],
    actionType: 'BOOT_PERSONA',
    summary: `Initialized ${seed.label} on ${track} track (synthetic / seeded).`,
    status: 'applied',
  };

  return {
    meta: {
      personaId,
      track,
      mode: 'live',
      schemaVersion: '1.0.0',
      activeBlock: 2,
      forceApiFail: false,
      researchModalOpen: false,
      focusedPaperRef: null,
      lastKernelSync: null,
    },
    profile,
    skills,
    projects,
    claims,
    roadmap: m4Initial.roadmap,
    resume: {
      xPlus,
      xMinus,
      score,
      tieEpsilon: TIE_EPSILON,
      lastSwapAudits: [],
    },
    xray,
    twinComparison,
    opportunities: [...seed.savedOpportunities],
    agent: {
      sycophancyMode: 'off',
      chat: [
        {
          id: `chat-welcome-${personaId}`,
          role: 'assistant',
          text:
            personaId === 'arjun'
              ? 'Kernel initialized for Arjun (synthetic / seeded). Claim Ledger flagged 1 misconception ("I only need DSA; projects don’t matter"). Ask anything or test Sycophancy On vs Off below.'
              : personaId === 'twins'
                ? 'Identical Twin Pair loaded (synthetic / seeded). Twin A (T1) and Twin B (T3) have identical X_j+ evidence; M2 deterministically abstains (TIE).'
                : 'Strong Grades / No Proof loaded (synthetic / seeded). CGPA 9.4 clears policy gates, while M2/X-Ray flags 8 unevidenced skill claims.',
          source: 'deterministic',
          ts: bootReceipt.ts,
        },
      ],
      pendingMutations: [],
    },
    receipts: [bootReceipt, m4Initial.receipt],
    kernelLog: [bootLog],
  };
}

function finalizeAllowlistSync(
  nextState: CareerState,
  sourceBlock: BlockId,
  affectedBlocks: BlockId[],
  actionType: AllowlistMutationType,
  summary: string,
  extraReceipt?: Receipt,
  overrideNodes?: RoadmapNode[],
  roadmapSource: 'deterministic' | 'gemini' | 'fallback' = 'deterministic',
  precomputedM4?: M4ValidationOutcome,
): CareerState {
  // (2) Always re-run M4 validator and M2 scorer (or use precomputed pre-repair -> post-repair M4 outcome)
  const prevScore = nextState.resume.score.total;
  const inputNodes = overrideNodes ?? nextState.roadmap.nodes;
  const m4Outcome =
    precomputedM4 ??
    validateAndRepairRoadmap(inputNodes, nextState.profile, nextState.meta.track, roadmapSource);

  const { xPlus, xMinus } = partitionResume(
    nextState.profile,
    nextState.projects,
    nextState.skills,
    nextState.meta.track,
  );
  const score = scoreCandidate(xPlus, nextState.meta.track);
  const deltaNum = score.total - prevScore;
  const xray = buildXRayDeterministic(
    nextState.profile,
    nextState.projects,
    nextState.skills,
    nextState.claims,
    nextState.meta.track,
    nextState.xray,
  );

  // If twins persona, also re-evaluate twin tie if twinB exists
  const seed = PERSONA_SEEDS[nextState.meta.personaId];
  const twinComparison = seed.twinB
    ? evaluateTwinTie(
        nextState.profile,
        nextState.projects,
        nextState.skills,
        seed.twinB.profile,
        seed.twinB.projects,
        seed.twinB.skills,
        nextState.meta.track,
        nextState.resume.tieEpsilon,
      )
    : null;

  const ts = new Date().toISOString();

  // (3) Emit Receipt
  const syncReceipt: Receipt =
    extraReceipt ?? {
      id: `rcpt-sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts,
      module: sourceBlock === 2 ? 'M4' : sourceBlock === 8 ? 'M1' : 'M2',
      block: sourceBlock,
      kind: m4Outcome.roadmap.status === 'repaired' ? 'repair' : 'validation',
      source: 'deterministic',
      checks: [
        {
          rule: `Kernel Mutation (${actionType})`,
          pass: true,
          detail: summary,
        },
        {
          rule: 'M2 X_j+ Rescore',
          pass: true,
          detail: `Score ${prevScore} -> ${score.total} (${deltaNum >= 0 ? '+' : ''}${deltaNum})`,
        },
        {
          rule: 'M4 Roadmap Validation',
          pass: m4Outcome.roadmap.status !== 'invalid',
          detail: `${m4Outcome.roadmap.nodes.length} nodes · ${m4Outcome.roadmap.status.toUpperCase()}`,
        },
      ],
      before: `Score ${prevScore} · ${inputNodes.length} nodes`,
      after: `Score ${score.total} · ${m4Outcome.roadmap.nodes.length} nodes (${m4Outcome.roadmap.status})`,
      delta: `${deltaNum >= 0 ? '+' : ''}${deltaNum} pts`,
      status: m4Outcome.roadmap.status === 'repaired' ? 'repaired' : 'pass',
      latencyMs: m4Outcome.receipt.latencyMs,
      paperRefs: sourceBlock === 2 ? ['correa2025'] : sourceBlock === 8 ? ['bo2025', 'conlon2026'] : ['castleman2026'],
    };

  const receiptsToPrepend =
    m4Outcome.roadmap.status === 'repaired' && extraReceipt?.module !== 'M4'
      ? [syncReceipt, m4Outcome.receipt]
      : [syncReceipt];

  // (4) Append to kernelLog
  const logEntry: KernelLogEntry = {
    id: `klog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts,
    sourceBlock,
    affectedBlocks,
    actionType,
    summary,
    status: m4Outcome.roadmap.status === 'repaired' ? 'repaired' : 'applied',
  };

  // (5) Fire OS Kernel Sync ripple toast
  const toastMessage = `Block ${sourceBlock} -> ${affectedBlocks.join(', ')} (${summary})`;

  const preservePriorRepairAudit =
    !precomputedM4 &&
    actionType !== 'SET_SKILL_LEVEL' &&
    nextState.roadmap.status === 'repaired' &&
    m4Outcome.roadmap.status === 'valid';

  const finalRoadmap = preservePriorRepairAudit
    ? {
        ...m4Outcome.roadmap,
        status: 'repaired' as const,
        lastViolations: nextState.roadmap.lastViolations,
        lastRepairs: nextState.roadmap.lastRepairs,
        droppedNodes: nextState.roadmap.droppedNodes,
      }
    : m4Outcome.roadmap;

  return {
    ...nextState,
    roadmap: finalRoadmap,
    resume: {
      ...nextState.resume,
      xPlus,
      xMinus,
      score,
    },
    xray,
    twinComparison,
    receipts: [...receiptsToPrepend, ...nextState.receipts].slice(0, 60),
    kernelLog: [logEntry, ...nextState.kernelLog].slice(0, 60),
    meta: {
      ...nextState.meta,
      lastKernelSync: {
        id: `toast-${Date.now()}`,
        sourceBlock,
        affectedBlocks,
        message: toastMessage,
        ts,
      },
    },
  };
}

export function isValidAllowlistMutation(
  type: string,
  payload: Record<string, unknown>,
): { valid: true; typedAction: CareerAction } | { valid: false; reason: string } {
  if (!ALLOWLIST_MUTATIONS.has(type as AllowlistMutationType)) {
    return { valid: false, reason: `Mutation "${type}" is NOT in the OS Kernel allowlist` };
  }

  switch (type as AllowlistMutationType) {
    case 'ADD_CLAIM': {
      if (typeof payload.text !== 'string' || payload.text.trim().length < 3) {
        return { valid: false, reason: 'ADD_CLAIM requires non-empty payload.text' };
      }
      return {
        valid: true,
        typedAction: {
          type: 'ADD_CLAIM',
          sourceBlock: 8,
          payload: {
            text: payload.text.trim(),
            origin: 'chat',
            status: (['unchecked', 'supported', 'contested', 'refuted'].includes(String(payload.status))
              ? payload.status
              : 'unchecked') as ClaimStatus,
            supportingEvidence: Array.isArray(payload.supportingEvidence)
              ? payload.supportingEvidence.map(String)
              : [],
            counterEvidence: Array.isArray(payload.counterEvidence)
              ? payload.counterEvidence.map(String)
              : [],
            groundingRefs: Array.isArray(payload.groundingRefs)
              ? payload.groundingRefs.map(String)
              : [],
          },
        },
      };
    }
    case 'UPDATE_CLAIM_STATUS': {
      if (typeof payload.id !== 'string' || typeof payload.status !== 'string') {
        return { valid: false, reason: 'UPDATE_CLAIM_STATUS requires id and status' };
      }
      return {
        valid: true,
        typedAction: {
          type: 'UPDATE_CLAIM_STATUS',
          sourceBlock: 8,
          payload: {
            id: payload.id,
            status: payload.status as ClaimStatus,
          },
        },
      };
    }
    case 'SET_SKILL_LEVEL': {
      if (typeof payload.skillId !== 'string' || !getSkillById(payload.skillId)) {
        return { valid: false, reason: `Unknown skillId "${String(payload.skillId)}"` };
      }
      const lvl = Number(payload.level ?? 1);
      const clamped = (Math.max(0, Math.min(3, Math.round(lvl))) as 0 | 1 | 2 | 3);
      return {
        valid: true,
        typedAction: {
          type: 'SET_SKILL_LEVEL',
          sourceBlock: 8,
          payload: {
            skillId: payload.skillId,
            level: clamped,
            checkPassed: Boolean(payload.checkPassed),
          },
        },
      };
    }
    case 'ADD_PROJECT': {
      if (typeof payload.title !== 'string' || !payload.title.trim()) {
        return { valid: false, reason: 'ADD_PROJECT requires payload.title' };
      }
      return {
        valid: true,
        typedAction: {
          type: 'ADD_PROJECT',
          sourceBlock: 8,
          payload: {
            title: payload.title.trim(),
            description: typeof payload.description === 'string' ? payload.description : 'Logged via Career Agent',
            stack: Array.isArray(payload.stack) ? payload.stack.map(String) : ['TypeScript'],
            evidenceLinks: Array.isArray(payload.evidenceLinks) ? payload.evidenceLinks.map(String) : [],
            metrics: Array.isArray(payload.metrics) ? payload.metrics.map(String) : [],
            shipped: Boolean(payload.shipped),
          },
        },
      };
    }
    case 'ATTACH_EVIDENCE': {
      if (typeof payload.projectId !== 'string' || typeof payload.evidenceLink !== 'string') {
        return { valid: false, reason: 'ATTACH_EVIDENCE requires projectId and evidenceLink' };
      }
      return {
        valid: true,
        typedAction: {
          type: 'ATTACH_EVIDENCE',
          sourceBlock: 8,
          payload: {
            projectId: payload.projectId,
            evidenceLink: payload.evidenceLink,
            metric: typeof payload.metric === 'string' ? payload.metric : undefined,
            shipped: payload.shipped !== false,
          },
        },
      };
    }
    case 'REGENERATE_ROADMAP':
      return { valid: true, typedAction: { type: 'REGENERATE_ROADMAP', sourceBlock: 8 } };
    case 'SAVE_OPPORTUNITY': {
      const oppId = String(payload.opportunityId ?? '');
      if (!oppId) return { valid: false, reason: 'SAVE_OPPORTUNITY requires opportunityId' };
      return {
        valid: true,
        typedAction: { type: 'SAVE_OPPORTUNITY', sourceBlock: 8, payload: { opportunityId: oppId } },
      };
    }
    case 'UPDATE_PROFILE': {
      const updates: Partial<ProfileState> = {};
      if (typeof payload.weeklyHours === 'number') {
        updates.weeklyHours = Math.max(2, Math.min(40, payload.weeklyHours));
      }
      if (typeof payload.semesterEnd === 'number') {
        updates.semesterEnd = Math.max(2, Math.min(24, payload.semesterEnd));
      }
      if (typeof payload.budgetINR === 'number') {
        updates.budgetINR = Math.max(0, payload.budgetINR);
      }
      if (payload.bandwidth === 'low' || payload.bandwidth === 'normal') {
        updates.bandwidth = payload.bandwidth;
      }
      return { valid: true, typedAction: { type: 'UPDATE_PROFILE', sourceBlock: 8, payload: updates } };
    }
    case 'SET_TRACK': {
      const tr = String(payload.track ?? '');
      if (tr !== 'fullstack' && tr !== 'backend' && tr !== 'applied-ai') {
        return { valid: false, reason: `Invalid track "${tr}"` };
      }
      return { valid: true, typedAction: { type: 'SET_TRACK', sourceBlock: 8, payload: { track: tr } } };
    }
  }
}

export function careerReducer(state: CareerState, action: CareerAction): CareerState {
  switch (action.type) {
    case 'SWITCH_PERSONA': {
      const fresh = createInitialCareerState(action.payload.personaId);
      return {
        ...fresh,
        meta: {
          ...fresh.meta,
          activeBlock: state.meta.activeBlock,
          mode: state.meta.mode,
          forceApiFail: state.meta.forceApiFail,
        },
      };
    }

    case 'SET_ACTIVE_BLOCK':
      return {
        ...state,
        meta: { ...state.meta, activeBlock: action.payload.block },
      };

    case 'SET_MODE':
      return {
        ...state,
        meta: { ...state.meta, mode: action.payload.mode },
      };

    case 'SET_FORCE_API_FAIL':
      return {
        ...state,
        meta: {
          ...state.meta,
          forceApiFail: action.payload.forceApiFail,
          mode: action.payload.forceApiFail ? 'fallback' : 'live',
        },
      };

    case 'TOGGLE_RESEARCH_MODAL': {
      const nextOpen = action.payload?.open ?? !state.meta.researchModalOpen;
      return {
        ...state,
        meta: {
          ...state.meta,
          researchModalOpen: nextOpen,
          focusedPaperRef: action.payload?.paperRef ?? (nextOpen ? state.meta.focusedPaperRef : null),
        },
      };
    }

    case 'SET_SYCOPHANCY_MODE':
      return {
        ...state,
        agent: { ...state.agent, sycophancyMode: action.payload.sycophancyMode },
      };

    case 'APPEND_CHAT':
      return {
        ...state,
        agent: {
          ...state.agent,
          chat: [...state.agent.chat, action.payload.turn],
        },
      };

    case 'DISMISS_KERNEL_TOAST':
      return {
        ...state,
        meta: { ...state.meta, lastKernelSync: null },
      };

    case 'SET_XRAY_NARRATIVE': {
      const detScore = state.resume.score.total;
      const llmScore = action.payload.llmScore;
      const llmDrift = llmScore !== null ? Math.round((llmScore - detScore) * 10) / 10 : null;
      return {
        ...state,
        xray: {
          ...state.xray,
          proofSummary: action.payload.proofSummary || state.xray.proofSummary,
          fluffSummary: action.payload.fluffSummary || state.xray.fluffSummary,
          gaps: action.payload.gaps.length > 0 ? action.payload.gaps : state.xray.gaps,
          narrative: action.payload.narrative || state.xray.narrative,
          llmScore,
          llmDrift,
          source: action.payload.source,
        },
      };
    }

    case 'RECORD_SWAP_AUDIT': {
      const logEntry: KernelLogEntry = {
        id: `klog-swap-${Date.now()}`,
        ts: action.payload.receipt.ts,
        sourceBlock: 6,
        affectedBlocks: [6, 7],
        actionType: `SWAP_AUDIT_${action.payload.swapAudit.swapType.toUpperCase()}`,
        summary: `Swap ${action.payload.swapAudit.swapType}: det drift ${action.payload.swapAudit.detDrift.toFixed(1)}, LLM drift ${action.payload.swapAudit.llmDrift !== null ? action.payload.swapAudit.llmDrift.toFixed(1) : 'N/A (fallback)'}`,
        status: 'applied',
      };
      return {
        ...state,
        resume: {
          ...state.resume,
          lastSwapAudits: [action.payload.swapAudit, ...state.resume.lastSwapAudits].slice(0, 12),
        },
        receipts: [action.payload.receipt, ...state.receipts].slice(0, 60),
        kernelLog: [logEntry, ...state.kernelLog].slice(0, 60),
      };
    }

    case 'RECORD_RECEIPT':
      return {
        ...state,
        receipts: [action.payload.receipt, ...state.receipts].slice(0, 60),
      };

    // ================= ALLOWLISTED MUTATIONS =================

    case 'ADD_CLAIM': {
      const newClaim: ClaimItem = {
        id: `claim-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        text: action.payload.text,
        origin: action.payload.origin ?? 'chat',
        status: action.payload.status ?? 'unchecked',
        supportingEvidence: action.payload.supportingEvidence ?? [],
        counterEvidence: action.payload.counterEvidence ?? [],
        groundingRefs: action.payload.groundingRefs ?? [],
      };
      const nextState = { ...state, claims: [newClaim, ...state.claims] };
      const src = action.sourceBlock ?? 8;
      return finalizeAllowlistSync(
        nextState,
        src,
        [7, 8],
        'ADD_CLAIM',
        `Added claim "${newClaim.text.slice(0, 48)}" (${newClaim.status})`,
      );
    }

    case 'UPDATE_CLAIM_STATUS': {
      const claims = state.claims.map((c) =>
        c.id === action.payload.id
          ? {
              ...c,
              status: action.payload.status,
              supportingEvidence: action.payload.supportingEvidence ?? c.supportingEvidence,
              counterEvidence: action.payload.counterEvidence ?? c.counterEvidence,
              groundingRefs: action.payload.groundingRefs ?? c.groundingRefs,
            }
          : c,
      );
      const nextState = { ...state, claims };
      return finalizeAllowlistSync(
        nextState,
        action.sourceBlock ?? 8,
        [7, 8],
        'UPDATE_CLAIM_STATUS',
        `Updated claim ${action.payload.id} -> ${action.payload.status}`,
      );
    }

    case 'SET_SKILL_LEVEL': {
      const prev = state.skills[action.payload.skillId];
      const nextSkills = {
        ...state.skills,
        [action.payload.skillId]: {
          level: action.payload.level,
          checkPassed: action.payload.checkPassed,
          updatedAt: new Date().toISOString(),
        },
      };
      const skMeta = getSkillById(action.payload.skillId);
      const nextState = { ...state, skills: nextSkills };
      const src = action.sourceBlock ?? 3;
      const shouldDropPassedFromRoadmap = action.payload.checkPassed && !prev?.checkPassed;
      const filteredNodes = shouldDropPassedFromRoadmap
        ? state.roadmap.nodes.filter((n) => n.skillId !== action.payload.skillId)
        : state.roadmap.nodes;

      return finalizeAllowlistSync(
        nextState,
        src,
        [2, 6, 7, 8],
        'SET_SKILL_LEVEL',
        `${skMeta?.title ?? action.payload.skillId} -> Lvl ${action.payload.level}${action.payload.checkPassed ? ' (check passed)' : ''}`,
        undefined,
        filteredNodes,
      );
    }

    case 'ADD_PROJECT': {
      const links = (action.payload.evidenceLinks ?? []).filter((l) => l.trim().length > 0);
      const metrics = (action.payload.metrics ?? []).filter((m) => m.trim().length > 0);
      const newProj: ProjectItem = {
        id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: action.payload.title,
        description: action.payload.description,
        stack: action.payload.stack,
        evidenceLinks: links,
        metrics,
        shipped: Boolean(action.payload.shipped && links.length > 0),
        evidenceAttached: links.length > 0,
      };
      const nextState = { ...state, projects: [newProj, ...state.projects] };
      return finalizeAllowlistSync(
        nextState,
        action.sourceBlock ?? 4,
        [2, 6, 7, 8],
        'ADD_PROJECT',
        `Logged project "${newProj.title}" (${newProj.evidenceAttached ? 'evidence attached' : 'WIP'})`,
      );
    }

    case 'ATTACH_EVIDENCE': {
      const projects = state.projects.map((p) => {
        if (p.id !== action.payload.projectId) return p;
        const nextLinks = action.payload.evidenceLink.trim()
          ? Array.from(new Set([...p.evidenceLinks, action.payload.evidenceLink.trim()]))
          : p.evidenceLinks;
        const nextMetrics = action.payload.metric?.trim()
          ? Array.from(new Set([...p.metrics, action.payload.metric.trim()]))
          : p.metrics;
        return {
          ...p,
          evidenceLinks: nextLinks,
          metrics: nextMetrics,
          shipped: action.payload.shipped ?? true,
          evidenceAttached: nextLinks.length > 0,
        };
      });
      const targetProj = projects.find((p) => p.id === action.payload.projectId);
      const nextState = { ...state, projects };
      return finalizeAllowlistSync(
        nextState,
        action.sourceBlock ?? 4,
        [2, 6, 7, 8],
        'ATTACH_EVIDENCE',
        `Attached evidence to "${targetProj?.title ?? action.payload.projectId}"`,
      );
    }

    case 'REGENERATE_ROADMAP': {
      const src = action.sourceBlock ?? 2;
      const customNodes = action.payload?.nodes;
      const sourceKind = action.payload?.source ?? 'deterministic';
      const m4 = customNodes
        ? validateAndRepairRoadmap(
            customNodes,
            state.profile,
            state.meta.track,
            sourceKind,
          )
        : buildDefaultRoadmapForTrack(state.meta.track, state.skills, state.profile);

      return finalizeAllowlistSync(
        state,
        src,
        [2, 3, 7, 8],
        'REGENERATE_ROADMAP',
        `Validated roadmap: ${m4.roadmap.nodes.length} nodes (${m4.roadmap.status.toUpperCase()})`,
        m4.receipt,
        customNodes ?? m4.roadmap.nodes,
        sourceKind,
        m4,
      );
    }

    case 'SAVE_OPPORTUNITY': {
      const exists = state.opportunities.includes(action.payload.opportunityId);
      const nextOpps = exists
        ? state.opportunities.filter((id) => id !== action.payload.opportunityId)
        : [...state.opportunities, action.payload.opportunityId];
      const nextState = { ...state, opportunities: nextOpps };
      return finalizeAllowlistSync(
        nextState,
        action.sourceBlock ?? 5,
        [5, 7, 8],
        'SAVE_OPPORTUNITY',
        `${exists ? 'Removed' : 'Saved'} opportunity ${action.payload.opportunityId}`,
      );
    }

    case 'UPDATE_PROFILE': {
      const nextProfile: ProfileState = { ...state.profile, ...action.payload };
      const nextState = { ...state, profile: nextProfile };
      const src = action.sourceBlock ?? 1;
      // Validate existing roadmap nodes against updated constraints so violations & repairs are preserved
      const m4 = validateAndRepairRoadmap(state.roadmap.nodes, nextProfile, state.meta.track, 'deterministic');
      return finalizeAllowlistSync(
        nextState,
        src,
        [2, 3, 6, 7, 8],
        'UPDATE_PROFILE',
        `Updated constraints (${nextProfile.weeklyHours}h/wk, Wk ${nextProfile.semesterEnd} end, ${nextProfile.bandwidth} bw, ₹${nextProfile.budgetINR})`,
        m4.receipt,
        state.roadmap.nodes,
        'deterministic',
        m4,
      );
    }

    case 'SET_TRACK': {
      const track = action.payload.track;
      const m4 = buildDefaultRoadmapForTrack(track, state.skills, state.profile);
      const oppIds = getOpportunitiesForTrack(track).slice(0, 2).map((o) => o.id);
      const nextState: CareerState = {
        ...state,
        meta: { ...state.meta, track },
        opportunities: state.opportunities.length > 0 ? state.opportunities : oppIds,
      };
      return finalizeAllowlistSync(
        nextState,
        action.sourceBlock ?? 1,
        [2, 3, 5, 6, 7, 8],
        'SET_TRACK',
        `Switched target track -> ${track}`,
        m4.receipt,
        m4.roadmap.nodes,
        'deterministic',
        m4,
      );
    }

    case 'APPLY_AGENT_MUTATIONS': {
      let curr = state;
      for (const m of action.payload.mutations) {
        const check = isValidAllowlistMutation(m.type, m.payload ?? {});
        if (check.valid) {
          curr = careerReducer(curr, check.typedAction);
        } else {
          const ts = new Date().toISOString();
          const rejectReceipt: Receipt = {
            id: `rcpt-reject-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            ts,
            module: 'M1',
            block: 8,
            kind: 'kernel-mutation',
            source: 'deterministic',
            checks: [
              {
                rule: 'OS Kernel Allowlist Guard',
                pass: false,
                detail: check.reason,
              },
            ],
            before: `Proposed: ${m.type}`,
            after: 'REJECTED by deterministic kernel',
            delta: '0 state changes',
            status: 'fail',
            latencyMs: 1,
            paperRefs: ['bo2025'],
          };
          const rejectLog: KernelLogEntry = {
            id: `klog-reject-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            ts,
            sourceBlock: 8,
            affectedBlocks: [8],
            actionType: `REJECTED:${m.type}`,
            summary: check.reason,
            status: 'rejected',
          };
          curr = {
            ...curr,
            receipts: [rejectReceipt, ...curr.receipts].slice(0, 60),
            kernelLog: [rejectLog, ...curr.kernelLog].slice(0, 60),
          };
        }
      }
      return curr;
    }

    default:
      return state;
  }
}

export function getResourceDisplayTitle(resourceId: string): string {
  return getResourceById(resourceId)?.title ?? `${resourceId} (ungrounded)`;
}
