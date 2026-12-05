import React, { useMemo, useState } from "react";
import { diffWords } from "diff";
import {
  Award,
  BookOpenCheck,
  Check,
  CheckCheck,
  Copy,
  Gauge,
  HeartHandshake,
  Loader2,
  MessageSquare,
  Quote,
  RefreshCw,
  ScanSearch,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
  X,
} from "lucide-react";
import type {
  AiDetectorReport,
  AiGraderReport,
  AiProvider,
  HealthResponse,
  OriginalityReport,
  Pillar,
  ReaderReactionsReport,
  RewriteMode,
  TextStats,
  ToneItem,
  ToolPanelId,
  WritingIssue,
  WritingScores,
} from "../types";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  insertable?: boolean;
  engine?: string;
}

interface Props {
  activeTool: ToolPanelId;
  onSelectTool: (t: ToolPanelId) => void;
  text: string;
  issues: WritingIssue[];
  activeIssueId: string | null;
  scores: WritingScores;
  stats: TextStats;
  tones: ToneItem[];
  toneEngine: string;
  health: HealthResponse | null;
  rewrittenText: string | null;
  rewriteEngine: string | null;
  rewriting: boolean;
  originality: OriginalityReport | null;
  checkingOriginality: boolean;
  aiDetector: AiDetectorReport | null;
  checkingDetector: boolean;
  reactions: ReaderReactionsReport | null;
  checkingReactions: boolean;
  grader: AiGraderReport | null;
  checkingGrader: boolean;
  chatMessages: ChatMessage[];
  chatLoading: boolean;
  aiProvider: AiProvider;
  userApiKey: string;
  ollamaModel: string;
  goalAudience: "general" | "academic" | "business" | "creative";
  goalFormality: "informal" | "neutral" | "formal";
  deepReviewing: boolean;
  browserAiProgress: string | null;
  onAiProviderChange: (p: AiProvider) => void;
  onUserApiKeyChange: (k: string) => void;
  onOllamaModelChange: (m: string) => void;
  onGoalChange: (audience: "general" | "academic" | "business" | "creative", formality: "informal" | "neutral" | "formal") => void;
  onRunDeepAiReview: () => void;
  onSelectIssue: (issue: WritingIssue) => void;
  onApplyIssue: (issue: WritingIssue, replacement: string) => void;
  onDismissIssue: (issueId: string) => void;
  onAddGlossaryTerm: (term: string) => void;
  onRunRewrite: (mode: RewriteMode) => void;
  onRunHumanize: () => void;
  onAcceptRewrite: (nextText: string) => void;
  onDiscardRewrite: () => void;
  onRunOriginality: () => void;
  onRunAiDetector: () => void;
  onRunReaderReactions: () => void;
  onRunAiGrader: () => void;
  onSendChat: (prompt: string) => void;
  onInsertChatText: (txt: string) => void;
}

const PILLAR_META: { id: Pillar; label: string; color: string }[] = [
  { id: "correctness", label: "Grammar", color: "#FF5A5F" },
  { id: "clarity", label: "Clarity", color: "#2563EB" },
  { id: "engagement", label: "Engagement", color: "#027E6F" },
  { id: "delivery", label: "Delivery", color: "#D97706" },
];

const REWRITE_MODES: { id: RewriteMode; label: string; desc: string }[] = [
  { id: "grammar", label: "Fix Grammar", desc: "Deep grammatical polish" },
  { id: "clarity", label: "Improve Clarity", desc: "Smoother, clearer flow" },
  { id: "concise", label: "Make Concise", desc: "Cut wordiness & filler" },
  { id: "formal", label: "Academic / Formal", desc: "Publication-ready tone" },
  { id: "casual", label: "Friendly / Casual", desc: "Warm & conversational" },
  { id: "paraphrase", label: "Paraphrase", desc: "Fresh wording, same meaning" },
  { id: "simplify", label: "Simplify", desc: "Easier grade level" },
  { id: "neutral", label: "Objective", desc: "Unbiased & neutral" },
];

const TOOL_RAIL: { id: ToolPanelId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "chat", label: "AI Chat", icon: MessageSquare },
  { id: "proofread", label: "Granami", icon: ShieldCheck },
  { id: "detector", label: "AI Detector", icon: ScanSearch },
  { id: "rewriter", label: "AI Rewriter", icon: Wand2 },
  { id: "humanizer", label: "Humanizer", icon: HeartHandshake },
  { id: "paraphraser", label: "Paraphraser", icon: RefreshCw },
  { id: "reactions", label: "Reactions", icon: Users },
  { id: "grader", label: "AI Grader", icon: Award },
  { id: "citations", label: "Citations", icon: Quote },
  { id: "tone", label: "Tone & Stats", icon: Gauge },
];

export const AssistantPanel: React.FC<Props> = ({
  activeTool,
  onSelectTool,
  text,
  issues,
  activeIssueId,
  scores,
  stats,
  tones,
  toneEngine,
  health,
  rewrittenText,
  rewriteEngine,
  rewriting,
  originality,
  checkingOriginality,
  aiDetector,
  checkingDetector,
  reactions,
  checkingReactions,
  grader,
  checkingGrader,
  chatMessages,
  chatLoading,
  aiProvider,
  userApiKey,
  goalAudience,
  goalFormality,
  deepReviewing,
  browserAiProgress,
  onAiProviderChange,
  onUserApiKeyChange,
  onGoalChange,
  onRunDeepAiReview,
  onSelectIssue,
  onApplyIssue,
  onDismissIssue,
  onAddGlossaryTerm,
  onRunRewrite,
  onRunHumanize,
  onAcceptRewrite,
  onDiscardRewrite,
  onRunOriginality,
  onRunAiDetector,
  onRunReaderReactions,
  onRunAiGrader,
  onSendChat,
  onInsertChatText,
}) => {
  const [pillarFilter, setPillarFilter] = useState<Pillar | "all">("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");

  const countsByPillar = useMemo(() => {
    const c: Record<Pillar, number> = { correctness: 0, clarity: 0, engagement: 0, delivery: 0 };
    for (const iss of issues) c[iss.pillar] = (c[iss.pillar] || 0) + 1;
    return c;
  }, [issues]);

  const filteredIssues = useMemo(
    () => (pillarFilter === "all" ? issues : issues.filter((i) => i.pillar === pillarFilter)),
    [issues, pillarFilter]
  );

  const wordDiff = useMemo(() => {
    if (!rewrittenText) return [];
    return diffWords(text, rewrittenText);
  }, [text, rewrittenText]);

  const copyCitation = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (scores.overall / 100) * circumference;

  const renderDiffCard = () =>
    rewrittenText &&
    !rewriting && (
      <div className="p-3.5 rounded-xl border-2 border-[#027E6F]/40 bg-[#027E6F]/5 space-y-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-bold text-[#027E6F]">Word-by-Word Diff Preview</span>
          <span className="font-mono text-[10px] text-[var(--gf-text-muted)] truncate max-w-[140px]">
            {rewriteEngine}
          </span>
        </div>
        <div className="p-3 rounded-lg gf-paper text-xs leading-relaxed font-serif max-h-56 overflow-y-auto whitespace-pre-wrap">
          {wordDiff.map((part, i) => (
            <span
              key={i}
              className={
                part.added
                  ? "bg-[#19CFA3]/25 text-[#027E6F] dark:text-[#19CFA3] font-semibold px-0.5 rounded"
                  : part.removed
                  ? "bg-[#FF5A5F]/20 text-[#FF5A5F] line-through px-0.5 rounded"
                  : ""
              }
            >
              {part.value}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onAcceptRewrite(rewrittenText)}
            className="flex-1 gf-brand-grad py-1.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            Accept Changes
          </button>
          <button
            onClick={onDiscardRewrite}
            className="py-1.5 px-3 rounded-xl gf-surface text-xs font-semibold text-[var(--gf-text-sub)] hover:text-[#FF5A5F]"
          >
            Discard
          </button>
        </div>
      </div>
    );

  const activeToolMeta = TOOL_RAIL.find((t) => t.id === activeTool) || TOOL_RAIL[1];

  return (
    <div className="flex gap-2 h-full shrink-0">
      {/* MAIN ACTIVE TOOL DRAWER */}
      <aside className="w-[348px] gf-paper rounded-2xl flex flex-col h-full overflow-hidden shadow-sm">
        {/* Drawer Header with Mini Score Ring */}
        <div className="px-4 py-3 border-b border-[var(--gf-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-xl gf-brand-grad flex items-center justify-center shrink-0">
              <activeToolMeta.icon className="w-3.5 h-3.5 text-white" />
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-[var(--gf-text)] truncate">{activeToolMeta.label}</div>
              <div className="text-[10px] text-[var(--gf-text-muted)]">
                Score: <strong className="text-[#027E6F]">{scores.overall}/100</strong> • {issues.length} suggestion(s)
              </div>
            </div>
          </div>
          <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
            <svg className="w-11 h-11 -rotate-90" viewBox="0 0 60 60">
              <circle cx="30" cy="30" r={radius} stroke="var(--gf-border)" strokeWidth="5" fill="none" />
              <circle
                cx="30"
                cy="30"
                r={radius}
                stroke={scores.overall >= 85 ? "#19CFA3" : scores.overall >= 65 ? "#2DA58A" : "#FF5A5F"}
                strokeWidth="5"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500"
              />
            </svg>
            <span className="absolute text-[11px] font-extrabold text-[var(--gf-text)]">{scores.overall}</span>
          </div>
        </div>

        {/* TOOL 1: GRANAMI PROOFREAD */}
        {activeTool === "proofread" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 py-2 border-b border-[var(--gf-border)] flex items-center justify-between gap-1.5 gf-surface">
              <div className="flex items-center gap-1">
                <select
                  value={goalAudience}
                  onChange={(e) => onGoalChange(e.target.value as any, goalFormality)}
                  className="gf-paper rounded-lg px-1.5 py-1 text-[10px] font-semibold text-[var(--gf-text)] focus:outline-none"
                >
                  <option value="general">General</option>
                  <option value="academic">Academic</option>
                  <option value="business">Business</option>
                  <option value="creative">Creative</option>
                </select>
                <select
                  value={goalFormality}
                  onChange={(e) => onGoalChange(goalAudience, e.target.value as any)}
                  className="gf-paper rounded-lg px-1.5 py-1 text-[10px] font-semibold text-[var(--gf-text)] focus:outline-none"
                >
                  <option value="informal">Casual</option>
                  <option value="neutral">Neutral</option>
                  <option value="formal">Formal</option>
                </select>
              </div>
              <button
                disabled={deepReviewing || text.trim().length < 15}
                onClick={onRunDeepAiReview}
                className="px-2.5 py-1 rounded-full gf-brand-grad text-[10px] font-bold flex items-center gap-1 disabled:opacity-40 shadow-sm shrink-0"
              >
                {deepReviewing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                {deepReviewing ? "Scanning..." : "Deep AI Review"}
              </button>
            </div>

            <div className="px-3 py-2 flex items-center gap-1 overflow-x-auto border-b border-[var(--gf-border)]">
              <button
                onClick={() => setPillarFilter("all")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 transition ${
                  pillarFilter === "all" ? "bg-[#027E6F] text-white" : "gf-surface text-[var(--gf-text-sub)]"
                }`}
              >
                All ({issues.length})
              </button>
              {PILLAR_META.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPillarFilter(p.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 flex items-center gap-1 transition ${
                    pillarFilter === p.id ? "text-white" : "gf-surface text-[var(--gf-text-sub)]"
                  }`}
                  style={pillarFilter === p.id ? { backgroundColor: p.color } : undefined}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: pillarFilter === p.id ? "#fff" : p.color }}
                  />
                  {p.label} ({countsByPillar[p.id]})
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {filteredIssues.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 gap-2">
                  <div className="w-12 h-12 rounded-2xl bg-[#19CFA3]/15 flex items-center justify-center">
                    <CheckCheck className="w-6 h-6 text-[#027E6F]" />
                  </div>
                  <div className="font-bold text-sm text-[var(--gf-text)]">No suggestions right now</div>
                  <p className="text-xs text-[var(--gf-text-sub)]">
                    Keep writing or use the right-side tool rail for <strong>AI Detector</strong>, <strong>Humanizer</strong>, or <strong>AI Grader</strong>.
                  </p>
                </div>
              ) : (
                filteredIssues.map((iss) => {
                  const pMeta = PILLAR_META.find((p) => p.id === iss.pillar) || PILLAR_META[0];
                  const isActive = iss.id === activeIssueId;
                  return (
                    <div
                      key={iss.id}
                      onClick={() => onSelectIssue(iss)}
                      className={`p-3 rounded-xl border cursor-pointer transition ${
                        isActive
                          ? "border-[#027E6F] bg-[#027E6F]/5 shadow-sm"
                          : "border-[var(--gf-border)] gf-surface hover:border-[#2DA58A]/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: pMeta.color }} />
                          <span style={{ color: pMeta.color }}>{pMeta.label}</span>
                          <span className="text-[var(--gf-text-muted)] font-normal">• {iss.title}</span>
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[var(--gf-text-muted)]">
                          {iss.source}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--gf-text-sub)] leading-relaxed mb-2">{iss.message}</div>
                      {iss.original && (
                        <div className="text-xs mb-2">
                          <span className="line-through text-[#FF5A5F] bg-[#FF5A5F]/10 px-1.5 py-0.5 rounded font-medium">
                            {iss.original.slice(0, 60)}
                            {iss.original.length > 60 ? "…" : ""}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {iss.replacements.slice(0, 3).map((rep, idx) => (
                            <button
                              key={idx}
                              onClick={(e) => {
                                e.stopPropagation();
                                onApplyIssue(iss, rep);
                              }}
                              className="px-2.5 py-1 rounded-full bg-[#027E6F] hover:bg-[#2DA58A] text-white text-[11px] font-semibold transition"
                            >
                              {rep === "" ? "Remove" : rep}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          {iss.original && iss.original.trim().split(/\s+/).length <= 2 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onAddGlossaryTerm(iss.original.trim());
                              }}
                              className="text-[10px] font-medium px-2 py-0.5 rounded-full hover:bg-[#027E6F]/10 text-[var(--gf-text-muted)] hover:text-[#027E6F]"
                            >
                              + Terms
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDismissIssue(iss.id);
                            }}
                            className="p-1 rounded-full text-[var(--gf-text-muted)] hover:text-[#FF5A5F]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TOOL 2: ASK GRANAMI AI CHAT */}
        {activeTool === "chat" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {chatMessages.length === 0 && (
                <div className="p-3 rounded-xl gf-surface space-y-2 text-xs text-[var(--gf-text-sub)]">
                  <div className="font-bold text-[var(--gf-text)]">Ask Granami anything about your draft</div>
                  <div className="flex flex-wrap gap-1.5">
                    {["Draft a professional email", "Write an essay outline", "Summarize my draft", "Make this more persuasive"].map((q) => (
                      <button
                        key={q}
                        onClick={() => onSendChat(q)}
                        className="px-2.5 py-1 rounded-full bg-[#027E6F]/10 text-[#027E6F] text-[11px] font-semibold hover:bg-[#027E6F]/20 transition"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {chatMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-[#027E6F] text-white ml-6"
                      : "gf-surface text-[var(--gf-text)] mr-2 space-y-2"
                  }`}
                >
                  <div>{m.content}</div>
                  {m.role === "assistant" && m.insertable && (
                    <div className="flex items-center justify-between pt-2 border-t border-[var(--gf-border)]">
                      <span className="text-[9px] font-mono text-[var(--gf-text-muted)]">{m.engine}</span>
                      <button
                        onClick={() => onInsertChatText(m.content)}
                        className="px-2.5 py-1 rounded-full bg-[#027E6F] text-white text-[10px] font-bold hover:bg-[#2DA58A]"
                      >
                        + Insert into Doc
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {chatLoading && (
                <div className="p-3 rounded-xl gf-surface text-xs text-[#027E6F] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Granami is thinking...
                </div>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (chatInput.trim() && !chatLoading) {
                  onSendChat(chatInput.trim());
                  setChatInput("");
                }
              }}
              className="p-2.5 border-t border-[var(--gf-border)] flex gap-1.5"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask Granami to draft or refine..."
                className="flex-1 gf-surface rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#027E6F]"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="p-2 rounded-xl gf-brand-grad disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        {/* TOOL 3: AI DETECTOR */}
        {activeTool === "detector" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="p-3.5 rounded-xl gf-surface space-y-2.5">
              <div className="text-xs font-bold text-[var(--gf-text)]">AI Writing Pattern Detector</div>
              <p className="text-[11px] text-[var(--gf-text-sub)] leading-relaxed">
                Analyzes sentence-length burstiness, syntactic uniformity, and common LLM clichés — 100% free.
              </p>
              <button
                disabled={checkingDetector || text.trim().length < 40}
                onClick={onRunAiDetector}
                className="w-full gf-brand-grad py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                {checkingDetector ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
                {checkingDetector ? "Scanning patterns..." : "Scan for AI Patterns"}
              </button>
            </div>
            {aiDetector && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl gf-surface space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--gf-text)]">{aiDetector.verdict}</span>
                    <span
                      className={`text-lg font-extrabold ${
                        aiDetector.ai_likelihood_pct < 35
                          ? "text-[#027E6F]"
                          : aiDetector.ai_likelihood_pct < 65
                          ? "text-[#D97706]"
                          : "text-[#FF5A5F]"
                      }`}
                    >
                      {aiDetector.ai_likelihood_pct}% AI
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-black/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${aiDetector.ai_likelihood_pct}%`,
                        backgroundColor:
                          aiDetector.ai_likelihood_pct < 35 ? "#19CFA3" : aiDetector.ai_likelihood_pct < 65 ? "#FFC24B" : "#FF5A5F",
                      }}
                    />
                  </div>
                  <ul className="space-y-1 pt-1 text-[11px] text-[var(--gf-text-sub)] list-disc pl-4">
                    {aiDetector.signals.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                  {aiDetector.ai_likelihood_pct >= 35 && (
                    <button
                      onClick={() => {
                        onSelectTool("humanizer");
                        onRunHumanize();
                      }}
                      className="w-full mt-2 py-1.5 rounded-xl bg-[#027E6F]/15 text-[#027E6F] text-xs font-bold hover:bg-[#027E6F]/25 transition"
                    >
                      Humanize This Draft Now →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TOOL 4: AI REWRITER */}
        {activeTool === "rewriter" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="p-3 rounded-xl gf-surface space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[var(--gf-text)]">AI Model</span>
                <span className="font-mono text-[10px] text-[#027E6F] truncate max-w-[160px]">
                  {health?.cloud_ai?.active_cloud_engine || "Smart Polish v2"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "auto", label: "Auto Cloud" },
                    { id: "browser_neural", label: "Browser Neural T5" },
                    { id: "groq", label: "Groq Llama 3.3 70B" },
                    { id: "gemini", label: "Gemini 2.5 Flash" },
                    { id: "openrouter", label: "OpenRouter 70B" },
                    { id: "fast_polish", label: "Smart Polish v2" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onAiProviderChange(opt.id)}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold border transition ${
                      aiProvider === opt.id
                        ? "border-[#027E6F] bg-[#027E6F]/10 text-[#027E6F]"
                        : "border-[var(--gf-border)] text-[var(--gf-text-sub)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {(aiProvider === "groq" || aiProvider === "gemini" || aiProvider === "openrouter") && (
                <input
                  type="password"
                  value={userApiKey}
                  onChange={(e) => onUserApiKeyChange(e.target.value)}
                  placeholder={`Optional ${aiProvider.toUpperCase()} API key`}
                  className="w-full gf-paper rounded-lg px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-[#027E6F]"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {REWRITE_MODES.map((m) => (
                <button
                  key={m.id}
                  disabled={rewriting || !text.trim()}
                  onClick={() => onRunRewrite(m.id)}
                  className="p-2.5 rounded-xl gf-surface hover:border-[#027E6F] text-left disabled:opacity-40 transition group"
                >
                  <div className="text-xs font-bold text-[var(--gf-text)] group-hover:text-[#027E6F]">{m.label}</div>
                  <div className="text-[10px] text-[var(--gf-text-muted)] mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>

            {rewriting && (
              <div className="p-3.5 rounded-xl gf-surface flex items-center gap-2 text-xs text-[#027E6F] font-semibold">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{browserAiProgress || "Rewriting with Granami AI..."}</span>
              </div>
            )}
            {renderDiffCard()}
          </div>
        )}

        {/* TOOL 5: HUMANIZER */}
        {activeTool === "humanizer" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="p-3.5 rounded-xl gf-surface space-y-2.5">
              <div className="text-xs font-bold text-[var(--gf-text)]">Natural Humanizer</div>
              <p className="text-[11px] text-[var(--gf-text-sub)] leading-relaxed">
                Removes stiff AI phrasing ("delve", "furthermore", "paramount"), varies sentence rhythm, and restores authentic human voice.
              </p>
              <button
                disabled={rewriting || !text.trim()}
                onClick={onRunHumanize}
                className="w-full gf-brand-grad py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                {rewriting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HeartHandshake className="w-3.5 h-3.5" />}
                {rewriting ? "Humanizing..." : "Humanize My Text"}
              </button>
            </div>
            {renderDiffCard()}
          </div>
        )}

        {/* TOOL 6: PARAPHRASER */}
        {activeTool === "paraphraser" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="p-3.5 rounded-xl gf-surface space-y-2">
              <div className="text-xs font-bold text-[var(--gf-text)]">Multi-Style Paraphraser</div>
              <p className="text-[11px] text-[var(--gf-text-sub)]">
                Choose a style below to freshly reword your draft with live diff preview.
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {(["paraphrase", "formal", "concise", "simplify", "casual", "neutral"] as RewriteMode[]).map((m) => (
                  <button
                    key={m}
                    disabled={rewriting || !text.trim()}
                    onClick={() => onRunRewrite(m)}
                    className="py-2 px-2.5 rounded-xl gf-paper hover:border-[#027E6F] text-xs font-bold capitalize text-[var(--gf-text)] hover:text-[#027E6F] disabled:opacity-40 transition"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {rewriting && (
              <div className="p-3.5 rounded-xl gf-surface flex items-center gap-2 text-xs text-[#027E6F] font-semibold">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Paraphrasing...</span>
              </div>
            )}
            {renderDiffCard()}
          </div>
        )}

        {/* TOOL 7: READER REACTIONS */}
        {activeTool === "reactions" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="p-3.5 rounded-xl gf-surface space-y-2.5">
              <div className="text-xs font-bold text-[var(--gf-text)]">Simulated Reader Reactions</div>
              <p className="text-[11px] text-[var(--gf-text-sub)]">
                See how a <strong>{goalAudience}</strong> reader reacts before you hit send or submit.
              </p>
              <button
                disabled={checkingReactions || text.trim().length < 20}
                onClick={onRunReaderReactions}
                className="w-full gf-brand-grad py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                {checkingReactions ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Users className="w-3.5 h-3.5" />}
                {checkingReactions ? "Simulating reader..." : "Get Reader Reactions"}
              </button>
            </div>
            {reactions && (
              <div className="p-3.5 rounded-xl gf-surface space-y-3 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#027E6F]">{reactions.persona}</div>
                  <p className="text-[var(--gf-text)] mt-1 leading-relaxed">{reactions.summary}</p>
                </div>
                {reactions.strengths.length > 0 && (
                  <div>
                    <div className="font-bold text-[#027E6F] mb-1">What works well</div>
                    <ul className="list-disc pl-4 space-y-1 text-[var(--gf-text-sub)]">
                      {reactions.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {reactions.questions.length > 0 && (
                  <div>
                    <div className="font-bold text-[#D97706] mb-1">Reader questions / friction</div>
                    <ul className="list-disc pl-4 space-y-1 text-[var(--gf-text-sub)]">
                      {reactions.questions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TOOL 8: AI GRADER */}
        {activeTool === "grader" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="p-3.5 rounded-xl gf-surface space-y-2.5">
              <div className="text-xs font-bold text-[var(--gf-text)]">AI Essay & Paper Grader</div>
              <p className="text-[11px] text-[var(--gf-text-sub)]">
                Get an instant letter grade (A+ to F) and a 4-dimension rubric evaluation.
              </p>
              <button
                disabled={checkingGrader || text.trim().length < 25}
                onClick={onRunAiGrader}
                className="w-full gf-brand-grad py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                {checkingGrader ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Award className="w-3.5 h-3.5" />}
                {checkingGrader ? "Grading draft..." : "Grade My Draft"}
              </button>
            </div>
            {grader && grader.numeric_score > 0 && (
              <div className="p-3.5 rounded-xl gf-surface space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-[var(--gf-text-muted)]">Estimated Grade</div>
                    <div className="text-3xl font-extrabold text-[#027E6F]">{grader.letter_grade}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-extrabold text-[var(--gf-text)]">{grader.numeric_score}/100</div>
                    <div className="text-[10px] text-[var(--gf-text-muted)]">{grader.engine}</div>
                  </div>
                </div>
                <p className="text-xs text-[var(--gf-text-sub)] leading-relaxed">{grader.feedback}</p>
                <div className="space-y-2 pt-1">
                  {grader.rubric.map((r, i) => (
                    <div key={i} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] font-semibold">
                        <span>{r.name}</span>
                        <span className="font-mono text-[#027E6F]">{r.score}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-black/10 overflow-hidden">
                        <div className="h-full bg-[#19CFA3] rounded-full" style={{ width: `${r.score}%` }} />
                      </div>
                      <div className="text-[10px] text-[var(--gf-text-muted)]">{r.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TOOL 9: CITATIONS & PLAGIARISM CHECKER */}
        {activeTool === "citations" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="p-3.5 rounded-xl gf-surface space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--gf-text)]">
                <BookOpenCheck className="w-4 h-4 text-[#027E6F]" />
                Plagiarism & Citation Finder
              </div>
              <p className="text-[11px] text-[var(--gf-text-sub)] leading-relaxed">
                Double-verifies every citation across <strong>CrossRef + OpenAlex + Europe PMC</strong> to flag fake/broken references, checks text overlap, and generates APA 7, MLA 9 &amp; IEEE citations.
              </p>
              <button
                disabled={checkingOriginality || text.trim().length < 25}
                onClick={onRunOriginality}
                className="w-full gf-brand-grad py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                {checkingOriginality ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Quote className="w-3.5 h-3.5" />}
                {checkingOriginality ? "Verifying across 3 databases..." : "Double-Verify Citations & Plagiarism"}
              </button>
            </div>
            {originality && (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl gf-surface space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] text-[var(--gf-text-muted)]">Originality</div>
                      <div className="text-xl font-extrabold text-[#027E6F]">{originality.originality_score}%</div>
                    </div>
                    <div className="text-right text-[11px] text-[var(--gf-text-sub)]">
                      <div>{originality.checked_sentences} sentences scanned</div>
                      <div>{originality.matches.length} item(s) audited</div>
                    </div>
                  </div>
                  {originality.citation_summary && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[var(--gf-border)] text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded-full bg-[#19CFA3]/20 text-[#027E6F]">
                        ✓✓ {originality.citation_summary.double_verified} Double-Verified
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
                        ✓ {originality.citation_summary.verified} Verified
                      </span>
                      {originality.citation_summary.unverified > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FF5A5F]/15 text-[#FF5A5F]">
                          ⚠ {originality.citation_summary.unverified} Unverified
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {originality.matches.map((m, idx) => (
                  <div key={idx} className="p-3 rounded-xl border border-[var(--gf-border)] gf-surface space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      {m.match_kind === "double_verified" ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#19CFA3]/20 text-[#027E6F]">
                          ✓✓ Double-Verified ({(m.verified_by || []).join(" + ")})
                        </span>
                      ) : m.match_kind === "verified" ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
                          ✓ Verified ({(m.verified_by || []).join(", ")})
                        </span>
                      ) : m.match_kind === "unverified" ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FF5A5F]/15 text-[#FF5A5F]">
                          ⚠ Unverified Reference
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-[#D97706]">{m.similarity_pct}% text overlap</span>
                      )}
                      {m.url && (
                        <a href={m.url} target="_blank" rel="noreferrer" className="text-[10px] font-semibold text-[#027E6F] hover:underline">
                          Verify Source →
                        </a>
                      )}
                    </div>
                    <div className="text-[10px] text-[var(--gf-text-muted)]">{m.sentence}</div>
                    <div className="text-xs font-semibold text-[var(--gf-text)]">{m.source_title}</div>
                    {m.citations.apa && (
                      <div className="space-y-1.5 pt-1 border-t border-[var(--gf-border)]">
                        {(["apa", "mla", "ieee"] as const).map((style) => {
                          const key = `${idx}_${style}`;
                          return (
                            <div key={style} className="flex items-start justify-between gap-1.5 text-[10px]">
                              <span className="text-[var(--gf-text-sub)] leading-snug">
                                <strong className="uppercase text-[#027E6F] mr-1">{style}:</strong>
                                {m.citations[style]}
                              </span>
                              <button
                                onClick={() => copyCitation(key, m.citations[style])}
                                className="p-1 rounded hover:bg-[#027E6F]/10 text-[var(--gf-text-muted)] hover:text-[#027E6F] shrink-0"
                              >
                                {copiedKey === key ? <Check className="w-3 h-3 text-[#19CFA3]" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TOOL 10: TONE & WORD COUNT */}
        {activeTool === "tone" && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
            <div className="p-3.5 rounded-xl gf-surface space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--gf-text)]">AI Tone Radar</span>
                <span className="text-[10px] font-mono text-[var(--gf-text-muted)]">{toneEngine}</span>
              </div>
              {tones.map((t, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--gf-text)]">{t.label}</span>
                    <span className="font-mono text-[11px] text-[var(--gf-text-sub)]">{t.score}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${t.score}%`, backgroundColor: t.color }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="p-3.5 rounded-xl gf-surface space-y-2.5">
              <div className="text-xs font-bold text-[var(--gf-text)]">Word Count & Readability</div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded-lg gf-paper">
                  <div className="text-[10px] text-[var(--gf-text-muted)]">Words / Chars</div>
                  <div className="text-sm font-extrabold text-[var(--gf-text)]">{stats.word_count} / {stats.char_count}</div>
                </div>
                <div className="p-2 rounded-lg gf-paper">
                  <div className="text-[10px] text-[var(--gf-text-muted)]">Unique Vocab</div>
                  <div className="text-sm font-extrabold text-[#027E6F]">{stats.unique_word_pct}%</div>
                </div>
                <div className="p-2 rounded-lg gf-paper">
                  <div className="text-[10px] text-[var(--gf-text-muted)]">Flesch Ease</div>
                  <div className="text-sm font-extrabold text-[#2DA58A]">{stats.flesch_reading_ease}</div>
                </div>
                <div className="p-2 rounded-lg gf-paper">
                  <div className="text-[10px] text-[var(--gf-text-muted)]">Grade Level</div>
                  <div className="text-sm font-extrabold text-[var(--gf-text)]">Grade {stats.grade_level}</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* VERTICAL GRANAMI AI TOOL RAIL (Grammarly-inspired right rail, 100% Free!) */}
      <nav className="w-[54px] gf-paper rounded-2xl py-2 flex flex-col items-center gap-1 overflow-y-auto shrink-0 shadow-sm">
        {TOOL_RAIL.map((item) => {
          const Icon = item.icon;
          const active = activeTool === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTool(item.id)}
              title={item.label}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition relative group ${
                active
                  ? "gf-brand-grad text-white shadow-md"
                  : "text-[var(--gf-text-sub)] hover:bg-[#027E6F]/10 hover:text-[#027E6F]"
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.id === "proofread" && issues.length > 0 && !active && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF5A5F] text-white text-[9px] font-bold flex items-center justify-center">
                  {issues.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
