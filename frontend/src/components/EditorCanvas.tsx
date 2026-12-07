import React, { useMemo, useRef } from "react";
import { Check, Clock, Copy, FileText, Mail, Maximize2, Minimize2, Sparkles, Type, Upload } from "lucide-react";
import type { TextStats, WritingIssue } from "../types";

interface Props {
  title: string;
  text: string;
  issues: WritingIssue[];
  activeIssueId: string | null;
  stats: TextStats;
  zenMode: boolean;
  onTitleChange: (title: string) => void;
  onTextChange: (text: string) => void;
  onSelectIssue: (issue: WritingIssue | null) => void;
  onApplyIssue: (issue: WritingIssue, replacement: string) => void;
  onToggleZen: () => void;
  onQuickAiFixAll: () => void;
  onUploadDocumentFile: (file: File) => void;
  onQuickPrompt: (prompt: string) => void;
  onOpenChat: () => void;
  rewriting: boolean;
}

export const EditorCanvas: React.FC<Props> = ({
  title,
  text,
  issues,
  activeIssueId,
  stats,
  zenMode,
  onTitleChange,
  onTextChange,
  onSelectIssue,
  onApplyIssue,
  onToggleZen,
  onQuickAiFixAll,
  onUploadDocumentFile,
  onQuickPrompt,
  onOpenChat,
  rewriting,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = React.useState(false);

  const syncScroll = () => {
    if (textareaRef.current && backdropRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const segments = useMemo(() => {
    if (!text) return [];
    const sorted = [...issues]
      .filter((i) => i.offset >= 0 && i.length > 0 && i.offset + i.length <= text.length)
      .sort((a, b) => a.offset - b.offset || b.length - a.length);

    const out: { text: string; issue?: WritingIssue }[] = [];
    let cursor = 0;
    for (const iss of sorted) {
      if (iss.offset < cursor) continue;
      if (iss.offset > cursor) {
        out.push({ text: text.slice(cursor, iss.offset) });
      }
      out.push({ text: text.slice(iss.offset, iss.offset + iss.length), issue: iss });
      cursor = iss.offset + iss.length;
    }
    if (cursor < text.length) {
      out.push({ text: text.slice(cursor) });
    }
    return out;
  }, [text, issues]);

  const handleCaretCheck = () => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart;
    const hit = issues.find((i) => pos >= i.offset && pos <= i.offset + i.length);
    if (hit) onSelectIssue(hit);
  };

  const activeIssue = issues.find((i) => i.id === activeIssueId) || null;

  const copyAll = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const formatDuration = (sec: number) => {
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  };

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-0 gf-paper rounded-2xl overflow-hidden shadow-sm">
      {/* Paper Top Bar */}
      <div className="px-6 py-3 border-b border-[var(--gf-border)] flex items-center justify-between gap-3">
        <input
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Untitled Document"
          className="flex-1 min-w-0 bg-transparent text-lg font-bold tracking-tight text-[var(--gf-text)] placeholder:text-[var(--gf-text-muted)] focus:outline-none"
        />
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            disabled={!text.trim() || rewriting}
            onClick={onQuickAiFixAll}
            className="gf-brand-grad px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:opacity-95 disabled:opacity-40 transition"
            title="Polish the full document with GramaCheck AI"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {rewriting ? "Polishing..." : "AI Polish"}
          </button>
          <button
            onClick={copyAll}
            className="p-1.5 rounded-full gf-surface text-[var(--gf-text-sub)] hover:text-[#027E6F] transition"
            title="Copy clean text"
          >
            {copied ? <Check className="w-4 h-4 text-[#19CFA3]" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            onClick={onToggleZen}
            className="p-1.5 rounded-full gf-surface text-[var(--gf-text-sub)] hover:text-[#027E6F] transition"
            title={zenMode ? "Exit Focus Mode" : "Focus Zen Mode"}
          >
            {zenMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Quick-Fix Floating Banner */}
      {activeIssue && (
        <div className="mx-6 mt-3 px-3.5 py-2.5 rounded-xl gf-surface border-[#027E6F]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  activeIssue.pillar === "correctness"
                    ? "var(--gf-error)"
                    : activeIssue.pillar === "clarity"
                    ? "var(--gf-clarity)"
                    : activeIssue.pillar === "engagement"
                    ? "var(--gf-engagement)"
                    : "var(--gf-delivery)",
              }}
            />
            <span className="font-semibold text-[var(--gf-text)]">{activeIssue.title}:</span>
            <span className="text-[var(--gf-text-sub)] truncate">{activeIssue.message}</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {activeIssue.replacements.slice(0, 3).map((rep, idx) => (
              <button
                key={idx}
                onClick={() => onApplyIssue(activeIssue, rep)}
                className="px-2.5 py-1 rounded-full bg-[#027E6F] hover:bg-[#2DA58A] text-white font-semibold text-[11px] transition"
              >
                {rep === "" ? "Delete" : rep}
              </button>
            ))}
            <button
              onClick={() => onSelectIssue(null)}
              className="px-2 py-1 rounded-full text-[11px] text-[var(--gf-text-muted)] hover:text-[var(--gf-text)]"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Synchronized Underlined Rich Writing Canvas */}
      <div className="flex-1 relative min-h-0 overflow-hidden">
        <div
          ref={backdropRef}
          aria-hidden="true"
          className="absolute inset-0 px-8 py-6 overflow-y-auto whitespace-pre-wrap break-words pointer-events-none select-none font-serif text-[17px] leading-[1.85] text-transparent"
        >
          {segments.map((seg, i) =>
            seg.issue ? (
              <mark
                key={i}
                className={`text-transparent gf-hl-${seg.issue.pillar} ${
                  seg.issue.id === activeIssueId ? "gf-hl-active" : ""
                }`}
              >
                {seg.text}
              </mark>
            ) : (
              <span key={i}>{seg.text}</span>
            )
          )}
          {"\n"}
        </div>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          onScroll={syncScroll}
          onClick={handleCaretCheck}
          onKeyUp={handleCaretCheck}
          spellCheck={false}
          placeholder="Start typing, upload a .docx/.pdf below, or ask GramaCheck AI to draft an email or essay..."
          className="absolute inset-0 w-full h-full px-8 py-6 bg-transparent resize-none focus:outline-none font-serif text-[17px] leading-[1.85] text-[var(--gf-text)] caret-[#027E6F] placeholder:text-[var(--gf-text-muted)]"
        />
      </div>

      {/* Quick-Action Pill Dock (Upload | Draft an email | Write an essay | Ask GramaCheck) */}
      <div className="px-6 py-2 border-t border-[var(--gf-border)] flex items-center justify-center gap-2 flex-wrap bg-[var(--gf-paper)]">
        <label className="px-3 py-1.5 rounded-full gf-surface hover:border-[#027E6F] text-xs font-semibold text-[var(--gf-text-sub)] hover:text-[#027E6F] flex items-center gap-1.5 cursor-pointer transition">
          <Upload className="w-3.5 h-3.5 text-[#027E6F]" />
          Upload (.docx / .pdf)
          <input
            type="file"
            accept=".docx,.pdf,.txt,.md,.rtf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadDocumentFile(f);
              e.target.value = "";
            }}
          />
        </label>
        <button
          onClick={() => onQuickPrompt("Draft a clear, professional follow-up email")}
          className="px-3 py-1.5 rounded-full bg-[#19CFA3]/15 hover:bg-[#19CFA3]/25 text-[#027E6F] dark:text-[#19CFA3] text-xs font-semibold flex items-center gap-1.5 transition"
        >
          <Mail className="w-3.5 h-3.5" />
          Draft an email
        </button>
        <button
          onClick={() => onQuickPrompt("Write a structured academic essay outline with introduction, body, and conclusion")}
          className="px-3 py-1.5 rounded-full bg-[#19CFA3]/15 hover:bg-[#19CFA3]/25 text-[#027E6F] dark:text-[#19CFA3] text-xs font-semibold flex items-center gap-1.5 transition"
        >
          <FileText className="w-3.5 h-3.5" />
          Write an essay
        </button>
        <button
          onClick={onOpenChat}
          className="px-3 py-1.5 rounded-full gf-surface hover:border-[#027E6F] text-xs font-semibold text-[var(--gf-text)] flex items-center gap-1.5 transition"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#027E6F]" />
          Ask GramaCheck AI
        </button>
      </div>

      {/* Bottom Writing Telemetry Bar */}
      <div className="px-6 py-2 border-t border-[var(--gf-border)] gf-surface flex items-center justify-between text-[11px] text-[var(--gf-text-sub)] gap-4 overflow-x-auto">
        <div className="flex items-center gap-4 shrink-0">
          <span className="flex items-center gap-1 font-medium">
            <Type className="w-3.5 h-3.5 text-[#027E6F]" />
            <strong>{stats.word_count}</strong> words
          </span>
          <span>
            <strong>{stats.char_count}</strong> chars
          </span>
          <span>
            <strong>{stats.sentence_count}</strong> sentences
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#2DA58A]" />
            Read: <strong>{formatDuration(stats.reading_time_sec)}</strong>
          </span>
          <span>
            Readability: <strong className="text-[#027E6F]">{stats.flesch_reading_ease}</strong>
          </span>
          <span>
            Grade: <strong>{stats.grade_level}</strong>
          </span>
        </div>
      </div>
    </main>
  );
};
