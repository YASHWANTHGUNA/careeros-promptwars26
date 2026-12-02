import React, { useState } from 'react';
import { GraduationCap, CheckCircle2, PlayCircle } from 'lucide-react';
import { getResourcesForSkill, getSkillsForTrack, TRACKS } from '../../data/dataset';
import type { CareerAction } from '../../engine/careerReducer';
import type { CareerState, DatasetSkillNode } from '../../types/career';

interface LearnBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

export const LearnBlock: React.FC<LearnBlockProps> = ({ state, dispatch }) => {
  const trackSkills = getSkillsForTrack(state.meta.track);
  const [activeCheckSkill, setActiveCheckSkill] = useState<DatasetSkillNode | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [checkFeedback, setCheckFeedback] = useState<string | null>(null);

  const handleOpenCheck = (skill: DatasetSkillNode) => {
    setActiveCheckSkill(skill);
    setSelectedOption(null);
    setCheckFeedback(null);
  };

  const handleSubmitCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCheckSkill || selectedOption === null) return;

    const correct = selectedOption === activeCheckSkill.checkQuestion.correctIndex;
    if (correct) {
      const currentLevel = state.skills[activeCheckSkill.id]?.level ?? 0;
      const nextLevel = (Math.max(2, currentLevel) as 0 | 1 | 2 | 3);
      dispatch({
        type: 'SET_SKILL_LEVEL',
        sourceBlock: 3,
        payload: {
          skillId: activeCheckSkill.id,
          level: nextLevel,
          checkPassed: true,
        },
      });
      setCheckFeedback(`PASSED — ${activeCheckSkill.checkQuestion.explanation} (OS Kernel synced Blocks 2, 6, 7, 8)`);
    } else {
      setCheckFeedback(`Not quite — ${activeCheckSkill.checkQuestion.explanation}`);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
          Block 3 · Learn &amp; Upskill (M3 Grounded Resources)
        </div>
        <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
          {TRACKS[state.meta.track].label} Skill Tree
        </h1>
        <p className="text-xs text-[#9CA3AF] mt-1">
          Every resource is ₹0 in the default dataset. Passing a quick skill check updates X_j+ and ripples to Blocks 2, 6, 7, and 8.
        </p>
      </div>

      {/* Inline Skill Check Modal/Panel */}
      {activeCheckSkill && (
        <section className="hud-panel hud-brackets rounded p-4 border-[#22D3EE]/60 bg-[#0D1117] space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-mono uppercase text-[#22D3EE]">
              Skill Check · {activeCheckSkill.title} ({activeCheckSkill.id})
            </div>
            <button
              type="button"
              onClick={() => setActiveCheckSkill(null)}
              className="text-xs text-[#9CA3AF] hover:text-[#E5E7EB] cursor-pointer"
            >
              Close
            </button>
          </div>
          <p className="text-sm font-medium text-[#E5E7EB]">
            {activeCheckSkill.checkQuestion.prompt}
          </p>
          <form onSubmit={handleSubmitCheck} className="space-y-2 text-xs">
            {activeCheckSkill.checkQuestion.options.map((opt, idx) => (
              <label
                key={idx}
                className={`flex items-center gap-2.5 rounded border p-2.5 cursor-pointer transition-colors ${
                  selectedOption === idx
                    ? 'border-[#22D3EE]/70 bg-[#22D3EE]/10 text-[#E5E7EB]'
                    : 'border-[#1F2937] bg-[#07090D] text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
              >
                <input
                  type="radio"
                  name="skill-check-opt"
                  checked={selectedOption === idx}
                  onChange={() => setSelectedOption(idx)}
                  className="accent-[#22D3EE]"
                />
                <span>{opt}</span>
              </label>
            ))}

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={selectedOption === null}
                className="px-3.5 py-1.5 rounded border border-[#22D3EE]/60 bg-[#22D3EE]/15 hover:bg-[#22D3EE]/25 text-xs font-medium text-[#22D3EE] cursor-pointer disabled:opacity-50"
              >
                Verify &amp; Submit Check
              </button>
              {checkFeedback && (
                <span
                  className={`text-xs ${
                    checkFeedback.startsWith('PASSED') ? 'text-[#34D399]' : 'text-[#F59E0B]'
                  }`}
                >
                  {checkFeedback}
                </span>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Skill List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {trackSkills.map((sk) => {
          const prog = state.skills[sk.id];
          const resources = getResourcesForSkill(sk.id);
          const passed = Boolean(prog?.checkPassed);
          const level = prog?.level ?? 0;

          return (
            <div
              key={sk.id}
              className="hud-panel rounded p-4 flex flex-col justify-between gap-3 text-xs"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] text-[#9CA3AF]">
                      #{sk.priority} · {sk.id} · {sk.hours}h
                    </div>
                    <h2 className="text-sm font-semibold text-[#E5E7EB] mt-0.5">{sk.title}</h2>
                  </div>
                  {passed ? (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#34D399]/50 bg-[#34D399]/10 font-mono text-[11px] text-[#34D399] shrink-0">
                      <CheckCircle2 className="w-3 h-3" />
                      PASSED
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded border border-[#1F2937] bg-[#07090D] font-mono text-[11px] text-[#9CA3AF] shrink-0">
                      {level > 0 ? 'Claimed (Unverified)' : 'Not Started'}
                    </span>
                  )}
                </div>

                <p className="text-[#9CA3AF] leading-relaxed">{sk.summary}</p>

                <div className="space-y-1 pt-1">
                  <div className="font-mono text-[10px] uppercase text-[#9CA3AF]">
                    Grounded Resources
                  </div>
                  {resources.map((r) => (
                    <div
                      key={r.id}
                      className="rounded border border-[#1F2937] bg-[#07090D] px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#E5E7EB] truncate">{r.title}</span>
                      <span className="font-mono text-[10px] text-[#34D399] shrink-0">
                        {r.id} · ₹{r.costINR} · {r.bandwidth}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-[#1F2937] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <label htmlFor={`lvl-${sk.id}`} className="text-[11px] text-[#9CA3AF]">
                    Level:
                  </label>
                  <select
                    id={`lvl-${sk.id}`}
                    value={level}
                    onChange={(e) =>
                      dispatch({
                        type: 'SET_SKILL_LEVEL',
                        sourceBlock: 3,
                        payload: {
                          skillId: sk.id,
                          level: Number(e.target.value) as 0 | 1 | 2 | 3,
                          checkPassed: passed,
                        },
                      })
                    }
                    className="bg-[#07090D] border border-[#1F2937] rounded px-1.5 py-1 font-mono text-[11px] text-[#E5E7EB]"
                  >
                    <option value={0}>0</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenCheck(sk)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#22D3EE]/50 bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 text-[11px] font-medium text-[#22D3EE] cursor-pointer"
                >
                  {passed ? <GraduationCap className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />}
                  <span>{passed ? 'Retake Check' : 'Take Quick Check'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
