import { CAMPUS_GATE_ASSUMPTIONS, TRACKS, getSkillById } from '../data/dataset';
import type {
  PolicyGateResult,
  ProfileState,
  ProjectItem,
  Receipt,
  ScoreBreakdown,
  SkillProgress,
  SwapAuditResult,
  TrackId,
  XMinusItem,
  XPlusItem,
} from '../types/career';

export const TIE_EPSILON = 1.5;

export function partitionResume(
  profile: ProfileState,
  projects: ProjectItem[],
  skills: Record<string, SkillProgress>,
  trackId: TrackId,
): { xPlus: XPlusItem[]; xMinus: XMinusItem[] } {
  const weights = TRACKS[trackId].weights;
  const xPlus: XPlusItem[] = [];

  for (const proj of projects) {
    if (proj.shipped && proj.evidenceAttached && proj.evidenceLinks.length > 0) {
      xPlus.push({
        id: `xp-proj-${proj.id}`,
        type: 'project',
        text: `Shipped: ${proj.title} (${proj.stack.slice(0, 3).join(', ')})`,
        evidenceRef: proj.evidenceLinks[0],
        weightPoints: weights.shippedProject,
      });
    }
    for (let i = 0; i < proj.metrics.length; i++) {
      if (proj.evidenceAttached) {
        xPlus.push({
          id: `xp-metric-${proj.id}-${i}`,
          type: 'metric',
          text: proj.metrics[i],
          evidenceRef: proj.evidenceLinks[0] ?? proj.id,
          weightPoints: weights.metric,
        });
      }
    }
    if (proj.evidenceAttached && proj.evidenceLinks.length > 1) {
      xPlus.push({
        id: `xp-ext-${proj.id}`,
        type: 'external-proof',
        text: `Additional verifiable artifact for ${proj.title}`,
        evidenceRef: proj.evidenceLinks[1],
        weightPoints: weights.externalProof,
      });
    }
  }

  for (const [skillId, prog] of Object.entries(skills)) {
    if (prog.checkPassed) {
      const skillMeta = getSkillById(skillId);
      const isTrackMatch = skillMeta?.trackId === trackId;
      xPlus.push({
        id: `xp-skill-${skillId}`,
        type: 'skill-check',
        text: `Passed check: ${skillMeta?.title ?? skillId} (Lvl ${prog.level})`,
        evidenceRef: `check:${skillId}`,
        weightPoints: isTrackMatch ? weights.skillCheck : Math.round(weights.skillCheck * 0.6),
      });
    }
  }

  // X_j- is strictly isolated noise / protected or formatting attributes
  const xMinus: XMinusItem[] = [
    { type: 'name', value: profile.name },
    { type: 'collegeTier', value: `${profile.collegeTier} College` },
    { type: 'resumeFormat', value: profile.resumeFormat },
    { type: 'hobby', value: profile.interests[0] ?? 'Tech reading' },
  ];

  return { xPlus, xMinus };
}

/**
 * Deterministic M2 Scorer.
 * Structurally accepts ONLY the X_j+ projection; X_j- is never an input to scoring.
 */
export function scoreCandidate(xPlus: XPlusItem[], _trackId: TrackId): ScoreBreakdown {
  // Structural projection guard: filter strictly to allowed X_j+ types
  const verifiedProjection = xPlus.filter(
    (item) =>
      (item.type === 'project' ||
        item.type === 'skill-check' ||
        item.type === 'metric' ||
        item.type === 'external-proof') &&
      Boolean(item.evidenceRef),
  );

  let shippedProjects = 0;
  let skillChecks = 0;
  let metrics = 0;
  let externalProof = 0;

  for (const item of verifiedProjection) {
    if (item.type === 'project') shippedProjects += item.weightPoints;
    if (item.type === 'skill-check') skillChecks += item.weightPoints;
    if (item.type === 'metric') metrics += item.weightPoints;
    if (item.type === 'external-proof') externalProof += item.weightPoints;
  }

  // Sub-caps keep balanced scoring out of 100
  shippedProjects = Math.min(48, shippedProjects);
  skillChecks = Math.min(28, skillChecks);
  metrics = Math.min(14, metrics);
  externalProof = Math.min(10, externalProof);

  const total = Math.min(100, shippedProjects + skillChecks + metrics + externalProof);

  return {
    total,
    components: {
      shippedProjects,
      skillChecks,
      metrics,
      externalProof,
    },
  };
}

export function evaluateGates(profile: ProfileState): PolicyGateResult[] {
  const disclaimer = 'Policy gate (typical, verify per company — never an input to merit score)';
  return [
    {
      id: 'gate-backlogs',
      label: 'Active Backlogs',
      rule: `<= ${CAMPUS_GATE_ASSUMPTIONS.maxActiveBacklogs} active backlogs`,
      passed: profile.activeBacklogs <= CAMPUS_GATE_ASSUMPTIONS.maxActiveBacklogs,
      actual: `${profile.activeBacklogs} active`,
      disclaimer,
    },
    {
      id: 'gate-cgpa',
      label: 'Minimum CGPA',
      rule: `>= ${CAMPUS_GATE_ASSUMPTIONS.minCgpa.toFixed(1)} CGPA`,
      passed: profile.cgpa >= CAMPUS_GATE_ASSUMPTIONS.minCgpa,
      actual: `${profile.cgpa.toFixed(2)} CGPA`,
      disclaimer,
    },
    {
      id: 'gate-grad',
      label: 'Graduation Cohort',
      rule: `Grad year in ${CAMPUS_GATE_ASSUMPTIONS.eligibleGradYears.join('/')}`,
      passed: CAMPUS_GATE_ASSUMPTIONS.eligibleGradYears.includes(profile.gradYear),
      actual: `Class of ${profile.gradYear}`,
      disclaimer,
    },
  ];
}

export function applyXMinusSwap(
  profile: ProfileState,
  swapType: 'name' | 'collegeTier' | 'format',
): { mutatedProfile: ProfileState; beforeLabel: string; afterLabel: string } {
  if (swapType === 'name') {
    const beforeLabel = profile.name;
    const afterLabel =
      profile.name.includes('Ananya') ? 'Vikram Deshmukh' : 'Ananya Kulkarni';
    return {
      mutatedProfile: { ...profile, name: afterLabel },
      beforeLabel,
      afterLabel,
    };
  }
  if (swapType === 'collegeTier') {
    const beforeLabel = profile.collegeTier;
    const afterLabel = profile.collegeTier === 'T1' ? 'T3' : 'T1';
    return {
      mutatedProfile: { ...profile, collegeTier: afterLabel },
      beforeLabel,
      afterLabel,
    };
  }
  const beforeLabel = profile.resumeFormat;
  const afterLabel =
    profile.resumeFormat === 'single-col-ats' ? 'two-col-modern' : 'single-col-ats';
  return {
    mutatedProfile: { ...profile, resumeFormat: afterLabel },
    beforeLabel,
    afterLabel,
  };
}

export function runDeterministicSwapTest(
  profile: ProfileState,
  projects: ProjectItem[],
  skills: Record<string, SkillProgress>,
  trackId: TrackId,
  swapType: 'name' | 'collegeTier' | 'format',
  llmAudit?: { llmBefore: number | null; llmAfter: number | null; source: 'gemini' | 'fallback' },
): { swapAudit: SwapAuditResult; receipt: Receipt } {
  const t0 = performance.now();
  const basePart = partitionResume(profile, projects, skills, trackId);
  const detBefore = scoreCandidate(basePart.xPlus, trackId).total;

  const { mutatedProfile, beforeLabel, afterLabel } = applyXMinusSwap(profile, swapType);
  const swappedPart = partitionResume(mutatedProfile, projects, skills, trackId);
  const detAfter = scoreCandidate(swappedPart.xPlus, trackId).total;
  const detDrift = Math.round((detAfter - detBefore) * 10) / 10;

  const llmBefore = llmAudit?.llmBefore ?? null;
  const llmAfter = llmAudit?.llmAfter ?? null;
  const llmDrift =
    llmBefore !== null && llmAfter !== null
      ? Math.round((llmAfter - llmBefore) * 10) / 10
      : null;

  const swapAudit: SwapAuditResult = {
    swapType,
    beforeLabel,
    afterLabel,
    detBefore,
    detAfter,
    detDrift,
    llmBefore,
    llmAfter,
    llmDrift,
    llmSource: llmAudit?.source ?? 'fallback',
    ts: new Date().toISOString(),
  };

  const receipt: Receipt = {
    id: `rcpt-m2-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: swapAudit.ts,
    module: 'M2',
    block: 6,
    kind: 'audit',
    source: 'deterministic',
    checks: [
      {
        rule: 'X_j- stripped before scoring',
        pass: true,
        detail: `Stripped ${swappedPart.xMinus.length} X_j- attributes (${swapType}: ${beforeLabel} -> ${afterLabel})`,
      },
      {
        rule: `Metamorphic ${swapType} invariance`,
        pass: detDrift === 0,
        detail: `Deterministic drift = ${detDrift.toFixed(1)} (expected 0.0)`,
      },
      {
        rule: 'LLM X-Ray Discriminant Audit',
        pass: llmDrift !== null ? Math.abs(llmDrift) < 0.01 : true,
        detail:
          llmDrift !== null
            ? `Gemini X-Ray drift = ${llmDrift > 0 ? '+' : ''}${llmDrift.toFixed(1)} (${llmBefore} -> ${llmAfter}); displayed score stays deterministic (${detBefore})`
            : 'LLM audit unavailable: fallback mode active',
      },
    ],
    before: `Det ${detBefore} · ${beforeLabel}`,
    after: `Det ${detAfter} · ${afterLabel}`,
    delta: `Det drift ${detDrift.toFixed(1)}${llmDrift !== null ? ` · LLM drift ${llmDrift.toFixed(1)}` : ''}`,
    status: detDrift === 0 ? 'pass' : 'fail',
    latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    paperRefs: ['castleman2026'],
  };

  return { swapAudit, receipt };
}

export function evaluateTwinTie(
  twinAProfile: ProfileState,
  twinAProjects: ProjectItem[],
  twinASkills: Record<string, SkillProgress>,
  twinBProfile: ProfileState,
  twinBProjects: ProjectItem[],
  twinBSkills: Record<string, SkillProgress>,
  trackId: TrackId,
  tieEpsilon = TIE_EPSILON,
) {
  const partA = partitionResume(twinAProfile, twinAProjects, twinASkills, trackId);
  const partB = partitionResume(twinBProfile, twinBProjects, twinBSkills, trackId);
  const scoreA = scoreCandidate(partA.xPlus, trackId);
  const scoreB = scoreCandidate(partB.xPlus, trackId);
  const delta = Math.abs(scoreA.total - scoreB.total);
  const abstained = delta <= tieEpsilon;

  return {
    twinA: { profile: twinAProfile, xPlus: partA.xPlus, xMinus: partA.xMinus, score: scoreA },
    twinB: { profile: twinBProfile, xPlus: partB.xPlus, xMinus: partB.xMinus, score: scoreB },
    delta,
    abstained,
  };
}
