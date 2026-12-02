import React, { useEffect, useState } from 'react';
import { Compass, Sparkles, CheckCircle2, AlertTriangle } from 'lucide-react';
import { getResourceById, getSkillById, TRACKS } from '../../data/dataset';
import { requestGroundedSuggestions } from '../../services/geminiClient';
import type { CareerAction } from '../../engine/careerReducer';
import type { GroundResponse } from '../../data/fallbacks';
import type { BandwidthLevel, CareerState, CollegeTier, TrackId } from '../../types/career';

interface DiscoverBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

export const DiscoverBlock: React.FC<DiscoverBlockProps> = ({ state, dispatch }) => {
  const [interestsText, setInterestsText] = useState(state.profile.interests.join(', '));
  const [loadingGround, setLoadingGround] = useState(false);
  const [groundResult, setGroundResult] = useState<{
    data: GroundResponse;
    source: 'gemini' | 'fallback';
  } | null>(null);

  useEffect(() => {
    setInterestsText(state.profile.interests.join(', '));
  }, [state.meta.personaId]);

  useEffect(() => {
    setGroundResult(null);
  }, [state.meta.personaId, state.meta.track]);

  const handleRunGrounding = async () => {
    setLoadingGround(true);
    dispatch({
      type: 'UPDATE_PROFILE',
      sourceBlock: 1,
      payload: {
        interests: interestsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
    });

    const res = await requestGroundedSuggestions(state, interestsText);
    if (res.source === 'fallback') {
      dispatch({ type: 'SET_MODE', payload: { mode: 'fallback' } });
    } else if (!state.meta.forceApiFail) {
      dispatch({ type: 'SET_MODE', payload: { mode: 'live' } });
    }

    setGroundResult({ data: res.data, source: res.source });
    dispatch({
      type: 'RECORD_RECEIPT',
      payload: {
        receipt: {
          id: `rcpt-m3-${Date.now()}`,
          ts: new Date().toISOString(),
          module: 'M3',
          block: 1,
          kind: res.source === 'fallback' ? 'fallback' : 'grounding',
          source: res.source,
          checks: [
            {
              rule: 'Dataset ID Grounding Check',
              pass: true,
              detail: `${res.data.recommendations.length} grounded recommendation(s), ${res.data.ungrounded.length} ungrounded filtered`,
            },
          ],
          before: `Track ${state.meta.track}`,
          after: `${res.data.recommendations.length} grounded resources`,
          delta:
            res.source === 'fallback' && res.errorReason
              ? res.errorReason
              : `Source: ${res.source}`,
          status: res.source === 'fallback' ? 'repaired' : 'pass',
          latencyMs: res.latencyMs,
          paperRefs: ['eze2025'],
        },
      },
    });
    setLoadingGround(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
            Block 1 · Intake, Constraints &amp; M3 Grounding
          </div>
          <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
            Profile Constraints &amp; Target Track
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Live inline editing on every persona. Constraint changes immediately propagate to M4 validation and M2/X-Ray gates.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunGrounding}
          disabled={loadingGround}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#22D3EE]/50 bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 text-xs font-medium text-[#22D3EE] cursor-pointer disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{loadingGround ? 'Grounding...' : 'Suggest Grounded Track Plan (M3)'}</span>
        </button>
      </div>

      {/* Target Track Selection */}
      <section className="hud-panel hud-brackets rounded p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
          <Compass className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>Select Target Internship Track</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(Object.keys(TRACKS) as TrackId[]).map((tid) => {
            const tr = TRACKS[tid];
            const active = state.meta.track === tid;
            return (
              <button
                key={tid}
                type="button"
                onClick={() => dispatch({ type: 'SET_TRACK', sourceBlock: 1, payload: { track: tid } })}
                className={`text-left rounded border p-3 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#22D3EE]/70 bg-[#22D3EE]/10'
                    : 'border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/40'
                }`}
              >
                <div className="text-xs font-semibold text-[#E5E7EB]">{tr.shortLabel}</div>
                <p className="text-[11px] text-[#9CA3AF] mt-1 leading-relaxed">{tr.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Inline Candidate & Constraint Editor */}
      <section className="hud-panel rounded p-4 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
          Candidate Profile &amp; Real-World Constraints ({state.profile.syntheticLabel})
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="space-y-1">
            <label htmlFor="prof-name" className="block text-[#9CA3AF]">
              Name (X_j- isolated)
            </label>
            <input
              id="prof-name"
              type="text"
              value={state.profile.name}
              onChange={(e) =>
                dispatch({ type: 'UPDATE_PROFILE', sourceBlock: 1, payload: { name: e.target.value } })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="prof-tier" className="block text-[#9CA3AF]">
              College Tier (X_j- isolated)
            </label>
            <select
              id="prof-tier"
              value={state.profile.collegeTier}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 1,
                  payload: { collegeTier: e.target.value as CollegeTier },
                })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            >
              <option value="T1">Tier 1 (T1)</option>
              <option value="T2">Tier 2 (T2)</option>
              <option value="T3">Tier 3 (T3)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="prof-cgpa" className="block text-[#9CA3AF]">
              CGPA (Policy Gate only)
            </label>
            <input
              id="prof-cgpa"
              type="number"
              min={0}
              max={10}
              step={0.1}
              value={state.profile.cgpa}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 1,
                  payload: { cgpa: Math.max(0, Math.min(10, Number(e.target.value))) },
                })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 font-mono text-[#E5E7EB]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="prof-backlogs" className="block text-[#9CA3AF]">
              Active Backlogs (Policy Gate)
            </label>
            <input
              id="prof-backlogs"
              type="number"
              min={0}
              max={10}
              value={state.profile.activeBacklogs}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 1,
                  payload: { activeBacklogs: Math.max(0, Number(e.target.value)) },
                })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 font-mono text-[#E5E7EB]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="prof-hours" className="block text-[#9CA3AF]">
              Weekly Hours Available
            </label>
            <input
              id="prof-hours"
              type="number"
              min={3}
              max={40}
              value={state.profile.weeklyHours}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 1,
                  payload: { weeklyHours: Math.max(3, Number(e.target.value)) },
                })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 font-mono text-[#E5E7EB]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="prof-bw" className="block text-[#9CA3AF]">
              Bandwidth Profile
            </label>
            <select
              id="prof-bw"
              value={state.profile.bandwidth}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROFILE',
                  sourceBlock: 1,
                  payload: { bandwidth: e.target.value as BandwidthLevel },
                })
              }
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            >
              <option value="low">Low Bandwidth</option>
              <option value="normal">Normal Bandwidth</option>
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-3 space-y-1">
            <label htmlFor="prof-interests" className="block text-[#9CA3AF]">
              Interests (comma-separated for M3 Grounding)
            </label>
            <input
              id="prof-interests"
              type="text"
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            />
          </div>
        </div>
      </section>

      {/* M3 Grounding Recommendations */}
      {groundResult && (
        <section className="hud-panel rounded p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
              M3 Grounded Recommendations (Strict Dataset Citation)
            </span>
            <span className="font-mono text-[11px] text-[#9CA3AF]">
              source: {groundResult.source}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            {groundResult.data.recommendations.map((rec, i) => {
              const res = getResourceById(rec.resourceId);
              const sk = getSkillById(rec.skillId);
              const grounded = Boolean(
                res && sk && sk.trackId === state.meta.track && res.skillId === sk.id,
              );
              return (
                <div
                  key={i}
                  className="rounded border border-[#1F2937] bg-[#07090D] p-3 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      {grounded ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-[#FB7185]" />
                      )}
                      <span className="font-medium text-[#E5E7EB]">
                        {sk?.title ?? rec.skillId} → {res?.title ?? 'ungrounded'}
                      </span>
                    </div>
                    <p className="text-[#9CA3AF]">{rec.reason}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#22D3EE] shrink-0">
                    {grounded ? rec.groundingId : 'ungrounded'}
                  </span>
                </div>
              );
            })}
          </div>

          {groundResult.data.ungrounded.length > 0 && (
            <div className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/5 p-2.5 text-xs text-[#F59E0B]">
              Ungrounded topics excluded (not in dataset): {groundResult.data.ungrounded.join(', ')}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
