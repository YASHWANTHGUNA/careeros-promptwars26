import React from 'react';
import { BookOpen, Menu, Activity, ShieldAlert, PanelRight } from 'lucide-react';
import { PERSONA_SEEDS, TRACKS } from '../data/dataset';
import type { CareerState, PersonaId, TrackId } from '../types/career';

interface TopBarProps {
  state: CareerState;
  onSwitchPersona: (personaId: PersonaId) => void;
  onSwitchTrack: (trackId: TrackId) => void;
  onToggleResearch: () => void;
  onToggleForceFail: () => void;
  onToggleMobileRail: () => void;
  onToggleMobileDock: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  onSwitchPersona,
  onSwitchTrack,
  onToggleResearch,
  onToggleForceFail,
  onToggleMobileRail,
  onToggleMobileDock,
}) => {
  const isFallback = state.meta.mode === 'fallback' || state.meta.forceApiFail;

  return (
    <header className="border-b border-[#1F2937] bg-[#0D1117] px-3 lg:px-5 py-2 lg:py-0 lg:h-14 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-3 xl:gap-4 shrink-0 z-30">
      {/* Left: Brand + Mobile Menu */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleMobileRail}
          aria-label="Toggle modules navigation"
          className="lg:hidden p-1.5 rounded border border-[#1F2937] text-[#E5E7EB] hover:border-[#22D3EE]/50 transition-colors cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="flex items-baseline gap-2.5">
          <span className="text-base font-semibold tracking-tight text-[#E5E7EB] whitespace-nowrap">
            Career<span className="text-[#22D3EE]">OS</span>
          </span>
          <span className="hidden sm:inline text-xs font-mono text-[#9CA3AF] whitespace-nowrap">
            {state.profile.syntheticLabel}
          </span>
        </div>
      </div>

      {/* Right on mobile/tablet (order-2), Right on desktop (lg:order-3): LIVE / FALLBACK badge + Research & Receipts + Mobile Dock */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 lg:order-3">
        <button
          type="button"
          onClick={onToggleForceFail}
          title={
            state.meta.forceApiFail
              ? 'Simulated API failure is ON. Click to restore LIVE mode.'
              : 'Click to simulate API failure and test FALLBACK resilience.'
          }
          aria-label={isFallback ? 'Mode: FALLBACK. Click to toggle live mode' : 'Mode: LIVE. Click to simulate API failure'}
          className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded border text-xs font-mono font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            isFallback
              ? 'border-[#F59E0B]/60 bg-[#F59E0B]/10 text-[#F59E0B]'
              : 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399] hover:border-[#22D3EE]/50'
          }`}
        >
          {isFallback ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Activity className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{isFallback ? 'FALLBACK' : 'LIVE'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleResearch}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-xs font-medium text-[#E5E7EB] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span className="hidden sm:inline">Research &amp; Receipts</span>
          <span className="sm:hidden">Research</span>
        </button>

        <button
          type="button"
          onClick={onToggleMobileDock}
          aria-label="Toggle Receipts and Kernel Log dock"
          className="xl:hidden p-1.5 rounded border border-[#1F2937] text-[#E5E7EB] hover:border-[#22D3EE]/50 transition-colors cursor-pointer"
        >
          <PanelRight className="w-4 h-4" />
        </button>
      </div>

      {/* Center: Persona & Track Switchers */}
      <div className="w-full lg:w-auto lg:order-2 flex items-center gap-2 sm:gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 flex-1 lg:flex-initial min-w-0">
          <label htmlFor="persona-select" className="hidden xl:inline text-[11px] uppercase tracking-wider text-[#9CA3AF] whitespace-nowrap">
            Persona
          </label>
          <select
            id="persona-select"
            aria-label="Select candidate persona"
            value={state.meta.personaId}
            onChange={(e) => onSwitchPersona(e.target.value as PersonaId)}
            className="w-full lg:w-auto lg:max-w-[175px] xl:max-w-none bg-[#07090D] border border-[#1F2937] rounded px-2 py-1.5 text-xs text-[#E5E7EB] focus:outline-none focus:border-[#22D3EE] transition-colors cursor-pointer truncate"
          >
            {(Object.keys(PERSONA_SEEDS) as PersonaId[]).map((pid) => (
              <option key={pid} value={pid}>
                {PERSONA_SEEDS[pid].label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 flex-1 lg:flex-initial min-w-0">
          <label htmlFor="track-select" className="hidden xl:inline text-[11px] uppercase tracking-wider text-[#9CA3AF] whitespace-nowrap">
            Track
          </label>
          <select
            id="track-select"
            aria-label="Select target engineering track"
            value={state.meta.track}
            onChange={(e) => onSwitchTrack(e.target.value as TrackId)}
            className="w-full lg:w-auto lg:max-w-[170px] xl:max-w-none bg-[#07090D] border border-[#1F2937] rounded px-2 py-1.5 text-xs text-[#E5E7EB] focus:outline-none focus:border-[#22D3EE] transition-colors cursor-pointer truncate"
          >
            {(Object.keys(TRACKS) as TrackId[]).map((tid) => (
              <option key={tid} value={tid}>
                {TRACKS[tid].shortLabel}
              </option>
            ))}
          </select>
        </div>
      </div>
    </header>
  );
};
