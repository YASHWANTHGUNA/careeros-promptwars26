import React, { useState } from 'react';
import { FolderGit2, Link2, Plus, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { CareerAction } from '../../engine/careerReducer';
import type { CareerState } from '../../types/career';

interface ShowcaseBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

export const ShowcaseBlock: React.FC<ShowcaseBlockProps> = ({ state, dispatch }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stack, setStack] = useState('TypeScript, React, Express');
  const [evidenceLink, setEvidenceLink] = useState('');
  const [metric, setMetric] = useState('');

  const [attachInputs, setAttachInputs] = useState<Record<string, { link: string; metric: string }>>({});

  const handleAddProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    dispatch({
      type: 'ADD_PROJECT',
      sourceBlock: 4,
      payload: {
        title: title.trim(),
        description: description.trim() || 'Student engineering artifact',
        stack: stack
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        evidenceLinks: evidenceLink.trim() ? [evidenceLink.trim()] : [],
        metrics: metric.trim() ? [metric.trim()] : [],
        shipped: Boolean(evidenceLink.trim()),
      },
    });
    setTitle('');
    setDescription('');
    setEvidenceLink('');
    setMetric('');
  };

  const handleAttachToExisting = (projectId: string) => {
    const entry = attachInputs[projectId];
    const link = entry?.link?.trim() || `https://github.com/student/${projectId}`;
    const met = entry?.metric?.trim() || '15 automated tests passing + live URL';
    dispatch({
      type: 'ATTACH_EVIDENCE',
      sourceBlock: 4,
      payload: {
        projectId,
        evidenceLink: link,
        metric: met,
        shipped: true,
      },
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
          Block 4 · Build &amp; Showcase (X_j+ Artifacts)
        </div>
        <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
          Projects &amp; Evidence Attachments
        </h1>
        <p className="text-xs text-[#9CA3AF] mt-1">
          CareerOS never labels links &ldquo;verified&rdquo;; artifacts with links are marked &ldquo;evidence attached&rdquo; and immediately feed M2 scoring (Blocks 2, 6, 7, 8).
        </p>
      </div>

      {/* Add New Project Form */}
      <section className="hud-panel hud-brackets rounded p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
          <Plus className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>Log Project (ADD_PROJECT)</span>
        </div>

        <form onSubmit={handleAddProject} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1">
            <label htmlFor="proj-title" className="block text-[#9CA3AF]">
              Project Title
            </label>
            <input
              id="proj-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Campus Mess API & Queue Monitor"
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="proj-stack" className="block text-[#9CA3AF]">
              Tech Stack (comma-separated)
            </label>
            <input
              id="proj-stack"
              type="text"
              value={stack}
              onChange={(e) => setStack(e.target.value)}
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="proj-desc" className="block text-[#9CA3AF]">
              Description
            </label>
            <input
              id="proj-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What problem does it solve and how is it tested?"
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="proj-link" className="block text-[#9CA3AF]">
              Evidence Link (GitHub / Live URL)
            </label>
            <input
              id="proj-link"
              type="url"
              value={evidenceLink}
              onChange={(e) => setEvidenceLink(e.target.value)}
              placeholder="https://github.com/username/repo"
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="proj-metric" className="block text-[#9CA3AF]">
              Measurable Metric (optional)
            </label>
            <input
              id="proj-metric"
              type="text"
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
              placeholder="e.g., 24 unit tests passing, p95 35ms"
              className="w-full bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-[#E5E7EB]"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="px-4 py-1.5 rounded border border-[#22D3EE]/60 bg-[#22D3EE]/15 hover:bg-[#22D3EE]/25 text-xs font-medium text-[#22D3EE] cursor-pointer"
            >
              Log Project to CareerState
            </button>
          </div>
        </form>
      </section>

      {/* Project Cards */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
          <FolderGit2 className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>Logged Projects ({state.projects.length})</span>
        </div>

        {state.projects.length === 0 ? (
          <div className="hud-panel rounded p-6 text-center text-xs text-[#9CA3AF]">
            No projects logged for this persona yet. Add a project above with an evidence link to raise M2 X_j+ fit.
          </div>
        ) : (
          <div className="space-y-3">
            {state.projects.map((proj) => {
              const draft = attachInputs[proj.id] ?? { link: '', metric: '' };
              return (
                <div key={proj.id} className="hud-panel rounded p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-[#E5E7EB]">{proj.title}</h2>
                      <p className="text-[#9CA3AF] mt-0.5">{proj.description}</p>
                      <div className="font-mono text-[11px] text-[#9CA3AF] mt-1">
                        Stack: {proj.stack.join(' · ')}
                      </div>
                    </div>
                    {proj.evidenceAttached ? (
                      <span className="flex items-center gap-1 px-2.5 py-1 rounded border border-[#34D399]/50 bg-[#34D399]/10 font-mono text-[11px] text-[#34D399] shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        evidence attached
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 px-2.5 py-1 rounded border border-[#F59E0B]/50 bg-[#F59E0B]/10 font-mono text-[11px] text-[#F59E0B] shrink-0">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        no evidence (0 pts)
                      </span>
                    )}
                  </div>

                  {proj.evidenceLinks.length > 0 && (
                    <div className="space-y-1 font-mono text-[11px] text-[#22D3EE]">
                      {proj.evidenceLinks.map((lnk, i) => (
                        <div key={i} className="flex items-center gap-1.5 truncate">
                          <Link2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">{lnk}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {proj.metrics.length > 0 && (
                    <div className="text-[11px] text-[#34D399] font-mono">
                      Metrics: {proj.metrics.join(' | ')}
                    </div>
                  )}

                  {/* Inline Attach Evidence form */}
                  <div className="pt-2 border-t border-[#1F2937] flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Evidence URL for ${proj.title}`}
                      value={draft.link}
                      onChange={(e) =>
                        setAttachInputs({
                          ...attachInputs,
                          [proj.id]: { ...draft, link: e.target.value },
                        })
                      }
                      placeholder={`https://github.com/demo/${proj.id}`}
                      className="flex-1 bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-xs text-[#E5E7EB]"
                    />
                    <input
                      type="text"
                      aria-label={`Metric for ${proj.title}`}
                      value={draft.metric}
                      onChange={(e) =>
                        setAttachInputs({
                          ...attachInputs,
                          [proj.id]: { ...draft, metric: e.target.value },
                        })
                      }
                      placeholder="Metric (e.g., 18 tests pass)"
                      className="sm:w-48 bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1.5 text-xs text-[#E5E7EB]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAttachToExisting(proj.id)}
                      className="px-3 py-1.5 rounded border border-[#34D399]/50 bg-[#34D399]/10 hover:bg-[#34D399]/20 text-xs font-medium text-[#34D399] cursor-pointer whitespace-nowrap"
                    >
                      Attach Evidence
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
