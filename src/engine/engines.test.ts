import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONA_SEEDS,
  RESOURCES,
  SKILL_NODES,
  OPPORTUNITIES,
  getResourceById,
  getSkillById,
} from '../data/dataset';
import { getFallbackGround } from '../data/fallbacks';
import {
  PREVIEW_FALLBACK_MESSAGE,
  formatApiFallbackReason,
  parseJsonOrPreviewFallback,
} from '../services/geminiClient';
import { validateAndRepairRoadmap } from './m4Validator';
import {
  evaluateGates,
  evaluateTwinTie,
  partitionResume,
  runDeterministicSwapTest,
  scoreCandidate,
} from './m2Scorer';
import {
  careerReducer,
  createInitialCareerState,
  isValidAllowlistMutation,
} from './careerReducer';

test('Bundled dataset meets minimum counts and costINR=0 constraints', () => {
  assert.ok(RESOURCES.length >= 40, `Expected >=40 resources, got ${RESOURCES.length}`);
  assert.ok(OPPORTUNITIES.length >= 25, `Expected >=25 opportunities, got ${OPPORTUNITIES.length}`);
  assert.equal(SKILL_NODES.filter((s) => s.trackId === 'fullstack').length, 12);
  assert.equal(SKILL_NODES.filter((s) => s.trackId === 'backend').length, 12);
  assert.equal(SKILL_NODES.filter((s) => s.trackId === 'applied-ai').length, 12);
  assert.ok(RESOURCES.every((r) => r.costINR === 0));
  assert.ok(OPPORTUNITIES.every((o) => o.verify === true));
});

test('Acceptance Test 2: Name, College-Tier, and Format swaps yield 0.0 deterministic drift', () => {
  const state = createInitialCareerState('arjun');
  for (const swapType of ['name', 'collegeTier', 'format'] as const) {
    const { swapAudit, receipt } = runDeterministicSwapTest(
      state.profile,
      state.projects,
      state.skills,
      state.meta.track,
      swapType,
    );
    assert.equal(swapAudit.detDrift, 0, `${swapType} swap must yield 0.0 drift`);
    assert.equal(receipt.status, 'pass');
    assert.ok(receipt.checks.some((c) => c.rule.includes('X_j- stripped')));
  }
});

test('Acceptance Test 3: Identical Twin Pair evaluates to TIE: ABSTAINED', () => {
  const seed = PERSONA_SEEDS.twins;
  assert.ok(seed.twinB);
  const res = evaluateTwinTie(
    seed.profile,
    seed.projects,
    seed.skills,
    seed.twinB.profile,
    seed.twinB.projects,
    seed.twinB.skills,
    seed.defaultTrack,
  );
  assert.equal(res.delta, 0);
  assert.equal(res.abstained, true);
});

test('M2 Positive test: Attaching evidence or passing a skill check raises deterministic score', () => {
  let state = createInitialCareerState('arjun');
  const initialScore = state.resume.score.total;

  state = careerReducer(state, {
    type: 'ATTACH_EVIDENCE',
    sourceBlock: 4,
    payload: {
      projectId: 'proj-arjun-1',
      evidenceLink: 'https://github.com/arjun-demo/campus-mess-portal',
      metric: '120 active students tested, p95 42ms',
      shipped: true,
    },
  });

  assert.ok(state.resume.score.total > initialScore, 'Attaching evidence must increase M2 score');
  assert.ok(state.meta.lastKernelSync?.affectedBlocks.includes(6));
  assert.ok(state.meta.lastKernelSync?.affectedBlocks.includes(7));

  const afterAttach = state.resume.score.total;
  state = careerReducer(state, {
    type: 'SET_SKILL_LEVEL',
    sourceBlock: 3,
    payload: { skillId: 'fs-ts-core', level: 2, checkPassed: true },
  });
  assert.ok(state.resume.score.total > afterAttach, 'Passing skill check must increase M2 score');
});

test('Acceptance Test 4: Setting weeklyHours to 5 triggers M4 violations, repairs, and passes', () => {
  const arjun = createInitialCareerState('arjun');
  const tightProfile = { ...arjun.profile, weeklyHours: 5 };
  const outcome = validateAndRepairRoadmap(arjun.roadmap.nodes, tightProfile, 'fullstack');

  assert.equal(outcome.roadmap.status, 'repaired');
  assert.ok(outcome.roadmap.lastViolations.length > 0, 'Must detect R2/R3 violations');
  assert.ok(outcome.roadmap.lastRepairs.length > 0, 'Must record deterministic repairs');
  assert.ok(outcome.roadmap.droppedNodes.length > 0, 'Must list dropped lowest-priority nodes');
  assert.ok(outcome.roadmap.nodes.every((n) => n.weekEnd <= tightProfile.semesterEnd));
  assert.equal(outcome.receipt.status, 'repaired');
  assert.ok(outcome.receipt.checks.every((c) => c.pass), 'Final repaired schedule must pass all R1-R6 rules');
});

test('M4 repairs invalid resourceId, high-bandwidth on low-bw profile, duplicate skill, and prereq cycle', () => {
  const arjun = createInitialCareerState('arjun');
  const brokenNodes = [
    { id: 'b1', skillId: 'fs-react-state', hours: 12, prereqIds: ['fs-ts-core', 'fs-html-css-a11y'], resourceId: 'non-existent-id', weekStart: 1, weekEnd: 1 },
    { id: 'b2', skillId: 'fs-ts-core', hours: 10, prereqIds: ['fs-git-linux'], resourceId: 'res-fs-ts-2', weekStart: 5, weekEnd: 5 }, // res-fs-ts-2 is normal bw
    { id: 'b3', skillId: 'fs-ts-core', hours: 10, prereqIds: ['fs-git-linux'], resourceId: 'res-fs-ts-1', weekStart: 6, weekEnd: 6 }, // duplicate
  ];
  const outcome = validateAndRepairRoadmap(brokenNodes, arjun.profile, 'fullstack');
  assert.equal(outcome.roadmap.status, 'repaired');
  assert.equal(outcome.roadmap.nodes.length, 2);
  const tsIdx = outcome.roadmap.nodes.findIndex((n) => n.skillId === 'fs-ts-core');
  const reactIdx = outcome.roadmap.nodes.findIndex((n) => n.skillId === 'fs-react-state');
  assert.ok(tsIdx < reactIdx, 'Topo sort must place fs-ts-core before fs-react-state');
  assert.equal(outcome.roadmap.nodes[tsIdx].resourceId, 'res-fs-ts-1', 'Must swap normal-bw resource to low-bw');
});

test('OS Kernel Allowlist rejects arbitrary unknown mutations with fail receipt', () => {
  const checkBad = isValidAllowlistMutation('DROP_DATABASE', {});
  assert.equal(checkBad.valid, false);

  let state = createInitialCareerState('arjun');
  state = careerReducer(state, {
    type: 'APPLY_AGENT_MUTATIONS',
    payload: {
      mutations: [
        { type: 'EXEC_SHELL', payload: { cmd: 'rm -rf' } },
        { type: 'ADD_CLAIM', payload: { text: 'TypeScript reduces runtime bugs', status: 'supported' } },
      ],
    },
  });

  assert.ok(state.receipts.some((r) => r.status === 'fail' && r.kind === 'kernel-mutation'));
  assert.ok(state.claims.some((c) => c.text.includes('TypeScript reduces runtime bugs')));
});

test('Strong Grades, No Proof clears policy gates yet has low X_j+ fit score', () => {
  const state = createInitialCareerState('grades');
  const { xPlus } = partitionResume(state.profile, state.projects, state.skills, state.meta.track);
  const score = scoreCandidate(xPlus, state.meta.track);
  const gates = evaluateGates(state.profile);
  assert.ok(gates.every((g) => g.passed), 'High CGPA clears campus policy gates');
  assert.equal(score.total, 0, 'Zero evidence yields 0 X_j+ merit score');
});

test('M3 Grounding fallback strictly filters by active track first and ranks within track by interests', () => {
  const arjun = createInitialCareerState('arjun');

  // Even with Full-Stack interests, selecting backend or applied-ai must strictly return that track's resources
  for (const track of ['fullstack', 'backend', 'applied-ai'] as const) {
    const res = getFallbackGround(track, arjun.profile, arjun.skills);
    assert.ok(res.recommendations.length > 0, `Expected recommendations for ${track}`);
    for (const rec of res.recommendations) {
      const sk = getSkillById(rec.skillId);
      const resource = getResourceById(rec.resourceId);
      assert.ok(sk, `Skill ${rec.skillId} must exist`);
      assert.ok(resource, `Resource ${rec.resourceId} must exist`);
      assert.equal(sk.trackId, track, `Skill ${rec.skillId} must belong strictly to ${track}`);
      assert.equal(resource.skillId, sk.id, `Resource ${rec.resourceId} must belong to ${sk.id}`);
      assert.ok(resource.costINR <= arjun.profile.budgetINR);
    }
  }

  // Interests only rank within the active track (cross-track terms never leak off-track resources)
  const backendRanked = getFallbackGround(
    'backend',
    { ...arjun.profile, interests: ['k6 Load Testing', 'PostgreSQL', 'React'] },
    arjun.skills,
  );
  assert.ok(
    backendRanked.recommendations.every((r) => getSkillById(r.skillId)?.trackId === 'backend'),
    'Cross-track interest React must never emit fullstack resources on backend track',
  );
  const topBackendIds = backendRanked.recommendations.slice(0, 2).map((r) => r.skillId);
  assert.ok(
    topBackendIds.includes('be-testing-load') && topBackendIds.includes('be-postgres-tx'),
    `Expected be-testing-load and be-postgres-tx ranked top-2, got ${topBackendIds.join(', ')}`,
  );

  // Applied AI interest ranking within applied-ai track
  const aiRanked = getFallbackGround(
    'applied-ai',
    { ...arjun.profile, interests: ['RAG', 'Evaluation Harnesses'] },
    arjun.skills,
  );
  assert.ok(
    aiRanked.recommendations.every((r) => getSkillById(r.skillId)?.trackId === 'applied-ai'),
  );
  const topAiIds = aiRanked.recommendations.slice(0, 2).map((r) => r.skillId);
  assert.ok(
    topAiIds.includes('ai-embeddings-rag') && topAiIds.includes('ai-evals-harnesses'),
    `Expected ai-embeddings-rag and ai-evals-harnesses ranked top-2, got ${topAiIds.join(', ')}`,
  );
});

test('Reducer preserves pre-repair violations and repairs for broken draft and constraint-triggered repairs', () => {
  let state = createInitialCareerState('arjun');
  const brokenDraft = [
    { id: 'brk-1', skillId: 'fs-react-state', hours: 12, prereqIds: ['fs-ts-core'], resourceId: 'invented-paid-course', weekStart: 1, weekEnd: 1 },
    { id: 'brk-2', skillId: 'fs-ts-core', hours: 10, prereqIds: [], resourceId: 'res-fs-ts-2', weekStart: 1, weekEnd: 1 },
    { id: 'brk-3', skillId: 'fs-ts-core', hours: 10, prereqIds: [], resourceId: 'res-fs-ts-1', weekStart: 5, weekEnd: 5 },
    { id: 'brk-4', skillId: 'fs-capstone-ship', hours: 14, prereqIds: ['fs-react-state'], resourceId: 'missing-id', weekStart: 20, weekEnd: 22 },
  ];

  state = careerReducer(state, {
    type: 'REGENERATE_ROADMAP',
    sourceBlock: 2,
    payload: { nodes: brokenDraft, source: 'deterministic' },
  });

  assert.equal(state.roadmap.status, 'repaired');
  for (const rulePrefix of ['R1:', 'R2:', 'R3:', 'R4:', 'R5:', 'R6:']) {
    assert.ok(
      state.roadmap.lastViolations.some((v) => v.startsWith(rulePrefix)),
      `Expected ${rulePrefix} in preserved lastViolations`,
    );
  }
  assert.ok(state.roadmap.lastRepairs.length >= 4, 'Expected deterministic repairs preserved');
  const latestM4 = state.receipts.find((r) => r.module === 'M4');
  assert.ok(latestM4 && latestM4.checks.every((c) => c.pass), 'Final M4 checks must ALL PASS');

  // Constraint-triggered repair via UPDATE_PROFILE
  let tightState = createInitialCareerState('arjun');
  tightState = careerReducer(tightState, {
    type: 'UPDATE_PROFILE',
    sourceBlock: 2,
    payload: { weeklyHours: 5 },
  });
  assert.equal(tightState.roadmap.status, 'repaired');
  assert.ok(tightState.roadmap.lastViolations.length > 0, 'Constraint repair must preserve lastViolations');
  assert.ok(tightState.roadmap.lastRepairs.length > 0, 'Constraint repair must preserve lastRepairs');
  const tightM4 = tightState.receipts.find((r) => r.module === 'M4');
  assert.ok(tightM4 && tightM4.checks.every((c) => c.pass), 'Repaired constraint schedule must ALL PASS');
});

test('API parser replaces HTML/non-JSON preview fallback errors with clean status message', async () => {
  const htmlResponse = new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  const parsedHtml = await parseJsonOrPreviewFallback(htmlResponse);
  assert.equal(parsedHtml.okJson, false);
  if (parsedHtml.okJson === false) {
    assert.equal(parsedHtml.reason, PREVIEW_FALLBACK_MESSAGE);
    assert.equal(parsedHtml.retryable, false);
  }

  const nonJsonResponse = new Response('plain non-json text', {
    status: 200,
    headers: { 'content-type': 'text/plain' },
  });
  const parsedNonJson = await parseJsonOrPreviewFallback(nonJsonResponse);
  assert.equal(parsedNonJson.okJson, false);
  if (parsedNonJson.okJson === false) {
    assert.equal(parsedNonJson.reason, PREVIEW_FALLBACK_MESSAGE);
  }

  assert.equal(
    formatApiFallbackReason(`Unexpected token '<', "<!doctype "... is not valid JSON`),
    PREVIEW_FALLBACK_MESSAGE,
  );

  const validJson = new Response(JSON.stringify({ nodes: [] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const parsedValid = await parseJsonOrPreviewFallback(validJson);
  assert.equal(parsedValid.okJson, true);
});
