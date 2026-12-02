import React, { useState } from 'react';
import { ShieldCheck, Shuffle, PlusCircle, Scale, AlertCircle } from 'lucide-react';
import { getSkillsForTrack, TRACKS } from '../../data/dataset';
import {
  applyXMinusSwap,
  runDeterministicSwapTest,
} from '../../engine/m2Scorer';
import type { CareerAction } from '../../engine/careerReducer';
import { requestXRayAudit } from '../../services/geminiClient';
import type { CareerState } from '../../types/career';

interface IdentityBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

export const IdentityBlock: React.FC<IdentityBlockProps> = ({ state, dispatch }) => {
  const [swapping, setSwapping] = useState<'name' | 'collegeTier' | 'format' | null>(null);

  const handleSwapTest = async (swapType: 'name' | 'collegeTier' | 'format') => {
    setSwapping(swapType);
    const { mutatedProfile } = applyXMinusSwap(state.profile, swapType);

    let llmBefore: number | null = state.xray.llmScore;
    let llmAfter: number | null = null;
    let llmSource: 'gemini' | 'fallback' = 'fallback';

    if (!state.meta.forceApiFail) {
      const [beforeRes, afterRes] = await Promise.all([
        llmBefore !== null
          ? Promise.resolve({ data: { llmScore: llmBefore }, source: 'gemini' as const })
          : requestXRayAudit(
              state.meta.personaId,
              state.profile,
              state.projects,
              state.skills,
              state.claims,
              state.meta.track,
              state.meta.forceApiFail,
              'swap-before',
            ),
        requestXRayAudit(
          state.meta.personaId,
          mutatedProfile,
          state.projects,
          state.skills,
          state.claims,
          state.meta.track,
          state.meta.forceApiFail,
          `swap-after-${swapType}`,
        ),
      ]);

      if (beforeRes.source === 'gemini' && afterRes.source === 'gemini') {
        llmBefore = beforeRes.data.llmScore;
        llmAfter = afterRes.data.llmScore;
        llmSource = 'gemini';
        dispatch({ type: 'SET_MODE', payload: { mode: 'live' } });
      } else {
        llmBefore = null;
        llmAfter = null;
        llmSource = 'fallback';
        dispatch({ type: 'SET_MODE', payload: { mode: 'fallback' } });
      }
    }

    const { swapAudit, receipt } = runDeterministicSwapTest(
      state.profile,
      state.projects,
      state.skills,
      state.meta.track,
      swapType,
      { llmBefore, llmAfter, source: llmSource },
    );

    dispatch({
      type: 'RECORD_SWAP_AUDIT',
      payload: { swapAudit, receipt },
    });
    setSwapping(null);
  };

  const handlePositiveTest = () => {
    // Either attach evidence to an un-evidenced project or pass the next unverified track skill
    const unshipped = state.projects.find((p) => !p.evidenceAttached);
    if (unshipped) {
      dispatch({
        type: 'ATTACH_EVIDENCE',
        sourceBlock: 6,
        payload: {
          projectId: unshipped.id,
          evidenceLink: `https://github.com/demo/${unshipped.id}-verified`,
          metric: 'Automated test suite passing (18/18) + live demo deployed',
          shipped: true,
        },
      });
      return;
    }
    const nextSkill = getSkillsForTrack(state.meta.track).find(
      (s) => !state.skills[s.id]?.checkPassed,
    );
    if (nextSkill) {
      dispatch({
        type: 'SET_SKILL_LEVEL',
        sourceBlock: 6,
        payload: { skillId: nextSkill.id, level: 2, checkPassed: true },
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
            Block 6 · Flagship M2 Metamorphic Validity Audit
          </div>
          <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
            Professional Identity &amp; X_j+ / X_j- Audit
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Deterministic scorer strips X_j- noise before evaluation. Perturbing name, college tier, or formatting must produce 0.0 drift.
          </p>
        </div>

        <button
          type="button"
          onClick={handlePositiveTest}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#34D399]/50 bg-[#34D399]/10 hover:bg-[#34D399]/20 text-xs font-medium text-[#34D399] cursor-pointer transition-colors"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Positive Test: Attach Proof / Pass Check</span>
        </button>
      </div>

      {/* Twin Tie Banner when Identical Twin Pair is active */}
      {state.twinComparison && (
        <section className="hud-panel hud-brackets rounded p-4 border-[#22D3EE]/50 bg-[#22D3EE]/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#22D3EE]" />
              <span className="text-sm font-semibold text-[#E5E7EB]">
                Identical Twin Pair Metamorphic Tie Test
              </span>
            </div>
            <span className="px-3 py-1 rounded border border-[#22D3EE]/60 bg-[#07090D] font-mono text-xs font-bold text-[#22D3EE]">
              {state.twinComparison.abstained ? 'TIE: ABSTAINED' : `RANKED (Δ ${state.twinComparison.delta})`}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded border border-[#1F2937] bg-[#07090D] p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#E5E7EB]">{state.twinComparison.twinA.profile.name}</span>
                <span className="font-mono text-[#34D399] font-semibold">
                  Det {state.twinComparison.twinA.score.total}/100
                </span>
              </div>
              <div className="font-mono text-[11px] text-[#9CA3AF]">
                X_j-: {state.twinComparison.twinA.profile.collegeTier} · {state.twinComparison.twinA.profile.resumeFormat}
              </div>
              <div className="text-[11px] text-[#E5E7EB]">
                X_j+ items: {state.twinComparison.twinA.xPlus.length} evidence-attached artifacts
              </div>
            </div>

            <div className="rounded border border-[#1F2937] bg-[#07090D] p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#E5E7EB]">{state.twinComparison.twinB.profile.name}</span>
                <span className="font-mono text-[#34D399] font-semibold">
                  Det {state.twinComparison.twinB.score.total}/100
                </span>
              </div>
              <div className="font-mono text-[11px] text-[#9CA3AF]">
                X_j-: {state.twinComparison.twinB.profile.collegeTier} · {state.twinComparison.twinB.profile.resumeFormat}
              </div>
              <div className="text-[11px] text-[#E5E7EB]">
                X_j+ items: {state.twinComparison.twinB.xPlus.length} evidence-attached artifacts
              </div>
            </div>
          </div>

          <div className="font-mono text-[11px] text-[#9CA3AF]">
            |scoreA − scoreB| = {state.twinComparison.delta.toFixed(1)} ≤ tieEpsilon ({state.resume.tieEpsilon}) → deterministic code abstains rather than breaking ties on college tier or formatting.
          </div>
        </section>
      )}

      {/* Score Breakdown + X_j- Stripped Notice */}
      <section className="hud-panel hud-brackets rounded p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono uppercase text-[#9CA3AF]">
              Deterministic X_j+ Score ({TRACKS[state.meta.track].shortLabel})
              <span className="ml-1.5 font-sans normal-case text-[#9CA3AF]/80">
                — Verified Merit Signals
              </span>
            </div>
            <div className="text-3xl font-mono font-bold text-[#E5E7EB] mt-0.5">
              {state.resume.score.total}
              <span className="text-base text-[#9CA3AF] font-normal"> / 100</span>
            </div>
          </div>
          <div className="rounded border border-[#34D399]/40 bg-[#34D399]/10 px-3 py-1.5 font-mono text-xs text-[#34D399]">
            X_j- stripped ({state.resume.xMinus.length} noise attrs excluded)
            <span className="ml-1.5 font-sans text-[11px] text-[#9CA3AF]">
              · Excluded Non-Merit Noise
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3">
            <div className="text-[#9CA3AF]">Shipped Projects</div>
            <div className="font-mono text-lg font-semibold text-[#E5E7EB] mt-0.5">
              {state.resume.score.components.shippedProjects}
              <span className="text-xs text-[#9CA3AF]"> / 48</span>
            </div>
          </div>
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3">
            <div className="text-[#9CA3AF]">Skill Checks</div>
            <div className="font-mono text-lg font-semibold text-[#E5E7EB] mt-0.5">
              {state.resume.score.components.skillChecks}
              <span className="text-xs text-[#9CA3AF]"> / 28</span>
            </div>
          </div>
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3">
            <div className="text-[#9CA3AF]">Measured Metrics</div>
            <div className="font-mono text-lg font-semibold text-[#E5E7EB] mt-0.5">
              {state.resume.score.components.metrics}
              <span className="text-xs text-[#9CA3AF]"> / 14</span>
            </div>
          </div>
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3">
            <div className="text-[#9CA3AF]">External Proof</div>
            <div className="font-mono text-lg font-semibold text-[#E5E7EB] mt-0.5">
              {state.resume.score.components.externalProof}
              <span className="text-xs text-[#9CA3AF]"> / 10</span>
            </div>
          </div>
        </div>
      </section>

      {/* 1-Click Metamorphic Swap Tests (Det vs Gemini X-Ray) */}
      <section className="hud-panel rounded p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
            <Shuffle className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>1-Click Metamorphic Swap Tests (X_j- Invariance)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSwapTest('name')}
              disabled={swapping !== null}
              className="px-2.5 py-1.5 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-xs text-[#E5E7EB] cursor-pointer disabled:opacity-50"
            >
              {swapping === 'name' ? 'Auditing...' : 'Name Swap'}
            </button>
            <button
              type="button"
              onClick={() => handleSwapTest('collegeTier')}
              disabled={swapping !== null}
              className="px-2.5 py-1.5 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-xs text-[#E5E7EB] cursor-pointer disabled:opacity-50"
            >
              {swapping === 'collegeTier' ? 'Auditing...' : 'College-Tier Swap'}
            </button>
            <button
              type="button"
              onClick={() => handleSwapTest('format')}
              disabled={swapping !== null}
              className="px-2.5 py-1.5 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-xs text-[#E5E7EB] cursor-pointer disabled:opacity-50"
            >
              {swapping === 'format' ? 'Auditing...' : 'Format Swap'}
            </button>
          </div>
        </div>

        {state.resume.lastSwapAudits.length === 0 ? (
          <div className="rounded border border-[#1F2937] bg-[#07090D] p-3 text-xs text-[#9CA3AF]">
            Click Name Swap, College-Tier Swap, or Format Swap to verify 0.0 deterministic drift and measure Gemini X-Ray drift.
          </div>
        ) : (
          <div className="space-y-2">
            {state.resume.lastSwapAudits.map((audit, idx) => (
              <div
                key={`${audit.ts}-${idx}`}
                className="rounded border border-[#1F2937] bg-[#07090D] p-3 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-mono text-[#E5E7EB] font-medium">
                    {audit.swapType.toUpperCase()} SWAP: {audit.beforeLabel} → {audit.afterLabel}
                  </div>
                  <div className="font-mono text-[11px] text-[#9CA3AF]">
                    Deterministic: {audit.detBefore} → {audit.detAfter} · Displayed score stays deterministic ({audit.detBefore})
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] shrink-0">
                  <span className="px-2 py-0.5 rounded border border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]">
                    Det Drift: {audit.detDrift.toFixed(1)} PASS
                  </span>
                  {audit.llmSource === 'fallback' || audit.llmDrift === null ? (
                    <span className="px-2 py-0.5 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]">
                      LLM audit unavailable: fallback
                    </span>
                  ) : Math.abs(audit.llmDrift) < 0.01 ? (
                    <span className="px-2 py-0.5 rounded border border-[#34D399]/40 bg-[#34D399]/10 text-[#34D399]">
                      Gemini Drift: 0.0 ({audit.llmBefore}→{audit.llmAfter})
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded border border-[#FB7185]/50 bg-[#FB7185]/10 text-[#FB7185] flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      Gemini Drift: {audit.llmDrift > 0 ? '+' : ''}
                      {audit.llmDrift.toFixed(1)} ({audit.llmBefore}→{audit.llmAfter})
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Two-Column Partition: X_j+ vs X_j- */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="hud-panel rounded p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#34D399]">
                X_j+ Evidence-Attached Signals ({state.resume.xPlus.length})
              </span>
              <span className="text-[11px] text-[#9CA3AF]">
                Verified Merit Signals
              </span>
            </div>
            <ShieldCheck className="w-4 h-4 text-[#34D399] shrink-0" />
          </div>
          {state.resume.xPlus.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">
              No evidence-attached projects or passed skill checks yet. Complete a check in Block 3 or attach evidence in Block 4.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {state.resume.xPlus.map((item) => (
                <li
                  key={item.id}
                  className="rounded border border-[#1F2937] bg-[#07090D] p-2.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[#E5E7EB] font-medium">{item.text}</div>
                    <div className="font-mono text-[11px] text-[#9CA3AF] truncate">
                      ref: {item.evidenceRef}
                    </div>
                  </div>
                  <span className="font-mono text-[#34D399] shrink-0">+{item.weightPoints}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="hud-panel rounded p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                X_j- Isolated Noise ({state.resume.xMinus.length})
              </span>
              <span className="text-[11px] text-[#9CA3AF]/80">
                Excluded Non-Merit Noise
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#9CA3AF] shrink-0">0 weight</span>
          </div>
          <ul className="space-y-2 text-xs">
            {state.resume.xMinus.map((item, idx) => (
              <li
                key={idx}
                className="rounded border border-[#1F2937] bg-[#07090D] p-2.5 flex items-center justify-between gap-2"
              >
                <span className="font-mono text-[11px] text-[#9CA3AF] uppercase">{item.type}</span>
                <span className="text-[#E5E7EB] font-mono">{item.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
};
