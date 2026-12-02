import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileCheck2, Cpu } from 'lucide-react';
import type { CareerState, PaperRefId, Receipt } from '../types/career';

interface RightDockProps {
  state: CareerState;
  onOpenPaper: (paperId: PaperRefId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const RightDock: React.FC<RightDockProps> = ({
  state,
  onOpenPaper,
  mobileOpen,
  onCloseMobile,
}) => {
  const [tab, setTab] = useState<'receipts' | 'kernel'>('receipts');
  const [expandedId, setExpandedId] = useState<string | null>(state.receipts[0]?.id ?? null);

  const statusColor = (status: Receipt['status']) => {
    switch (status) {
      case 'pass':
        return 'text-[#34D399] border-[#34D399]/40 bg-[#34D399]/10';
      case 'repaired':
        return 'text-[#F59E0B] border-[#F59E0B]/40 bg-[#F59E0B]/10';
      case 'abstained':
        return 'text-[#22D3EE] border-[#22D3EE]/40 bg-[#22D3EE]/10';
      case 'fail':
        return 'text-[#FB7185] border-[#FB7185]/40 bg-[#FB7185]/10';
    }
  };

  const dockContent = (
    <div className="flex flex-col h-full bg-[#0D1117]">
      <div className="p-2.5 border-b border-[#1F2937] flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setTab('receipts')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer ${
            tab === 'receipts'
              ? 'border-[#22D3EE]/50 bg-[#07090D] text-[#22D3EE]'
              : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
          }`}
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          <span>Receipts</span>
          <span className="font-mono text-[11px]">{state.receipts.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('kernel')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer ${
            tab === 'kernel'
              ? 'border-[#22D3EE]/50 bg-[#07090D] text-[#22D3EE]'
              : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>Kernel Log</span>
          <span className="font-mono text-[11px]">{state.kernelLog.length}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto hud-scroll p-3 space-y-2.5">
        {tab === 'receipts' ? (
          state.receipts.map((rcpt) => {
            const expanded = expandedId === rcpt.id;
            return (
              <div
                key={rcpt.id}
                className="rounded border border-[#1F2937] bg-[#07090D] p-2.5 text-xs transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : rcpt.id)}
                  className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span className="text-[#22D3EE] font-semibold">{rcpt.module}</span>
                      <span className="text-[#9CA3AF]">· B{rcpt.block}</span>
                      <span className="text-[#9CA3AF]">· {rcpt.source}</span>
                    </div>
                    <div className="mt-0.5 text-[#E5E7EB] font-medium truncate">
                      {rcpt.kind} — {rcpt.delta}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] uppercase ${statusColor(rcpt.status)}`}>
                      {rcpt.status}
                    </span>
                    {expanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF]" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#1F2937] space-y-2">
                    <div className="font-mono text-[11px] text-[#9CA3AF] space-y-0.5">
                      <div>
                        <span className="text-[#E5E7EB]">Before:</span> {rcpt.before}
                      </div>
                      <div>
                        <span className="text-[#E5E7EB]">After:</span> {rcpt.after}
                      </div>
                      <div>
                        <span className="text-[#E5E7EB]">Latency:</span> {rcpt.latencyMs}ms
                      </div>
                    </div>

                    <div className="space-y-1">
                      {rcpt.checks.map((chk, idx) => (
                        <div key={idx} className="flex items-start gap-1.5 text-[11px]">
                          <span
                            className={`font-mono uppercase shrink-0 ${
                              chk.pass ? 'text-[#34D399]' : 'text-[#FB7185]'
                            }`}
                          >
                            {chk.pass ? 'PASS' : 'FAIL'}
                          </span>
                          <span className="text-[#9CA3AF]">
                            <strong className="text-[#E5E7EB] font-medium">{chk.rule}:</strong> {chk.detail}
                          </span>
                        </div>
                      ))}
                    </div>

                    {rcpt.paperRefs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                          Refs:
                        </span>
                        {rcpt.paperRefs.map((refId) => (
                          <button
                            key={refId}
                            type="button"
                            onClick={() => onOpenPaper(refId)}
                            className="font-mono text-[11px] text-[#22D3EE] hover:underline cursor-pointer"
                          >
                            [{refId}]
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          state.kernelLog.map((entry) => (
            <div
              key={entry.id}
              className="rounded border border-[#1F2937] bg-[#07090D] p-2.5 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                <span className="text-[#22D3EE]">
                  B{entry.sourceBlock} → [{entry.affectedBlocks.join(', ')}]
                </span>
                <span
                  className={
                    entry.status === 'rejected'
                      ? 'text-[#FB7185]'
                      : entry.status === 'repaired'
                        ? 'text-[#F59E0B]'
                        : 'text-[#34D399]'
                  }
                >
                  {entry.status.toUpperCase()}
                </span>
              </div>
              <div className="font-mono text-[11px] text-[#E5E7EB]">{entry.actionType}</div>
              <div className="text-[11px] text-[#9CA3AF]">{entry.summary}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden xl:block w-80 shrink-0 border-l border-[#1F2937] overflow-hidden">
        {dockContent}
      </aside>
      {mobileOpen && (
        <div className="xl:hidden fixed inset-0 z-40 flex justify-end">
          <button
            type="button"
            aria-label="Close receipts drawer"
            onClick={onCloseMobile}
            className="flex-1 bg-black/60"
          />
          <div className="w-80 max-w-[90vw] border-l border-[#1F2937] h-full overflow-hidden">
            {dockContent}
          </div>
        </div>
      )}
    </>
  );
};
