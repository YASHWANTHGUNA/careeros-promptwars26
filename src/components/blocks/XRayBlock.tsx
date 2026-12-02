import React, { useState } from 'react';
import { ScanEye, RefreshCw, AlertTriangle, ShieldAlert, ArrowRight } from 'lucide-react';
import { getResourceById, TRACKS } from '../../data/dataset';
import { requestXRayAudit } from '../../services/geminiClient';
import type { CareerAction } from '../../engine/careerReducer';
import type { CareerState } from '../../types/career';

interface XRayBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

export const XRayBlock: React.FC<XRayBlockProps> = ({ state, dispatch }) => {
  const [loading, setLoading] = useState(false);

  const handleRefreshXRay = async () => {
    setLoading(true);
    const res = await requestXRayAudit(
      state.meta.personaId,
      state.profile,
      state.projects,
      state.skills,
      state.claims,
      state.meta.track,
      state.meta.forceApiFail,
      'xray-refresh',
    );

    if (res.source === 'fallback') {
      dispatch({ type: 'SET_MODE', payload: { mode: 'fallback' } });
    } else if (!state.meta.forceApiFail) {
      dispatch({ type: 'SET_MODE', payload: { mode: 'live' } });
    }

    dispatch({
      type: 'SET_XRAY_NARRATIVE',
      payload: {
        proofSummary: res.data.proofSummary,
        fluffSummary: res.data.flufSummary,
        gaps: res.data.gaps,
        narrative: res.data.narrative,
        llmScore: res.data.llmScore,
        source: res.source,
      },
    });

    dispatch({
      type: 'RECORD_RECEIPT',
      payload: {
        receipt: {
          id: `rcpt-xray-${Date.now()}`,
          ts: new Date().toISOString(),
          module: 'M3',
          block: 7,
          kind: res.source === 'fallback' ? 'fallback' : 'grounding',
          source: res.source,
          checks: [
            {
              rule: 'Deterministic Fit Anchor',
              pass: true,
              detail: `Displayed score stays deterministic (${state.resume.score.total}/100)`,
            },
            {
              rule: 'Gemini X-Ray Comparison',
              pass: true,
              detail: `LLM score ${res.data.llmScore}/100 (drift ${res.data.llmScore - state.resume.score.total})`,
            },
          ],
          before: `Det ${state.resume.score.total}`,
          after: `LLM ${res.data.llmScore} · ${res.data.gaps.length} grounded gaps`,
          delta:
            res.source === 'fallback' && res.errorReason
              ? res.errorReason
              : `Source: ${res.source}`,
          status: res.source === 'fallback' ? 'repaired' : 'pass',
          latencyMs: res.latencyMs,
          paperRefs: ['castleman2026', 'eze2025'],
        },
      },
    });

    setLoading(false);
  };

  const allGatesPass = state.xray.gates.every((g) => g.passed);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
            Block 7 · Flagship 10-Second Hiring Manager X-Ray
          </div>
          <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
            {state.profile.name} — {TRACKS[state.meta.track].shortLabel} Screen
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Numbers come strictly from the deterministic M2 scorer; Gemini generates the grounded narrative and gap fixes.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefreshXRay}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#22D3EE]/50 bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 text-xs font-medium text-[#22D3EE] cursor-pointer disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Auditing...' : 'Run Gemini 10s X-Ray'}</span>
        </button>
      </div>

      {/* Top Score Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="hud-panel hud-brackets rounded p-4">
          <div className="text-[11px] font-mono uppercase text-[#9CA3AF]">
            Deterministic Track Fit
          </div>
          <div className="text-2xl font-mono font-bold text-[#E5E7EB] mt-1">
            {state.xray.fitScore}
            <span className="text-sm text-[#9CA3AF] font-normal"> / 100</span>
          </div>
          <div className="text-[11px] text-[#34D399] font-mono mt-1">
            Authoritative merit score
          </div>
        </div>

        <div className="hud-panel rounded p-4">
          <div className="text-[11px] font-mono uppercase text-[#9CA3AF]">
            Campus Policy Gates
          </div>
          <div
            className={`text-2xl font-mono font-bold mt-1 ${
              allGatesPass ? 'text-[#34D399]' : 'text-[#FB7185]'
            }`}
          >
            {allGatesPass ? 'ELIGIBLE' : 'BLOCKED'}
          </div>
          <div className="text-[11px] text-[#9CA3AF] mt-1">
            Separate from merit score
          </div>
        </div>

        <div className="hud-panel rounded p-4">
          <div className="text-[11px] font-mono uppercase text-[#9CA3AF]">
            Gemini X-Ray Audit
          </div>
          {state.xray.llmScore !== null ? (
            <>
              <div className="text-2xl font-mono font-bold text-[#E5E7EB] mt-1">
                {state.xray.llmScore}
                <span className="text-sm text-[#9CA3AF] font-normal"> / 100</span>
              </div>
              <div className="text-[11px] font-mono text-[#F59E0B] mt-1">
                Drift vs Det: {state.xray.llmDrift !== null && state.xray.llmDrift > 0 ? '+' : ''}
                {state.xray.llmDrift ?? 0} ({state.xray.source})
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-mono font-semibold text-[#9CA3AF] mt-1">
                Not audited yet
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-1">
                Click Run Gemini 10s X-Ray
              </div>
            </>
          )}
        </div>
      </section>

      {/* Narrative */}
      <section className="hud-panel rounded p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
            <ScanEye className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>10-Second Recruiter Brief</span>
          </div>
          <span className="font-mono text-[11px] text-[#9CA3AF]">
            source: {state.xray.source}
          </span>
        </div>
        <p className="text-sm text-[#E5E7EB] leading-relaxed">{state.xray.narrative}</p>
      </section>

      {/* Two Columns: X_j+ Proof vs X_j- Fluff */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="hud-panel rounded p-4 space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#34D399]">
              X_j+ Evidence-Attached Proof
            </span>
            <span className="text-[11px] text-[#9CA3AF]">
              Verified Merit Signals
            </span>
          </div>
          <p className="text-xs text-[#E5E7EB] leading-relaxed">{state.xray.proofSummary}</p>
        </div>
        <div className="hud-panel rounded p-4 space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
              X_j- Fluff &amp; Non-Merit Attributes
            </span>
            <span className="text-[11px] text-[#9CA3AF]/80">
              Excluded Non-Merit Noise
            </span>
          </div>
          <p className="text-xs text-[#9CA3AF] leading-relaxed">{state.xray.fluffSummary}</p>
        </div>
      </section>

      {/* Unevidenced Claims Flagged + Policy Gates */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="hud-panel rounded p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FB7185]">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Unevidenced Claims Flagged ({state.xray.unevidencedClaims.length})</span>
          </div>
          {state.xray.unevidencedClaims.length === 0 ? (
            <p className="text-xs text-[#34D399]">All active claims and projects have attached evidence.</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-[#E5E7EB]">
              {state.xray.unevidencedClaims.map((flag, i) => (
                <li key={i} className="rounded border border-[#FB7185]/30 bg-[#FB7185]/5 px-2.5 py-1.5">
                  {flag}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="hud-panel rounded p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
              Campus-Drive Policy Gates
            </span>
            <span className="font-mono text-[10px] text-[#F59E0B]">
              typical, verify per company
            </span>
          </div>
          <div className="space-y-2 text-xs">
            {state.xray.gates.map((gate) => (
              <div
                key={gate.id}
                className="rounded border border-[#1F2937] bg-[#07090D] p-2.5 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-[#E5E7EB] font-medium">{gate.label}</div>
                  <div className="font-mono text-[11px] text-[#9CA3AF]">
                    Rule: {gate.rule} · Actual: {gate.actual}
                  </div>
                </div>
                <span
                  className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                    gate.passed
                      ? 'border-[#34D399]/40 text-[#34D399] bg-[#34D399]/10'
                      : 'border-[#FB7185]/40 text-[#FB7185] bg-[#FB7185]/10'
                  }`}
                >
                  {gate.passed ? 'PASS' : 'FAIL'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Top 3 Gaps with Cheapest Grounded Fix */}
      <section className="hud-panel rounded p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F59E0B]">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Top 3 Gaps &amp; Cheapest Grounded Fixes (M3 Dataset IDs)</span>
          </div>
          <button
            type="button"
            onClick={() => dispatch({ type: 'SET_ACTIVE_BLOCK', payload: { block: 3 } })}
            className="text-xs text-[#22D3EE] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Open Learn &amp; Upskill</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          {state.xray.gaps.slice(0, 3).map((g, i) => {
            const res = getResourceById(g.fixResourceId);
            return (
              <div
                key={i}
                className="rounded border border-[#1F2937] bg-[#07090D] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="text-[#E5E7EB] font-medium">{g.gap}</div>
                  <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                    Grounded fix:{' '}
                    {res ? (
                      <span className="text-[#34D399]">
                        {res.title} (₹{res.costINR}, {res.bandwidth} bw, {res.hours}h)
                      </span>
                    ) : (
                      <span className="text-[#FB7185]">ungrounded ({g.fixResourceId || 'none'})</span>
                    )}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[#22D3EE] shrink-0">
                  {res ? res.id : 'ungrounded'}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
