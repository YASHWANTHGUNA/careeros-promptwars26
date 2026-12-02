import React, { useState } from 'react';
import { Briefcase, Bookmark, BookmarkCheck, Shield } from 'lucide-react';
import { CAMPUS_GATE_ASSUMPTIONS, OPPORTUNITIES, TRACKS } from '../../data/dataset';
import type { CareerAction } from '../../engine/careerReducer';
import type { CareerState, OpportunityCategory } from '../../types/career';

interface OpportunitiesBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

const CATEGORIES: Array<'all' | OpportunityCategory> = [
  'all',
  'internship pathway',
  'hackathon',
  'open-source program',
  'campus-drive pattern',
];

export const OpportunitiesBlock: React.FC<OpportunitiesBlockProps> = ({ state, dispatch }) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | OpportunityCategory>('all');
  const [trackOnly, setTrackOnly] = useState(true);

  const filtered = OPPORTUNITIES.filter((opp) => {
    if (categoryFilter !== 'all' && opp.category !== categoryFilter) return false;
    if (trackOnly && !opp.tracks.includes(state.meta.track)) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
            Block 5 · Grounded India Campus-to-Industry Opportunities
          </div>
          <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
            Real Programs, Hackathons &amp; Campus-Drive Patterns ({OPPORTUNITIES.length} Bundled)
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Seasonal windows only—no invented salaries, invented companies, or fabricated dates. Every entry carries verify:true.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#E5E7EB] cursor-pointer">
          <input
            type="checkbox"
            checked={trackOnly}
            onChange={(e) => setTrackOnly(e.target.checked)}
            className="accent-[#22D3EE]"
          />
          <span>Filter to {TRACKS[state.meta.track].shortLabel}</span>
        </label>
      </div>

      {/* Campus-Drive Policy Gate Disclaimer Banner */}
      <section className="hud-panel rounded p-3.5 border-[#F59E0B]/40 bg-[#F59E0B]/5 text-xs space-y-1">
        <div className="flex items-center gap-2 font-semibold text-[#F59E0B]">
          <Shield className="w-3.5 h-3.5" />
          <span>{CAMPUS_GATE_ASSUMPTIONS.label}</span>
        </div>
        <div className="font-mono text-[11px] text-[#E5E7EB]">
          Typical thresholds: Active Backlogs &le; {CAMPUS_GATE_ASSUMPTIONS.maxActiveBacklogs} · Min CGPA &ge; {CAMPUS_GATE_ASSUMPTIONS.minCgpa.toFixed(1)} · Grad Years: {CAMPUS_GATE_ASSUMPTIONS.eligibleGradYears.join(', ')}
        </div>
      </section>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 rounded border text-xs capitalize cursor-pointer transition-colors ${
              categoryFilter === cat
                ? 'border-[#22D3EE]/60 bg-[#22D3EE]/15 text-[#22D3EE] font-medium'
                : 'border-[#1F2937] bg-[#0D1117] text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Opportunities Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filtered.map((opp) => {
          const saved = state.opportunities.includes(opp.id);
          return (
            <div
              key={opp.id}
              className="hud-panel rounded p-4 flex flex-col justify-between gap-3 text-xs"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] text-[#22D3EE]">
                      {opp.id} · {opp.category}
                    </div>
                    <h2 className="text-sm font-semibold text-[#E5E7EB] mt-0.5">{opp.title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({
                        type: 'SAVE_OPPORTUNITY',
                        sourceBlock: 5,
                        payload: { opportunityId: opp.id },
                      })
                    }
                    aria-label={saved ? `Remove ${opp.title} from saved` : `Save ${opp.title}`}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] cursor-pointer shrink-0 transition-colors ${
                      saved
                        ? 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]'
                        : 'border-[#1F2937] bg-[#07090D] text-[#9CA3AF] hover:text-[#E5E7EB]'
                    }`}
                  >
                    {saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                    <span>{saved ? 'Saved' : 'Save'}</span>
                  </button>
                </div>

                <p className="text-[#9CA3AF] leading-relaxed">{opp.note}</p>

                <div className="rounded border border-[#1F2937] bg-[#07090D] p-2 font-mono text-[11px] space-y-0.5">
                  <div className="text-[#F59E0B]">{opp.seasonalWindow}</div>
                  <div className="text-[#9CA3AF]">Readiness: {opp.minSkillLevelNote}</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-[#9CA3AF] pt-1 border-t border-[#1F2937]">
                <span>Tracks: {opp.tracks.join(', ')}</span>
                <span className="text-[#F59E0B]">verify: true</span>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="hud-panel rounded p-6 text-center text-xs text-[#9CA3AF]">
          <Briefcase className="w-5 h-5 mx-auto mb-2 text-[#9CA3AF]" />
          No opportunities match the active category/track filter. Toggle &ldquo;All&rdquo; or uncheck the track filter.
        </div>
      )}
    </div>
  );
};
