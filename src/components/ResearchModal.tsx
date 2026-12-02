import React from 'react';
import { X, AlertTriangle, BookOpen } from 'lucide-react';
import { RESEARCH_PAPERS, SYSTEM_LIMITATIONS } from '../data/dataset';
import type { PaperRefId } from '../types/career';

interface ResearchModalProps {
  open: boolean;
  focusedPaperRef: PaperRefId | null;
  onClose: () => void;
}

export const ResearchModal: React.FC<ResearchModalProps> = ({
  open,
  focusedPaperRef,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="research-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-3xl max-h-[88vh] bg-[#0D1117] border border-[#1F2937] rounded hud-brackets flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1F2937] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#22D3EE]" />
            <h2 id="research-modal-title" className="text-sm font-semibold text-[#E5E7EB]">
              Research Basis, Receipts &amp; Honest Limitations
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Research and Receipts modal"
            className="p-1.5 rounded border border-[#1F2937] text-[#9CA3AF] hover:text-[#E5E7EB] hover:border-[#22D3EE]/50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto hud-scroll p-5 space-y-5 text-xs">
          <section className="space-y-3">
            <div className="text-[11px] uppercase tracking-wider text-[#9CA3AF] font-semibold">
              Cited Research (Accurate Claims Only)
            </div>
            {RESEARCH_PAPERS.map((paper) => {
              const highlighted = focusedPaperRef === paper.id;
              return (
                <div
                  key={paper.id}
                  className={`rounded border p-3.5 space-y-1.5 ${
                    highlighted
                      ? 'border-[#22D3EE]/70 bg-[#22D3EE]/5'
                      : 'border-[#1F2937] bg-[#07090D]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[#22D3EE]">
                      [{paper.id}] · {paper.arxivId}
                    </span>
                    <span className="font-mono text-[11px] text-[#9CA3AF]">{paper.module}</span>
                  </div>
                  <div className="text-sm font-semibold text-[#E5E7EB]">{paper.citation}</div>
                  <p className="text-[#E5E7EB]/90 leading-relaxed">
                    <span className="text-[#9CA3AF] font-medium">Empirical finding: </span>
                    {paper.accurateClaim}
                  </p>
                  <p className="text-[#9CA3AF] leading-relaxed">
                    <span className="text-[#E5E7EB] font-medium">Role in CareerOS: </span>
                    {paper.usageNote}
                  </p>
                  {paper.caveat && (
                    <p className="text-[#F59E0B] font-mono text-[11px] pt-0.5">
                      Caveat: {paper.caveat}
                    </p>
                  )}
                </div>
              );
            })}
          </section>

          <section className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/5 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F59E0B]">
              <AlertTriangle className="w-4 h-4" />
              <span>System Limitations &amp; Epistemic Boundaries</span>
            </div>
            <ul className="list-disc pl-5 space-y-1.5 text-[#E5E7EB]/90 leading-relaxed">
              {SYSTEM_LIMITATIONS.map((lim, i) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
