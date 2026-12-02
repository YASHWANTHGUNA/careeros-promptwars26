import React, { useEffect } from 'react';
import { Cpu, X } from 'lucide-react';
import type { KernelSyncToast } from '../types/career';

interface KernelToastProps {
  toast: KernelSyncToast | null;
  onDismiss: () => void;
}

export const KernelToast: React.FC<KernelToastProps> = ({ toast, onDismiss }) => {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDismiss, 4500);
    return () => clearTimeout(t);
  }, [toast, onDismiss]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 max-w-md rounded border border-[#22D3EE]/50 bg-[#0D1117] px-3.5 py-2.5 shadow-[0_0_24px_-6px_rgba(34,211,238,0.4)] flex items-start gap-2.5 transition-all duration-150"
    >
      <Cpu className="w-4 h-4 text-[#22D3EE] mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#22D3EE]">
          OS Kernel Sync
        </div>
        <div className="text-xs text-[#E5E7EB] mt-0.5 font-mono break-words">
          {toast.message}
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss OS Kernel Sync notification"
        className="p-1 text-[#9CA3AF] hover:text-[#E5E7EB] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
