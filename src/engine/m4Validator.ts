import {
  getResourceById,
  getResourcesForSkill,
  getSkillById,
  getSkillsForTrack,
} from '../data/dataset';
import type {
  DroppedRoadmapNode,
  PaperRefId,
  ProfileState,
  Receipt,
  ReceiptCheck,
  RoadmapNode,
  RoadmapState,
  SkillProgress,
  TrackId,
} from '../types/career';

export interface M4ValidationOutcome {
  roadmap: RoadmapState;
  receipt: Receipt;
}

function getEffectivePriority(skillId: string, trackId: TrackId): number {
  const skill = getSkillById(skillId);
  if (!skill) return 999;
  if (skill.trackId === trackId) return skill.priority;
  return 100 + skill.priority;
}

function checkRoadmapRules(
  nodes: RoadmapNode[],
  profile: ProfileState,
): { checks: ReceiptCheck[]; violations: string[] } {
  const violations: string[] = [];

  // R6: No duplicate skill nodes
  const seenSkills = new Set<string>();
  const duplicates: string[] = [];
  for (const n of nodes) {
    if (seenSkills.has(n.skillId)) {
      duplicates.push(n.skillId);
    }
    seenSkills.add(n.skillId);
  }
  const r6Pass = duplicates.length === 0;
  if (!r6Pass) {
    violations.push(`R6: Duplicate skill nodes detected (${duplicates.join(', ')})`);
  }

  // R1: Prerequisite DAG — no cycles and every prereq scheduled before dependent
  const nodeBySkill = new Map<string, RoadmapNode>();
  for (const n of nodes) {
    if (!nodeBySkill.has(n.skillId)) {
      nodeBySkill.set(n.skillId, n);
    }
  }

  // Cycle detection via 3-color DFS over roadmap nodes
  const color = new Map<string, 0 | 1 | 2>();
  let hasCycle = false;
  const dfsCycle = (skillId: string) => {
    color.set(skillId, 1);
    const node = nodeBySkill.get(skillId);
    if (node) {
      for (const pre of node.prereqIds) {
        if (!nodeBySkill.has(pre)) continue;
        const c = color.get(pre) ?? 0;
        if (c === 1) {
          hasCycle = true;
          return;
        }
        if (c === 0) dfsCycle(pre);
      }
    }
    color.set(skillId, 2);
  };
  for (const n of nodes) {
    if ((color.get(n.skillId) ?? 0) === 0) dfsCycle(n.skillId);
  }

  const orderViolations: string[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    for (const pre of n.prereqIds) {
      const preNode = nodeBySkill.get(pre);
      if (!preNode) continue;
      const preIdx = nodes.findIndex((x) => x.skillId === pre);
      if (preNode.weekEnd > n.weekStart || preIdx > i) {
        orderViolations.push(`${pre} must finish before ${n.skillId}`);
      }
    }
  }
  const r1Pass = !hasCycle && orderViolations.length === 0;
  if (!r1Pass) {
    violations.push(
      hasCycle
        ? 'R1: Prerequisite cycle detected in roadmap DAG'
        : `R1: Prerequisite ordering violated (${orderViolations.slice(0, 2).join('; ')})`,
    );
  }

  // R2: Weekly hours never exceed profile.weeklyHours (sequential week-capacity fill across [weekStart..weekEnd])
  const maxWeek = Math.max(profile.semesterEnd, ...nodes.map((n) => n.weekEnd), 1);
  const weekLoad = new Map<number, number>();
  for (const n of nodes) {
    let rem = n.hours;
    for (let w = n.weekStart; w <= n.weekEnd && rem > 0; w++) {
      const current = weekLoad.get(w) ?? 0;
      if (w < n.weekEnd) {
        const capLeft = Math.max(0, profile.weeklyHours - current);
        const take = Math.min(rem, capLeft);
        weekLoad.set(w, current + take);
        rem -= take;
      } else {
        // Any remaining hours at the node's final week land in weekEnd
        weekLoad.set(w, current + rem);
        rem = 0;
      }
    }
  }
  const overloadedWeeks: string[] = [];
  for (let w = 1; w <= maxWeek; w++) {
    const load = Math.round((weekLoad.get(w) ?? 0) * 10) / 10;
    if (load > profile.weeklyHours + 0.01) {
      overloadedWeeks.push(`Wk ${w}: ${load}h > ${profile.weeklyHours}h`);
    }
  }
  const r2Pass = overloadedWeeks.length === 0;
  if (!r2Pass) {
    violations.push(`R2: Weekly capacity exceeded (${overloadedWeeks.slice(0, 3).join(', ')})`);
  }

  // R3: All nodes finish on or before semesterEnd
  const lateNodes = nodes.filter((n) => n.weekEnd > profile.semesterEnd);
  const r3Pass = lateNodes.length === 0;
  if (!r3Pass) {
    violations.push(
      `R3: ${lateNodes.length} node(s) overrun semesterEnd Wk ${profile.semesterEnd} (${lateNodes
        .map((n) => n.skillId)
        .slice(0, 2)
        .join(', ')})`,
    );
  }

  // R4: Every resourceId exists in dataset, matches skillId, and costINR <= budgetINR
  const badResources: string[] = [];
  for (const n of nodes) {
    const res = getResourceById(n.resourceId);
    if (!res) {
      badResources.push(`${n.resourceId} (missing from dataset)`);
    } else if (res.skillId !== n.skillId) {
      badResources.push(`${res.id} (mapped to ${res.skillId}, expected ${n.skillId})`);
    } else if (res.costINR > profile.budgetINR) {
      badResources.push(`${res.id} (₹${res.costINR} > ₹${profile.budgetINR})`);
    }
  }
  const r4Pass = badResources.length === 0;
  if (!r4Pass) {
    violations.push(`R4: Invalid or over-budget resource (${badResources.slice(0, 2).join(', ')})`);
  }

  // R5: Bandwidth fit (low bandwidth profile cannot take normal/high bandwidth resources)
  const badBandwidth: string[] = [];
  if (profile.bandwidth === 'low') {
    for (const n of nodes) {
      const res = getResourceById(n.resourceId);
      if (res && res.bandwidth !== 'low') {
        badBandwidth.push(`${res.id} (${res.bandwidth} bandwidth on low-bandwidth profile)`);
      }
    }
  }
  const r5Pass = badBandwidth.length === 0;
  if (!r5Pass) {
    violations.push(`R5: Bandwidth mismatch (${badBandwidth.slice(0, 2).join(', ')})`);
  }

  const checks: ReceiptCheck[] = [
    {
      rule: 'R1 Prerequisite DAG',
      pass: r1Pass,
      detail: r1Pass ? 'Acyclic DAG; all prerequisites scheduled before dependents' : violations.find((v) => v.startsWith('R1')) ?? 'DAG violation',
    },
    {
      rule: 'R2 Weekly Hour Cap',
      pass: r2Pass,
      detail: r2Pass ? `All weeks <= ${profile.weeklyHours}h/wk` : overloadedWeeks.slice(0, 3).join('; '),
    },
    {
      rule: 'R3 Semester Deadline',
      pass: r3Pass,
      detail: r3Pass ? `All nodes finish <= Week ${profile.semesterEnd}` : `${lateNodes.length} node(s) finish after Week ${profile.semesterEnd}`,
    },
    {
      rule: 'R4 Grounded & Within Budget',
      pass: r4Pass,
      detail: r4Pass ? `All resources exist in dataset with cost <= ₹${profile.budgetINR}` : badResources.slice(0, 2).join('; '),
    },
    {
      rule: 'R5 Bandwidth Fit',
      pass: r5Pass,
      detail: r5Pass ? `Compatible with ${profile.bandwidth} bandwidth` : badBandwidth.slice(0, 2).join('; '),
    },
    {
      rule: 'R6 No Duplicate Skills',
      pass: r6Pass,
      detail: r6Pass ? `${nodes.length} unique skill nodes` : `Duplicates: ${duplicates.join(', ')}`,
    },
  ];

  return { checks, violations };
}

function selectBestResourceId(
  skillId: string,
  currentResourceId: string,
  profile: ProfileState,
): { resourceId: string; swappedReason?: string } {
  const current = getResourceById(currentResourceId);
  const currentValid =
    current &&
    current.skillId === skillId &&
    current.costINR <= profile.budgetINR &&
    (profile.bandwidth !== 'low' || current.bandwidth === 'low');

  if (currentValid) {
    return { resourceId: current.id };
  }

  const candidates = getResourcesForSkill(skillId).filter(
    (r) =>
      r.costINR <= profile.budgetINR &&
      (profile.bandwidth !== 'low' || r.bandwidth === 'low'),
  );

  // Fallback to cheapest valid in dataset for that skill
  const sorted = [...candidates].sort((a, b) => {
    if (a.costINR !== b.costINR) return a.costINR - b.costINR;
    if (a.bandwidth !== b.bandwidth) return a.bandwidth === 'low' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  if (sorted.length > 0) {
    return {
      resourceId: sorted[0].id,
      swappedReason: `Swapped resource ${currentResourceId || 'none'} -> ${sorted[0].id} (₹${sorted[0].costINR}, ${sorted[0].bandwidth} bw)`,
    };
  }

  // If even low-bandwidth filter had 0 candidates (should not happen in bundled dataset), pick cheapest cost
  const anySkillRes = getResourcesForSkill(skillId).sort((a, b) => a.costINR - b.costINR);
  if (anySkillRes.length > 0) {
    return {
      resourceId: anySkillRes[0].id,
      swappedReason: `Swapped resource ${currentResourceId} -> ${anySkillRes[0].id}`,
    };
  }

  return { resourceId: currentResourceId };
}

function topoSortDeterministic(nodes: RoadmapNode[], trackId: TrackId): RoadmapNode[] {
  const bySkill = new Map<string, RoadmapNode>();
  for (const n of nodes) bySkill.set(n.skillId, n);

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const n of nodes) {
    inDegree.set(n.skillId, 0);
    dependents.set(n.skillId, []);
  }

  for (const n of nodes) {
    for (const pre of n.prereqIds) {
      if (bySkill.has(pre) && pre !== n.skillId) {
        inDegree.set(n.skillId, (inDegree.get(n.skillId) ?? 0) + 1);
        dependents.get(pre)?.push(n.skillId);
      }
    }
  }

  const ready: RoadmapNode[] = nodes
    .filter((n) => (inDegree.get(n.skillId) ?? 0) === 0)
    .sort((a, b) => {
      const pa = getEffectivePriority(a.skillId, trackId);
      const pb = getEffectivePriority(b.skillId, trackId);
      return pa !== pb ? pa - pb : a.skillId.localeCompare(b.skillId);
    });

  const sorted: RoadmapNode[] = [];
  const visited = new Set<string>();

  while (ready.length > 0) {
    const curr = ready.shift()!;
    if (visited.has(curr.skillId)) continue;
    visited.add(curr.skillId);
    sorted.push(curr);

    for (const depId of dependents.get(curr.skillId) ?? []) {
      const nextDeg = (inDegree.get(depId) ?? 0) - 1;
      inDegree.set(depId, nextDeg);
      if (nextDeg === 0) {
        const depNode = bySkill.get(depId);
        if (depNode) {
          ready.push(depNode);
          ready.sort((a, b) => {
            const pa = getEffectivePriority(a.skillId, trackId);
            const pb = getEffectivePriority(b.skillId, trackId);
            return pa !== pb ? pa - pb : a.skillId.localeCompare(b.skillId);
          });
        }
      }
    }
  }

  // If cycle existed, append remaining nodes ordered by priority with cyclic prereqs stripped
  if (sorted.length < nodes.length) {
    const remaining = nodes
      .filter((n) => !visited.has(n.skillId))
      .sort((a, b) => getEffectivePriority(a.skillId, trackId) - getEffectivePriority(b.skillId, trackId));
    for (const rem of remaining) {
      sorted.push({
        ...rem,
        prereqIds: rem.prereqIds.filter((p) => visited.has(p)),
      });
      visited.add(rem.skillId);
    }
  }

  return sorted;
}

function packIntoWeeks(nodes: RoadmapNode[], weeklyHours: number): RoadmapNode[] {
  const safeCap = Math.max(1, weeklyHours);
  let cursorHour = 0;

  return nodes.map((n) => {
    const dur = Math.max(1, n.hours);
    const startHour = cursorHour;
    const endHour = startHour + dur;
    const weekStart = Math.floor(startHour / safeCap) + 1;
    const weekEnd = Math.floor((endHour - 1) / safeCap) + 1;
    cursorHour = endHour;
    return {
      ...n,
      weekStart,
      weekEnd,
    };
  });
}

export function validateAndRepairRoadmap(
  inputNodes: RoadmapNode[],
  profile: ProfileState,
  trackId: TrackId,
  source: 'deterministic' | 'gemini' | 'fallback' = 'deterministic',
): M4ValidationOutcome {
  const t0 = performance.now();
  const initialCheck = checkRoadmapRules(inputNodes, profile);

  if (initialCheck.violations.length === 0) {
    const receipt: Receipt = {
      id: `rcpt-m4-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: new Date().toISOString(),
      module: 'M4',
      block: 2,
      kind: 'validation',
      source,
      checks: initialCheck.checks,
      before: `${inputNodes.length} nodes · 0 violations`,
      after: `${inputNodes.length} nodes · PASS`,
      delta: '0 repairs needed',
      status: 'pass',
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
      paperRefs: ['correa2025'],
    };

    return {
      roadmap: {
        nodes: inputNodes,
        status: 'valid',
        lastViolations: [],
        lastRepairs: [],
        droppedNodes: [],
      },
      receipt,
    };
  }

  // Deterministic Repair Pipeline
  const repairsApplied: string[] = [];
  const droppedNodes: DroppedRoadmapNode[] = [];

  // Step 1: Deduplicate by skillId (R6), preserving first occurrence
  const deduped: RoadmapNode[] = [];
  const seen = new Set<string>();
  for (const n of inputNodes) {
    if (seen.has(n.skillId)) {
      repairsApplied.push(`Removed duplicate node ${n.skillId}`);
      continue;
    }
    seen.add(n.skillId);
    const skillMeta = getSkillById(n.skillId);
    const validPrereqs = skillMeta ? skillMeta.prereqIds : n.prereqIds;
    const hours = skillMeta ? skillMeta.hours : Math.max(1, n.hours);

    // Step 2: Swap invalid / over-budget / high-bandwidth resources (R4, R5)
    const resChoice = selectBestResourceId(n.skillId, n.resourceId, profile);
    if (resChoice.swappedReason) {
      repairsApplied.push(resChoice.swappedReason);
    }

    deduped.push({
      ...n,
      hours,
      prereqIds: validPrereqs,
      resourceId: resChoice.resourceId,
    });
  }

  // Step 3: Topologically re-sort (R1)
  let working = topoSortDeterministic(deduped, trackId);
  if (initialCheck.violations.some((v) => v.startsWith('R1'))) {
    repairsApplied.push('Topologically re-sorted prerequisite DAG');
  }

  // Step 4: Pack into weeks respecting weeklyHours (R2) and semesterEnd (R3)
  working = packIntoWeeks(working, profile.weeklyHours);
  if (initialCheck.violations.some((v) => v.startsWith('R2') || v.startsWith('R3'))) {
    repairsApplied.push(
      `Re-packed schedule sequentially (<= ${profile.weeklyHours}h/wk, target <= Wk ${profile.semesterEnd})`,
    );
  }

  // Step 5: If still exceeding semesterEnd (R3), drop lowest-priority nodes & their dependents
  const totalBudgetHours = Math.max(1, profile.semesterEnd * profile.weeklyHours);
  const sumHours = (arr: RoadmapNode[]) => arr.reduce((acc, item) => acc + item.hours, 0);

  while (working.length > 0 && (sumHours(working) > totalBudgetHours || working.some((n) => n.weekEnd > profile.semesterEnd))) {
    // Pick candidate with highest priority number (lowest priority for the track), preferring leaf nodes
    const hasDependentInWorking = new Set<string>();
    for (const n of working) {
      for (const pre of n.prereqIds) {
        hasDependentInWorking.add(pre);
      }
    }

    const leaves = working.filter((n) => !hasDependentInWorking.has(n.skillId));
    const pool = leaves.length > 0 ? leaves : working;
    const victim = [...pool].sort((a, b) => {
      const pa = getEffectivePriority(a.skillId, trackId);
      const pb = getEffectivePriority(b.skillId, trackId);
      if (pa !== pb) return pb - pa; // drop highest number (lowest priority) first
      return b.skillId.localeCompare(a.skillId);
    })[0];

    working = working.filter((n) => n.skillId !== victim.skillId);
    const reason = `Exceeds ${profile.semesterEnd}-week capacity (${profile.weeklyHours}h/wk = ${totalBudgetHours}h max); lowest-priority leaf dropped`;
    droppedNodes.push({ skillId: victim.skillId, reason });
    repairsApplied.push(`Dropped ${victim.skillId} (${victim.hours}h): ${reason}`);
    working = packIntoWeeks(working, profile.weeklyHours);
  }

  const finalCheck = checkRoadmapRules(working, profile);
  const paperRefs: PaperRefId[] = ['correa2025'];

  const receipt: Receipt = {
    id: `rcpt-m4-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: new Date().toISOString(),
    module: 'M4',
    block: 2,
    kind: 'repair',
    source,
    checks: finalCheck.checks,
    before: `${inputNodes.length} nodes · ${initialCheck.violations.length} violation(s): ${initialCheck.violations.join(' | ')}`,
    after: `${working.length} nodes · ${finalCheck.violations.length === 0 ? 'PASS' : 'INVALID'} (${droppedNodes.length} dropped)`,
    delta: `${repairsApplied.length} repair(s) applied`,
    status: finalCheck.violations.length === 0 ? 'repaired' : 'fail',
    latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    paperRefs,
  };

  return {
    roadmap: {
      nodes: working,
      status: finalCheck.violations.length === 0 ? 'repaired' : 'invalid',
      lastViolations: initialCheck.violations,
      lastRepairs: repairsApplied,
      droppedNodes,
    },
    receipt,
  };
}

export function buildDefaultRoadmapForTrack(
  trackId: TrackId,
  skills: Record<string, SkillProgress>,
  profile: ProfileState,
): M4ValidationOutcome {
  const trackSkills = getSkillsForTrack(trackId);
  const candidateNodes: RoadmapNode[] = [];

  for (const sk of trackSkills) {
    const progress = skills[sk.id];
    if (progress?.checkPassed) continue; // skip already verified skills
    const res = selectBestResourceId(sk.id, '', profile);
    candidateNodes.push({
      id: `rn-${sk.id}`,
      skillId: sk.id,
      hours: sk.hours,
      prereqIds: sk.prereqIds,
      resourceId: res.resourceId,
      weekStart: 1,
      weekEnd: 1,
    });
  }

  return validateAndRepairRoadmap(candidateNodes, profile, trackId, 'deterministic');
}
