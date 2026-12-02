import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  GitBranch,
  GraduationCap,
  FolderGit2,
  Briefcase,
  ShieldCheck,
  ScanEye,
  Bot,
} from 'lucide-react';
import type { BlockId, CareerState } from '../types/career';

interface LeftRailProps {
  state: CareerState;
  onSelectBlock: (block: BlockId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface BlockNavMeta {
  id: BlockId;
  label: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  flagship?: boolean;
}

const BLOCKS: BlockNavMeta[] = [
  { id: 1, label: 'Discover', sub: 'Intake & M3 Grounding', icon: Compass },
  { id: 2, label: 'Roadmap', sub: 'M4 Plan Validator', icon: GitBranch, flagship: true },
  { id: 3, label: 'Learn & Upskill', sub: 'Resources & Checks', icon: GraduationCap },
  { id: 4, label: 'Build & Showcase', sub: 'Projects & Evidence', icon: FolderGit2 },
  { id: 5, label: 'Opportunities', sub: 'India Programs & Gates', icon: Briefcase },
  { id: 6, label: 'Professional Identity', sub: 'M2 Metamorphic Audit', icon: ShieldCheck, flagship: true },
  { id: 7, label: 'Internships & Jobs', sub: '10-Second X-Ray', icon: ScanEye, flagship: true },
  { id: 8, label: 'AI Career Agent', sub: 'M1 Claim Ledger & Kernel', icon: Bot, flagship: true },
];

export const LeftRail: React.FC<LeftRailProps> = ({
  state,
  onSelectBlock,
  mobileOpen,
  onCloseMobile,
}) => {
  const passedChecks = Object.values(state.skills).filter((s) => s.checkPassed).length;
  const evidencedProjects = state.projects.filter((p) => p.evidenceAttached).length;
  const affectedSet = new Set(state.meta.lastKernelSync?.affectedBlocks ?? []);

  const blockStats = useMemo<Record<BlockId, string>>(
    () => ({
      1: `${state.profile.weeklyHours}h/wk · Wk ${state.profile.semesterEnd}`,
      2: `${state.roadmap.nodes.length} nodes · ${state.roadmap.status.toUpperCase()}`,
      3: `${passedChecks} checks passed`,
      4: `${evidencedProjects}/${state.projects.length} evidenced`,
      5: `${state.opportunities.length} saved`,
      6: state.twinComparison?.abstained
        ? `TIE (${state.resume.score.total})`
        : `Det ${state.resume.score.total}/100`,
      7: `Fit ${state.xray.fitScore} · ${state.xray.unevidencedClaims.length} flags`,
      8: `${state.claims.length} claims`,
    }),
    [
      state.profile.weeklyHours,
      state.profile.semesterEnd,
      state.roadmap.nodes.length,
      state.roadmap.status,
      passedChecks,
      evidencedProjects,
      state.projects.length,
      state.opportunities.length,
      state.twinComparison?.abstained,
      state.resume.score.total,
      state.xray.fitScore,
      state.xray.unevidencedClaims.length,
      state.claims.length,
    ],
  );

  const [pulsingBlocks, setPulsingBlocks] = useState<Partial<Record<BlockId, boolean>>>({});
  const prevStatsRef = useRef<Record<BlockId, string> | null>(null);
  const prevPersonaRef = useRef<string>(state.meta.personaId);
  const timersRef = useRef<Partial<Record<BlockId, ReturnType<typeof setTimeout>>>>({});

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((t) => {
        if (t) clearTimeout(t);
      });
    };
  }, []);

  useEffect(() => {
    if (prevStatsRef.current === null || prevPersonaRef.current !== state.meta.personaId) {
      prevStatsRef.current = blockStats;
      prevPersonaRef.current = state.meta.personaId;
      Object.values(timersRef.current).forEach((t) => {
        if (t) clearTimeout(t);
      });
      timersRef.current = {};
      setPulsingBlocks({});
      return;
    }

    const changedIds = (Object.keys(blockStats) as unknown as BlockId[])
      .map((k) => Number(k) as BlockId)
      .filter((id) => prevStatsRef.current![id] !== blockStats[id]);

    prevStatsRef.current = blockStats;

    if (changedIds.length === 0) return;

    setPulsingBlocks((prev) => {
      const next = { ...prev };
      for (const id of changedIds) next[id] = true;
      return next;
    });

    for (const id of changedIds) {
      const existing = timersRef.current[id];
      if (existing) clearTimeout(existing);
      timersRef.current[id] = setTimeout(() => {
        setPulsingBlocks((prev) => {
          if (!prev[id]) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        delete timersRef.current[id];
      }, 1500);
    }
  }, [blockStats, state.meta.personaId]);

  const navContent = (
    <nav aria-label="CareerOS 8 Modules" className="flex flex-col gap-1.5 p-2.5">
      <div className="px-2 pb-1.5 flex items-center justify-between text-[11px] uppercase tracking-wider text-[#9CA3AF]">
        <span>OS Modules</span>
        <span className="font-mono text-[#22D3EE]">8 Live</span>
      </div>
      {BLOCKS.map((b) => {
        const Icon = b.icon;
        const active = state.meta.activeBlock === b.id;
        const rippled = affectedSet.has(b.id);
        const pulsing = Boolean(pulsingBlocks[b.id]);
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => {
              onSelectBlock(b.id);
              onCloseMobile();
            }}
            aria-current={active ? 'page' : undefined}
            data-sync-pulsing={pulsing ? 'true' : undefined}
            className={`w-full text-left px-2.5 py-2 rounded border transition-all duration-150 cursor-pointer flex items-start gap-2 ${
              pulsing
                ? 'rail-sync-pulse border-[#22D3EE]/80 text-[#E5E7EB]'
                : active
                  ? 'bg-[#07090D] border-[#22D3EE]/60 shadow-[0_0_16px_-6px_rgba(34,211,238,0.4)] text-[#E5E7EB]'
                  : rippled
                    ? 'bg-[#22D3EE]/5 border-[#22D3EE]/40 text-[#E5E7EB]'
                    : 'bg-transparent border-transparent hover:border-[#1F2937] hover:bg-[#07090D]/60 text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            <div
              className={`mt-0.5 w-6 h-6 rounded flex items-center justify-center shrink-0 font-mono text-xs border ${
                active || pulsing
                  ? 'border-[#22D3EE]/60 bg-[#22D3EE]/10 text-[#22D3EE]'
                  : 'border-[#1F2937] bg-[#07090D] text-[#9CA3AF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold truncate text-[#E5E7EB]">
                  {b.id}. {b.label}
                </span>
                {b.flagship && (
                  <span className="text-[10px] font-mono uppercase text-[#22D3EE] shrink-0">
                    Core
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#9CA3AF] truncate">{b.sub}</div>
              <div
                className={`mt-1 text-[11px] font-mono truncate transition-colors duration-150 ${
                  pulsing ? 'text-[#22D3EE] font-semibold' : 'text-[#9CA3AF]'
                }`}
              >
                {blockStats[b.id]}
              </div>
            </div>
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      <aside className="hidden lg:block w-[220px] shrink-0 border-r border-[#1F2937] bg-[#0D1117] overflow-y-auto hud-scroll">
        {navContent}
      </aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="w-72 max-w-[85vw] bg-[#0D1117] border-r border-[#1F2937] overflow-y-auto hud-scroll">
            {navContent}
          </div>
          <button
            type="button"
            aria-label="Close modules drawer"
            onClick={onCloseMobile}
            className="flex-1 bg-black/60"
          />
        </div>
      )}
    </>
  );
};
