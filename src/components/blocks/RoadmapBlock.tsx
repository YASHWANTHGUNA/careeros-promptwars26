import React, { useState } from 'react';
import { GitBranch, Sliders, Sparkles, RefreshCw, AlertTriangle, CheckCircle2, Wrench } from 'lucide-react';
import { getResourceById, getSkillById, TRACKS } from '../../data/dataset';
import { PREVIEW_FALLBACK_MESSAGE, requestRoadmapDraft } from '../../services/geminiClient';
import type { CareerAction } from '../../engine/careerReducer';
import type { CareerState, RoadmapNode } from '../../types/career';

interface RoadmapBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

export const RoadmapBlock: React.FC<RoadmapBlockProps> = ({ state, dispatch }) => {
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);

  const latestM4Receipt = state.receipts.find((r) => r.module === 'M4');
  const totalScheduledHours = state.roadmap.nodes.reduce((acc, n) => acc + n.hours, 0);
  const capacityHours = state.profile.weeklyHours * state.profile.semesterEnd;

  const handleDraftViaGemini = async () => {
    setDraftLoading(true);
    setDraftNote(null);
    const res = await requestRoadmapDraft(state);

    if (res.source === 'fallback') {
      dispatch({ type: 'SET_MODE', payload: { mode: 'fallback' } });
    } else if (!state.meta.forceApiFail) {
      dispatch({ type: 'SET_MODE', payload: { mode: 'live' } });
    }

    const draftedNodes: RoadmapNode[] = res.data.nodes.map((n, idx) => ({
      id: `draft-${idx}-${n.skillId}`,
      skillId: n.skillId,
      hours: Math.max(1, Number(n.hours) || 8),
      prereqIds: Array.isArray(n.prereqIds) ? n.prereqIds : [],
      resourceId: n.resourceId || '',
      weekStart: 1,
      weekEnd: 1,
    }));

    dispatch({
      type: 'REGENERATE_ROADMAP',
      sourceBlock: 2,
      payload: {
        nodes: draftedNodes,
        source: res.source,
      },
    });

    setDraftNote(
      res.source === 'gemini'
        ? `Gemini drafted ${draftedNodes.length} nodes (${res.latencyMs}ms); M4 deterministic validator checked & packed.`
        : res.errorReason === PREVIEW_FALLBACK_MESSAGE
          ? `${PREVIEW_FALLBACK_MESSAGE} M4 deterministic validator checked & packed.`
          : `Fallback draft used (${res.errorReason ?? 'offline'}); M4 deterministic validator checked & packed.`,
    );
    setDraftLoading(false);
  };

  const handleInjectBrokenDraft = () => {
    const track = state.meta.track;
    const sampleSkills =
      track === 'fullstack'
        ? ['fs-react-state', 'fs-ts-core', 'fs-ts-core', 'fs-capstone-ship']
        : track === 'backend'
          ? ['be-postgres-tx', 'be-api-contracts', 'be-api-contracts', 'be-capstone-service']
          : ['ai-evals-harnesses', 'ai-structured-json', 'ai-structured-json', 'ai-capstone-eval'];

    const broken: RoadmapNode[] = [
      { id: 'brk-1', skillId: sampleSkills[0], hours: 12, prereqIds: [sampleSkills[1]], resourceId: 'invented-paid-course', weekStart: 1, weekEnd: 1 },
      { id: 'brk-2', skillId: sampleSkills[1], hours: 10, prereqIds: [], resourceId: 'res-fs-ts-2', weekStart: 1, weekEnd: 1 },
      { id: 'brk-3', skillId: sampleSkills[2], hours: 10, prereqIds: [], resourceId: 'res-fs-ts-1', weekStart: 5, weekEnd: 5 },
      { id: 'brk-4', skillId: sampleSkills[3], hours: 14, prereqIds: [sampleSkills[0]], resourceId: 'missing-id', weekStart: 20, weekEnd: 22 },
    ];

    dispatch({
      type: 'REGENERATE_ROADMAP',
      sourceBlock: 2,
      payload: { nodes: broken, source: 'deterministic' },
    });
    setDraftNote('Injected intentionally broken draft (inverted prereq, Wk 1 overload, duplicate skill, invalid/high-bw resources, Wk 22 overflow) -> M4 repaired deterministically.');
  };

  const statusBadgeStyle =
    state.roadmap.status === 'valid'
      ? 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]'
      : state.roadmap.status === 'repaired'
        ? 'border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#F59E0B]'
        : 'border-[#FB7185]/50 bg-[#FB7185]/10 text-[#FB7185]';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
            Block 2 · Flagship M4 Deterministic Plan Validator
          </div>
          <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
            {TRACKS[state.meta.track].label} Roadmap
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Gemini may draft nodes, but deterministic M4 rules (R1–R6) always validate, repair, and pack schedules client-side.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2.5 py-1 rounded border font-mono text-xs uppercase ${statusBadgeStyle}`}>
            {state.roadmap.status === 'valid' ? 'PASS' : state.roadmap.status === 'repaired' ? 'REPAIRED -> PASS' : 'INVALID'}
          </span>
          <button
            type="button"
            onClick={() => dispatch({ type: 'REGENERATE_ROADMAP', sourceBlock: 2 })}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#1F2937] bg-[#0D1117] hover:border-[#22D3EE]/60 text-xs text-[#E5E7EB] cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Rebuild &amp; Validate</span>
          </button>
          <button
            type="button"
            onClick={handleDraftViaGemini}
            disabled={draftLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#22D3EE]/50 bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 text-xs font-medium text-[#22D3EE] cursor-pointer transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{draftLoading ? 'Drafting...' : 'Draft via Gemini'}</span>
          </button>
          <button
            type="button"
            onClick={handleInjectBrokenDraft}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 hover:bg-[#F59E0B]/20 text-xs text-[#F59E0B] cursor-pointer transition-colors"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Test Repair on Broken Draft</span>
          </button>
        </div>
      </div>

      {draftNote && (
        <div className="rounded border border-[#22D3EE]/40 bg-[#22D3EE]/5 px-3.5 py-2 text-xs text-[#E5E7EB] font-mono">
          {draftNote}
        </div>
      )}

      {/* Constraint Sliders (Instant Re-Validation) */}
      <section className="hud-panel hud-brackets rounded p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
            <Sliders className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Live Constraint Controls (Instant M4 Re-Validation)</span>
          </div>
          <div className="font-mono text-xs text-[#9CA3AF]">
            Capacity: <span className="text-[#E5E7EB]">{totalScheduledHours}h</span> scheduled /{' '}
            <span className="text-[#22D3EE]">{capacityHours}h</span> max
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="weekly-hours-slider" className="text-[#9CA3AF]">
                Weekly Hours Cap
              </label>
              <span className="font-mono text-[#22D3EE] font-semibold">
                {state.profile.weeklyHours}h/wk
              </span>
            </div>
            <input
              id="weekly-hours-slider"
              type="range"
              min={3}
              max={25}
              step={1}
              value={state.profile.weeklyHours}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 2,
                  payload: { weeklyHours: Number(e.target.value) },
                })
              }
              className="w-full accent-[#22D3EE] cursor-pointer"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  dispatch({
                    type: 'UPDATE_PROFILE',
                    sourceBlock: 2,
                    payload: { weeklyHours: 5 },
                  })
                }
                className="px-2.5 py-1 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#F59E0B]/60 text-[11px] font-mono text-[#F59E0B] cursor-pointer whitespace-nowrap"
              >
                Set 5h/wk
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatch({
                    type: 'UPDATE_PROFILE',
                    sourceBlock: 2,
                    payload: { weeklyHours: 12, semesterEnd: 12 },
                  });
                  dispatch({ type: 'REGENERATE_ROADMAP', sourceBlock: 2 });
                }}
                className="px-2.5 py-1 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-[11px] font-mono text-[#9CA3AF] hover:text-[#E5E7EB] cursor-pointer whitespace-nowrap"
              >
                Restore 12h/12wk
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="semester-end-slider" className="text-[#9CA3AF]">
                Semester End Week
              </label>
              <span className="font-mono text-[#22D3EE] font-semibold">
                Week {state.profile.semesterEnd}
              </span>
            </div>
            <input
              id="semester-end-slider"
              type="range"
              min={3}
              max={20}
              step={1}
              value={state.profile.semesterEnd}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 2,
                  payload: { semesterEnd: Number(e.target.value) },
                })
              }
              className="w-full accent-[#22D3EE] cursor-pointer"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  dispatch({
                    type: 'UPDATE_PROFILE',
                    sourceBlock: 2,
                    payload: { semesterEnd: 5 },
                  })
                }
                className="px-2.5 py-1 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#F59E0B]/60 text-[11px] font-mono text-[#F59E0B] cursor-pointer whitespace-nowrap"
              >
                Shorten to Wk 5
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="roadmap-bw-select" className="block text-xs text-[#9CA3AF]">
              Bandwidth Constraint
            </label>
            <select
              id="roadmap-bw-select"
              value={state.profile.bandwidth}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 2,
                  payload: { bandwidth: e.target.value as 'low' | 'normal' },
                })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-xs text-[#E5E7EB]"
            >
              <option value="low">Low (Text/CLI only)</option>
              <option value="normal">Normal (Video OK)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="roadmap-budget-input" className="block text-xs text-[#9CA3AF]">
              Max Budget (INR)
            </label>
            <input
              id="roadmap-budget-input"
              type="number"
              min={0}
              step={500}
              value={state.profile.budgetINR}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 2,
                  payload: { budgetINR: Math.max(0, Number(e.target.value)) },
                })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-xs font-mono text-[#E5E7EB]"
            />
          </div>
        </div>
      </section>

      {/* Validator Pipeline Panel: Violations -> Repairs -> Final PASS */}
      <section className="hud-panel rounded p-4 space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
          Validator Pipeline: Violations Found → Repairs Applied → Final Status
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
          {/* Step 1: Violations */}
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#9CA3AF] uppercase">1. Violations Found</span>
              <span className={state.roadmap.lastViolations.length > 0 ? 'text-[#F59E0B]' : 'text-[#34D399]'}>
                {state.roadmap.lastViolations.length}
              </span>
            </div>
            {state.roadmap.lastViolations.length === 0 ? (
              <div className="text-[#34D399] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Zero rule violations on input plan.</span>
              </div>
            ) : (
              <ul className="space-y-1 text-[#F59E0B] font-mono text-[11px]">
                {state.roadmap.lastViolations.map((v, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{v}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Step 2: Repairs Applied */}
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#9CA3AF] uppercase">2. Deterministic Repairs</span>
              <span className="text-[#22D3EE]">{state.roadmap.lastRepairs.length}</span>
            </div>
            {state.roadmap.lastRepairs.length === 0 ? (
              <div className="text-[#9CA3AF]">No repairs required.</div>
            ) : (
              <ul className="space-y-1 text-[#E5E7EB] font-mono text-[11px] max-h-40 overflow-y-auto hud-scroll">
                {state.roadmap.lastRepairs.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Step 3: Final Checks (R1-R6) */}
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#9CA3AF] uppercase">3. Final Rule Checks</span>
              <span className="text-[#34D399]">
                {latestM4Receipt?.checks.every((c) => c.pass) ? 'ALL PASS' : 'CHECK'}
              </span>
            </div>
            <div className="space-y-1 font-mono text-[11px]">
              {(latestM4Receipt?.checks ?? []).map((chk, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <span className={chk.pass ? 'text-[#34D399]' : 'text-[#FB7185]'}>
                    {chk.pass ? 'PASS' : 'FAIL'}
                  </span>
                  <span className="text-[#9CA3AF]">
                    <strong className="text-[#E5E7EB] font-normal">{chk.rule}:</strong> {chk.detail}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {state.roadmap.droppedNodes.length > 0 && (
          <div className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/5 p-3 text-xs space-y-1">
            <div className="font-mono text-[11px] uppercase text-[#F59E0B] font-semibold">
              Dropped Lowest-Priority Nodes ({state.roadmap.droppedNodes.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 font-mono text-[11px] text-[#E5E7EB]">
              {state.roadmap.droppedNodes.map((d) => (
                <div key={d.skillId}>
                  <span className="text-[#FB7185]">{d.skillId}</span> — {d.reason}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Scheduled Roadmap Nodes */}
      <section className="hud-panel rounded overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1F2937] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
            <GitBranch className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Validated Schedule ({state.roadmap.nodes.length} Active Nodes)</span>
          </div>
          <span className="font-mono text-[11px] text-[#9CA3AF]">
            Weeks 1–{state.profile.semesterEnd}
          </span>
        </div>

        {state.roadmap.nodes.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#9CA3AF]">
            No nodes fit within the current capacity ({capacityHours}h). Increase weekly hours or semester weeks, or click Rebuild &amp; Validate.
          </div>
        ) : (
          <div className="divide-y divide-[#1F2937]">
            {state.roadmap.nodes.map((node) => {
              const skill = getSkillById(node.skillId);
              const resource = getResourceById(node.resourceId);
              return (
                <div
                  key={node.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-[#07090D]/50 transition-colors"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[#22D3EE] font-semibold">
                        Wk {node.weekStart}
                        {node.weekEnd > node.weekStart ? `–${node.weekEnd}` : ''}
                      </span>
                      <span className="text-[#E5E7EB] font-medium">
                        {skill?.title ?? node.skillId}
                      </span>
                      <span className="font-mono text-[11px] text-[#9CA3AF]">
                        {node.skillId} · {node.hours}h
                      </span>
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] flex flex-wrap items-center gap-2">
                      <span>
                        Prereqs:{' '}
                        <span className="font-mono text-[#E5E7EB]">
                          {node.prereqIds.length > 0 ? node.prereqIds.join(', ') : 'none'}
                        </span>
                      </span>
                      <span>·</span>
                      <span>
                        Resource:{' '}
                        <span className="font-mono text-[#34D399]">{node.resourceId}</span> (
                        {resource?.title ?? 'ungrounded'})
                      </span>
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-[#9CA3AF] shrink-0">
                    ₹{resource?.costINR ?? 0} · {resource?.bandwidth ?? 'low'} bw
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
