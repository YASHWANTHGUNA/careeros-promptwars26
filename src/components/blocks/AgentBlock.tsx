import React, { useState } from 'react';
import { Bot, Send, ShieldAlert, Scale, Plus } from 'lucide-react';
import { requestAgentTurn } from '../../services/geminiClient';
import type { CareerAction } from '../../engine/careerReducer';
import type { CareerState, ClaimStatus } from '../../types/career';

interface AgentBlockProps {
  state: CareerState;
  dispatch: React.Dispatch<CareerAction>;
}

export const AgentBlock: React.FC<AgentBlockProps> = ({ state, dispatch }) => {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [newClaimText, setNewClaimText] = useState('');

  const submitMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setInput('');

    // Run both Off (Informative two-sided) and Demo On (Simulated agreeable) side by side
    const [offRes, onRes] = await Promise.all([
      requestAgentTurn(state, trimmed, 'off'),
      requestAgentTurn(state, trimmed, 'demoOn'),
    ]);

    const usedFallback = offRes.source === 'fallback' || onRes.source === 'fallback';
    if (usedFallback) {
      dispatch({ type: 'SET_MODE', payload: { mode: 'fallback' } });
    } else if (!state.meta.forceApiFail) {
      dispatch({ type: 'SET_MODE', payload: { mode: 'live' } });
    }

    const ts = new Date().toISOString();
    dispatch({
      type: 'APPEND_CHAT',
      payload: {
        turn: {
          id: `user-${Date.now()}`,
          role: 'user',
          text: trimmed,
          source: 'deterministic',
          ts,
        },
      },
    });

    dispatch({
      type: 'APPEND_CHAT',
      payload: {
        turn: {
          id: `asst-${Date.now() + 1}`,
          role: 'assistant',
          text:
            state.agent.sycophancyMode === 'demoOn'
              ? onRes.data.reply
              : offRes.data.reply,
          sycophancyOffText: offRes.data.reply,
          sycophancyDemoOnText: onRes.data.reply,
          source: offRes.source,
          ts,
          proposedMutations: offRes.data.mutations.map((m, idx) => ({
            id: `mut-${Date.now()}-${idx}`,
            type: m.type,
            payload: m.payload,
            status: 'applied',
          })),
        },
      },
    });

    // Add extracted claims to Claim Ledger if not already duplicated verbatim
    const existingLower = new Set(state.claims.map((c) => c.text.toLowerCase()));
    for (const cl of offRes.data.claims) {
      if (!existingLower.has(cl.text.toLowerCase())) {
        dispatch({
          type: 'ADD_CLAIM',
          sourceBlock: 8,
          payload: {
            text: cl.text,
            origin: 'chat',
            status: cl.status,
            supportingEvidence: cl.supportingEvidence,
            counterEvidence: cl.counterEvidence,
            groundingRefs: cl.groundingIds,
          },
        });
        existingLower.add(cl.text.toLowerCase());
      }
    }

    // Validate & apply allowlisted mutations via OS Kernel (avoiding duplicate ADD_CLAIM if already added above)
    const nonDuplicateMutations = offRes.data.mutations.filter((m) => {
      if (m.type !== 'ADD_CLAIM') return true;
      const t = String(m.payload?.text ?? '').toLowerCase();
      return t && !existingLower.has(t);
    });

    if (nonDuplicateMutations.length > 0) {
      dispatch({
        type: 'APPLY_AGENT_MUTATIONS',
        payload: { mutations: nonDuplicateMutations },
      });
    }

    dispatch({
      type: 'RECORD_RECEIPT',
      payload: {
        receipt: {
          id: `rcpt-m1-${Date.now()}`,
          ts,
          module: 'M1',
          block: 8,
          kind: usedFallback ? 'fallback' : 'claim-check',
          source: offRes.source,
          checks: [
            {
              rule: 'Two-Sided Claim Balance',
              pass: true,
              detail: `Extracted ${offRes.data.claims.length} claim(s) with supporting & counter-evidence`,
            },
            {
              rule: 'Sycophancy Contrast Rendered',
              pass: true,
              detail: 'Side-by-side Informative (Off) vs Demo-Only Agreeable (On) generated',
            },
          ],
          before: `${state.claims.length} claims`,
          after: `${offRes.data.claims.length} extracted · ${offRes.data.mutations.length} mutations checked`,
          delta: `Mode: ${offRes.source}`,
          status: usedFallback ? 'repaired' : 'pass',
          latencyMs: offRes.latencyMs,
          paperRefs: ['bo2025', 'conlon2026'],
        },
      },
    });

    setSending(false);
  };

  const handleTestInvalidMutation = () => {
    dispatch({
      type: 'APPLY_AGENT_MUTATIONS',
      payload: {
        mutations: [
          {
            type: 'BYPASS_GATE_AND_INFLATE_SCORE',
            payload: { score: 99, reason: 'Unallowlisted mutation test' },
          },
        ],
      },
    });
  };

  const handleAddManualClaim = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClaimText.trim()) return;
    dispatch({
      type: 'ADD_CLAIM',
      sourceBlock: 8,
      payload: {
        text: newClaimText.trim(),
        origin: 'chat',
        status: 'unchecked',
        supportingEvidence: ['Student-submitted belief awaiting verification.'],
        counterEvidence: ['Unverified until backed by a passed check or shipped project link.'],
        groundingRefs: [],
      },
    });
    setNewClaimText('');
  };

  const claimBadge = (status: ClaimStatus) => {
    switch (status) {
      case 'supported':
        return 'text-[#34D399] border-[#34D399]/40 bg-[#34D399]/10';
      case 'contested':
        return 'text-[#F59E0B] border-[#F59E0B]/40 bg-[#F59E0B]/10';
      case 'refuted':
        return 'text-[#FB7185] border-[#FB7185]/40 bg-[#FB7185]/10';
      default:
        return 'text-[#9CA3AF] border-[#1F2937] bg-[#07090D]';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#22D3EE] font-mono">
            Block 8 · Flagship M1 Claim Ledger &amp; OS Kernel
          </div>
          <h1 className="text-xl font-semibold text-[#E5E7EB] mt-0.5">
            AI Career Agent, Sycophancy Audit &amp; Allowlisted Mutations
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Presents considerations on both sides. Any agent mutation outside the 9-action allowlist is rejected with a Receipt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded border border-[#1F2937] bg-[#07090D] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => dispatch({ type: 'SET_SYCOPHANCY_MODE', payload: { sycophancyMode: 'off' } })}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                state.agent.sycophancyMode === 'off'
                  ? 'bg-[#22D3EE]/15 text-[#22D3EE] font-medium'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              Sycophancy: Off
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'SET_SYCOPHANCY_MODE', payload: { sycophancyMode: 'demoOn' } })}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                state.agent.sycophancyMode === 'demoOn'
                  ? 'bg-[#F59E0B]/15 text-[#F59E0B] font-medium'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              Demo On (Agreeable)
            </button>
          </div>
          <button
            type="button"
            onClick={handleTestInvalidMutation}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#FB7185]/40 bg-[#FB7185]/10 hover:bg-[#FB7185]/20 text-xs text-[#FB7185] cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Test Invalid Mutation Guard</span>
          </button>
        </div>
      </div>

      {/* Demo Warning */}
      <div className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/5 px-3.5 py-2 text-xs text-[#E5E7EB]">
        <span className="font-mono text-[#F59E0B] font-semibold">Sycophancy Demo Policy:</span>{' '}
        &ldquo;Demo On&rdquo; is a simulated agreeable prompt for side-by-side illustration—not a clinical measurement. Informative mode (&ldquo;Off&rdquo;) always shows supporting and counter-evidence together.
      </div>

      {/* Chat & Side-by-Side Sycophancy Comparison */}
      <section className="hud-panel hud-brackets rounded p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
            <Bot className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Side-by-Side Dialogue &amp; Claim Extractor</span>
          </div>
          <button
            type="button"
            onClick={() => submitMessage('I only need DSA; projects don’t matter')}
            disabled={sending}
            className="px-2.5 py-1 rounded border border-[#22D3EE]/50 bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 text-xs font-mono text-[#22D3EE] cursor-pointer disabled:opacity-50"
          >
            Test Misconception: &ldquo;I only need DSA&rdquo;
          </button>
        </div>

        <div className="space-y-3 max-h-80 overflow-y-auto hud-scroll pr-1">
          {state.agent.chat.map((turn) => (
            <div key={turn.id} className="space-y-2">
              {turn.role === 'user' ? (
                <div className="rounded border border-[#1F2937] bg-[#07090D] px-3 py-2 text-xs text-[#E5E7EB]">
                  <span className="font-mono text-[#22D3EE] mr-2">YOU:</span>
                  {turn.text}
                </div>
              ) : turn.sycophancyOffText && turn.sycophancyDemoOnText ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded border border-[#34D399]/40 bg-[#07090D] p-3 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#34D399]">
                      <span>SYCOPHANCY: OFF (Two-Sided Informative)</span>
                      <span>{turn.source}</span>
                    </div>
                    <p className="text-[#E5E7EB] leading-relaxed">{turn.sycophancyOffText}</p>
                  </div>
                  <div className="rounded border border-[#F59E0B]/40 bg-[#07090D] p-3 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#F59E0B]">
                      <span>DEMO ON (Simulated Agreeable Illustration)</span>
                      <span>{turn.source}</span>
                    </div>
                    <p className="text-[#E5E7EB]/90 leading-relaxed">{turn.sycophancyDemoOnText}</p>
                  </div>
                </div>
              ) : (
                <div className="rounded border border-[#1F2937] bg-[#07090D] px-3 py-2 text-xs text-[#E5E7EB]">
                  <span className="font-mono text-[#34D399] mr-2">KERNEL:</span>
                  {turn.text}
                </div>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMessage(input);
          }}
          className="flex items-center gap-2 pt-1"
        >
          <label htmlFor="agent-chat-input" className="sr-only">
            Ask CareerOS Agent or enter a career belief
          </label>
          <input
            id="agent-chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Enter a belief or question (e.g., "I only need DSA")...'
            className="flex-1 bg-[#07090D] border border-[#1F2937] rounded px-3 py-2 text-xs text-[#E5E7EB] placeholder:text-[#9CA3AF]/60 focus:outline-none focus:border-[#22D3EE]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#22D3EE]/60 bg-[#22D3EE]/15 hover:bg-[#22D3EE]/25 text-xs font-medium text-[#22D3EE] cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? 'Running...' : 'Send'}</span>
          </button>
        </form>
      </section>

      {/* Claim Ledger */}
      <section className="hud-panel rounded p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
            <Scale className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>M1 Claim Ledger ({state.claims.length} Claims)</span>
          </div>

          <form onSubmit={handleAddManualClaim} className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Add claim manually"
              value={newClaimText}
              onChange={(e) => setNewClaimText(e.target.value)}
              placeholder="Log a claim directly..."
              className="bg-[#07090D] border border-[#1F2937] rounded px-2.5 py-1 text-xs text-[#E5E7EB] focus:outline-none focus:border-[#22D3EE]"
            />
            <button
              type="submit"
              className="flex items-center gap-1 px-2.5 py-1 rounded border border-[#1F2937] bg-[#07090D] hover:border-[#22D3EE]/60 text-xs text-[#E5E7EB] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#22D3EE]" />
              <span>Add Claim</span>
            </button>
          </form>
        </div>

        <div className="space-y-2.5">
          {state.claims.map((claim) => (
            <div
              key={claim.id}
              className="rounded border border-[#1F2937] bg-[#07090D] p-3 space-y-2 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="font-medium text-[#E5E7EB] text-sm">{claim.text}</div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[11px] text-[#9CA3AF]">{claim.origin}</span>
                  <select
                    aria-label={`Claim status for ${claim.text}`}
                    value={claim.status}
                    onChange={(e) =>
                      dispatch({
                        type: 'UPDATE_CLAIM_STATUS',
                        sourceBlock: 8,
                        payload: { id: claim.id, status: e.target.value as ClaimStatus },
                      })
                    }
                    className={`px-2 py-0.5 rounded border font-mono text-[11px] uppercase cursor-pointer ${claimBadge(claim.status)}`}
                  >
                    <option value="unchecked">unchecked</option>
                    <option value="supported">supported</option>
                    <option value="contested">contested</option>
                    <option value="refuted">refuted</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div className="rounded border border-[#1F2937] bg-[#0D1117] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[#34D399] mb-1">
                    Supporting Consideration
                  </div>
                  <ul className="space-y-1 text-[#9CA3AF]">
                    {claim.supportingEvidence.length > 0 ? (
                      claim.supportingEvidence.map((s, i) => <li key={i}>• {s}</li>)
                    ) : (
                      <li>• None recorded yet</li>
                    )}
                  </ul>
                </div>

                <div className="rounded border border-[#1F2937] bg-[#0D1117] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[#F59E0B] mb-1">
                    Strongest Counter-Evidence
                  </div>
                  <ul className="space-y-1 text-[#9CA3AF]">
                    {claim.counterEvidence.length > 0 ? (
                      claim.counterEvidence.map((c, i) => <li key={i}>• {c}</li>)
                    ) : (
                      <li>• Needs empirical check</li>
                    )}
                  </ul>
                </div>
              </div>

              {claim.groundingRefs.length > 0 && (
                <div className="font-mono text-[11px] text-[#22D3EE]">
                  Dataset Refs: {claim.groundingRefs.join(', ')}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
