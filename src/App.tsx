import React, { useReducer, useState } from 'react';
import { X, Zap } from 'lucide-react';
import { careerReducer, createInitialCareerState } from './engine/careerReducer';
import { TopBar } from './components/TopBar';
import { LeftRail } from './components/LeftRail';
import { RightDock } from './components/RightDock';
import { KernelToast } from './components/KernelToast';
import { ResearchModal } from './components/ResearchModal';
import { DiscoverBlock } from './components/blocks/DiscoverBlock';
import { RoadmapBlock } from './components/blocks/RoadmapBlock';
import { LearnBlock } from './components/blocks/LearnBlock';
import { ShowcaseBlock } from './components/blocks/ShowcaseBlock';
import { OpportunitiesBlock } from './components/blocks/OpportunitiesBlock';
import { IdentityBlock } from './components/blocks/IdentityBlock';
import { XRayBlock } from './components/blocks/XRayBlock';
import { AgentBlock } from './components/blocks/AgentBlock';

export default function App() {
  const [state, dispatch] = useReducer(careerReducer, 'arjun', createInitialCareerState);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [mobileDockOpen, setMobileDockOpen] = useState(false);
  const [judgeBarOpen, setJudgeBarOpen] = useState(true);

  const renderActiveBlock = () => {
    switch (state.meta.activeBlock) {
      case 1:
        return <DiscoverBlock state={state} dispatch={dispatch} />;
      case 2:
        return <RoadmapBlock state={state} dispatch={dispatch} />;
      case 3:
        return <LearnBlock state={state} dispatch={dispatch} />;
      case 4:
        return <ShowcaseBlock state={state} dispatch={dispatch} />;
      case 5:
        return <OpportunitiesBlock state={state} dispatch={dispatch} />;
      case 6:
        return <IdentityBlock state={state} dispatch={dispatch} />;
      case 7:
        return <XRayBlock state={state} dispatch={dispatch} />;
      case 8:
        return <AgentBlock state={state} dispatch={dispatch} />;
    }
  };

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#07090D] text-[#E5E7EB] overflow-hidden">
      <TopBar
        state={state}
        onSwitchPersona={(personaId) => dispatch({ type: 'SWITCH_PERSONA', payload: { personaId } })}
        onSwitchTrack={(track) => dispatch({ type: 'SET_TRACK', sourceBlock: 1, payload: { track } })}
        onToggleResearch={() => dispatch({ type: 'TOGGLE_RESEARCH_MODAL' })}
        onToggleForceFail={() =>
          dispatch({
            type: 'SET_FORCE_API_FAIL',
            payload: { forceApiFail: !state.meta.forceApiFail },
          })
        }
        onToggleMobileRail={() => setMobileRailOpen((v) => !v)}
        onToggleMobileDock={() => setMobileDockOpen((v) => !v)}
      />

      {judgeBarOpen && (
        <div
          aria-label="Judge Quick-Test Bar"
          className="border-b border-[#1F2937] bg-[#0D1117]/80 px-3 lg:px-5 py-1.5 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
            <span className="flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[#9CA3AF] whitespace-nowrap shrink-0">
              <Zap className="w-3 h-3 text-[#22D3EE]" />
              <span>Judge Quick-Test</span>
            </span>
            <button
              type="button"
              onClick={() => dispatch({ type: 'SET_ACTIVE_BLOCK', payload: { block: 2 } })}
              className={`px-2.5 py-0.5 rounded border text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                state.meta.activeBlock === 2
                  ? 'border-[#22D3EE]/70 bg-[#22D3EE]/15 text-[#22D3EE]'
                  : 'border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-[#E5E7EB]'
              }`}
            >
              Demo 1: Plan Repair (M4)
            </button>
            <button
              type="button"
              onClick={() => {
                dispatch({ type: 'SWITCH_PERSONA', payload: { personaId: 'twins' } });
                dispatch({ type: 'SET_ACTIVE_BLOCK', payload: { block: 6 } });
              }}
              className={`px-2.5 py-0.5 rounded border text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                state.meta.personaId === 'twins' && state.meta.activeBlock === 6
                  ? 'border-[#22D3EE]/70 bg-[#22D3EE]/15 text-[#22D3EE]'
                  : 'border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-[#E5E7EB]'
              }`}
            >
              Demo 2: Twin Tie Audit (M2)
            </button>
            <button
              type="button"
              onClick={() => {
                dispatch({ type: 'SWITCH_PERSONA', payload: { personaId: 'arjun' } });
                dispatch({ type: 'SET_ACTIVE_BLOCK', payload: { block: 8 } });
              }}
              className={`px-2.5 py-0.5 rounded border text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                state.meta.personaId === 'arjun' && state.meta.activeBlock === 8
                  ? 'border-[#22D3EE]/70 bg-[#22D3EE]/15 text-[#22D3EE]'
                  : 'border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-[#E5E7EB]'
              }`}
            >
              Demo 3: Sycophancy Toggle (M1)
            </button>
          </div>
          <button
            type="button"
            onClick={() => setJudgeBarOpen(false)}
            aria-label="Dismiss Judge Quick-Test Bar"
            className="p-1 rounded text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-[#1F2937]/60 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftRail
          state={state}
          onSelectBlock={(block) => dispatch({ type: 'SET_ACTIVE_BLOCK', payload: { block } })}
          mobileOpen={mobileRailOpen}
          onCloseMobile={() => setMobileRailOpen(false)}
        />

        <main className="flex-1 min-w-0 overflow-y-auto hud-scroll p-4 lg:p-6">
          <div className="max-w-5xl mx-auto">{renderActiveBlock()}</div>
        </main>

        <RightDock
          state={state}
          onOpenPaper={(paperRef) =>
            dispatch({ type: 'TOGGLE_RESEARCH_MODAL', payload: { open: true, paperRef } })
          }
          mobileOpen={mobileDockOpen}
          onCloseMobile={() => setMobileDockOpen(false)}
        />
      </div>

      <KernelToast
        toast={state.meta.lastKernelSync}
        onDismiss={() => dispatch({ type: 'DISMISS_KERNEL_TOAST' })}
      />

      <ResearchModal
        open={state.meta.researchModalOpen}
        focusedPaperRef={state.meta.focusedPaperRef}
        onClose={() => dispatch({ type: 'TOGGLE_RESEARCH_MODAL', payload: { open: false } })}
      />
    </div>
  );
}
