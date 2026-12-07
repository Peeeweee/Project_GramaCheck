import React, { useEffect, useMemo, useRef, useState } from "react";
import { Cpu, Globe, Moon, PanelLeft, Sparkles, Sun, Zap } from "lucide-react";
import { api } from "./api";
import { AssistantPanel } from "./components/AssistantPanel";
import { DocumentSidebar } from "./components/DocumentSidebar";
import { EditorCanvas } from "./components/EditorCanvas";
import { runBrowserNeuralRewrite } from "./engines/browserAi";
import { runHarperLint } from "./engines/harperEngine";
import {
  createStarterDocument,
  deleteDocument,
  listDocuments,
  loadGlossary,
  loadTheme,
  saveDocument,
  saveGlossary,
  saveTheme,
} from "./storage/docStore";
import type {
  AiDetectorReport,
  AiGraderReport,
  AiProvider,
  HealthResponse,
  LocalDocument,
  OriginalityReport,
  ReaderReactionsReport,
  RewriteMode,
  TextStats,
  ToneItem,
  ToolPanelId,
  WritingIssue,
  WritingScores,
} from "./types";

const EMPTY_STATS: TextStats = {
  word_count: 0,
  char_count: 0,
  sentence_count: 0,
  paragraph_count: 0,
  avg_word_length: 0,
  avg_sentence_length: 0,
  flesch_reading_ease: 100,
  grade_level: 0,
  reading_time_sec: 0,
  speaking_time_sec: 0,
  unique_word_pct: 0,
  repetitive_words: [],
};

const EMPTY_SCORES: WritingScores = {
  overall: 100,
  correctness: 100,
  clarity: 100,
  engagement: 100,
  delivery: 100,
};

function mergeIssues(harper: WritingIssue[], backend: WritingIssue[], dismissed: Set<string>): WritingIssue[] {
  const all = [...harper, ...backend].filter((i) => !dismissed.has(`${i.offset}_${i.length}_${i.original}`));
  all.sort((a, b) => a.offset - b.offset || (a.source === "Harper WASM" ? -1 : 1));
  const out: WritingIssue[] = [];
  for (const iss of all) {
    const overlaps = out.some(
      (ex) => Math.max(ex.offset, iss.offset) < Math.min(ex.offset + ex.length, iss.offset + iss.length)
    );
    if (!overlaps) out.push(iss);
  }
  return out;
}

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => loadTheme());
  const [allDocuments, setAllDocuments] = useState<LocalDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>("");
  const [glossary, setGlossary] = useState<string[]>(() => loadGlossary());
  const [language, setLanguage] = useState("en-US");
  const [showSidebar, setShowSidebar] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1120 : true
  );
  const [zenMode, setZenMode] = useState(false);
  const [activeTool, setActiveTool] = useState<ToolPanelId>("proofread");
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [harperIssues, setHarperIssues] = useState<WritingIssue[]>([]);
  const [backendIssues, setBackendIssues] = useState<WritingIssue[]>([]);
  const [aiReviewIssues, setAiReviewIssues] = useState<WritingIssue[]>([]);
  const [deepReviewing, setDeepReviewing] = useState(false);
  const [browserAiProgress, setBrowserAiProgress] = useState<string | null>(null);
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(new Set());
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);

  const [stats, setStats] = useState<TextStats>(EMPTY_STATS);
  const [scores, setScores] = useState<WritingScores>(EMPTY_SCORES);
  const [tones, setTones] = useState<ToneItem[]>([]);
  const [toneEngine, setToneEngine] = useState("Ready");
  const [health, setHealth] = useState<HealthResponse | null>(null);

  const [aiProvider, setAiProvider] = useState<AiProvider>("auto");
  const [userApiKey, setUserApiKey] = useState<string>(() => {
    try {
      return (
        window.localStorage.getItem("gramacheck_user_api_key_v1") ||
        window.localStorage.getItem("granami_user_api_key_v1") ||
        ""
      );
    } catch {
      return "";
    }
  });
  const [ollamaModel, setOllamaModel] = useState("qwen2.5:7b");
  const [rewrittenText, setRewrittenText] = useState<string | null>(null);
  const [rewriteEngine, setRewriteEngine] = useState<string | null>(null);
  const [rewriting, setRewriting] = useState(false);

  const [originality, setOriginality] = useState<OriginalityReport | null>(null);
  const [checkingOriginality, setCheckingOriginality] = useState(false);
  const [aiDetector, setAiDetector] = useState<AiDetectorReport | null>(null);
  const [checkingDetector, setCheckingDetector] = useState(false);
  const [reactions, setReactions] = useState<ReaderReactionsReport | null>(null);
  const [checkingReactions, setCheckingReactions] = useState(false);
  const [grader, setGrader] = useState<AiGraderReport | null>(null);
  const [checkingGrader, setCheckingGrader] = useState(false);
  const [chatMessages, setChatMessages] = useState<
    { role: "user" | "assistant"; content: string; insertable?: boolean; engine?: string }[]
  >([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const backendTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    (async () => {
      let docs = await listDocuments();
      if (docs.filter((d) => !d.trashedAt).length === 0) {
        const starter = createStarterDocument();
        await saveDocument(starter);
        docs = [starter, ...docs];
      }
      setAllDocuments(docs);
      const firstActive = docs.find((d) => !d.trashedAt) || docs[0];
      setActiveDocId(firstActive.id);

      try {
        const h = await api.health();
        setHealth(h);
        if (h.ollama_models?.length) setOllamaModel(h.ollama_models[0]);
      } catch {}
    })();
  }, []);

  const documents = useMemo(() => allDocuments.filter((d) => !d.trashedAt), [allDocuments]);
  const trashedDocuments = useMemo(() => allDocuments.filter((d) => Boolean(d.trashedAt)), [allDocuments]);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) || documents[0] || createStarterDocument(),
    [documents, activeDocId]
  );

  const updateActiveDoc = (patch: Partial<LocalDocument>) => {
    const updated: LocalDocument = {
      ...activeDoc,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setAllDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveDocument(updated).catch(() => {});
    }, 350);
  };

  // Tier 1: Instant Harper WASM check (<10ms)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const hIssues = await runHarperLint(activeDoc.text, glossary);
      if (!cancelled) setHarperIssues(hIssues);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDoc.text, glossary]);

  // Instant client-side stats so editor footer NEVER displays 0 words on initial load!
  useEffect(() => {
    const clean = activeDoc.text.trim();
    const words = clean.match(/\b[A-Za-z0-9'-]+\b/g) || [];
    const sents = clean ? clean.split(/[.!?]+(?:\s+|$)/).filter((s) => s.trim().length > 1).length : 0;
    setStats((prev) => ({
      ...prev,
      word_count: words.length,
      char_count: clean.length,
      sentence_count: Math.max(words.length ? 1 : 0, sents),
      reading_time_sec: Math.ceil((words.length / 238) * 60),
    }));
  }, [activeDoc.text]);

  // Tier 2: Debounced Backend Analysis
  useEffect(() => {
    if (backendTimerRef.current) window.clearTimeout(backendTimerRef.current);
    backendTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await api.analyze(activeDoc.text, language, true, glossary, activeDoc.goalAudience);
        setBackendIssues(res.issues);
        setStats(res.stats);
        setScores(res.scores);
        setTones(res.tone.tones);
        setToneEngine(res.tone.engine);
      } catch {
        const words = activeDoc.text.trim() ? activeDoc.text.trim().split(/\s+/).length : 0;
        setStats({ ...EMPTY_STATS, word_count: words, char_count: activeDoc.text.length });
      }
    }, 500);
    return () => {
      if (backendTimerRef.current) window.clearTimeout(backendTimerRef.current);
    };
  }, [activeDoc.text, language, glossary]);

  const mergedIssues = useMemo(
    () => mergeIssues([...aiReviewIssues, ...harperIssues], backendIssues, dismissedKeys),
    [aiReviewIssues, harperIssues, backendIssues, dismissedKeys]
  );

  const handleApplyIssue = (issue: WritingIssue, replacement: string) => {
    const before = activeDoc.text.slice(0, issue.offset);
    const after = activeDoc.text.slice(issue.offset + issue.length);
    updateActiveDoc({ text: before + replacement + after });
    setActiveIssueId(null);
  };

  const handleDismissIssue = (issueId: string) => {
    const found = mergedIssues.find((i) => i.id === issueId);
    if (found) {
      setDismissedKeys((prev) => new Set(prev).add(`${found.offset}_${found.length}_${found.original}`));
    }
    if (activeIssueId === issueId) setActiveIssueId(null);
  };

  const handleAddGlossaryTerm = (term: string) => {
    const next = Array.from(new Set([...glossary, term]));
    setGlossary(next);
    saveGlossary(next);
    notify(`Added "${term}" to GramaCheck Terms`);
  };

  const handleRemoveGlossaryTerm = (term: string) => {
    const next = glossary.filter((g) => g !== term);
    setGlossary(next);
    saveGlossary(next);
  };

  const handleCreateDoc = async () => {
    const now = new Date().toISOString();
    const doc: LocalDocument = {
      id: `doc_${Date.now()}`,
      title: `Untitled Document ${documents.length + 1}`,
      text: "",
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      goalAudience: "general",
      goalFormality: "neutral",
      versions: [],
    };
    await saveDocument(doc);
    setAllDocuments((prev) => [doc, ...prev]);
    setActiveDocId(doc.id);
    setRewrittenText(null);
    setOriginality(null);
    setAiDetector(null);
    setGrader(null);
    setReactions(null);
  };

  const handleTrashDoc = async (id: string) => {
    const target = allDocuments.find((d) => d.id === id);
    if (!target) return;
    const trashed = { ...target, trashedAt: new Date().toISOString() };
    await saveDocument(trashed);
    const nextAll = allDocuments.map((d) => (d.id === id ? trashed : d));
    const remaining = nextAll.filter((d) => !d.trashedAt);
    if (remaining.length === 0) {
      const fresh = createStarterDocument();
      await saveDocument(fresh);
      setAllDocuments([fresh, ...nextAll]);
      setActiveDocId(fresh.id);
    } else {
      setAllDocuments(nextAll);
      if (activeDocId === id) setActiveDocId(remaining[0].id);
    }
    notify("Moved to Trash (restore anytime)");
  };

  const handleRestoreDoc = async (id: string) => {
    const target = allDocuments.find((d) => d.id === id);
    if (!target) return;
    const restored = { ...target, trashedAt: null, updatedAt: new Date().toISOString() };
    await saveDocument(restored);
    setAllDocuments((prev) => prev.map((d) => (d.id === id ? restored : d)));
    setActiveDocId(restored.id);
    notify(`Restored "${restored.title}"`);
  };

  const handlePermanentDeleteDoc = async (id: string) => {
    await deleteDocument(id);
    setAllDocuments((prev) => prev.filter((d) => d.id !== id));
    notify("Permanently deleted");
  };

  const handleUploadDocumentFile = async (file: File) => {
    setUploadingDoc(true);
    try {
      const extracted = await api.uploadDocument(file);
      const now = new Date().toISOString();
      const doc: LocalDocument = {
        id: `doc_${Date.now()}`,
        title: extracted.title || file.name,
        text: extracted.text || "",
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
        goalAudience: "general",
        goalFormality: "neutral",
        versions: [],
      };
      await saveDocument(doc);
      setAllDocuments((prev) => [doc, ...prev]);
      setActiveDocId(doc.id);
      notify(`Uploaded "${doc.title}" (${doc.text.split(/\s+/).filter(Boolean).length} words)`);
    } catch (e) {
      notify(`Upload failed: ${String(e)}`);
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSaveSnapshot = () => {
    const wc = activeDoc.text.trim() ? activeDoc.text.trim().split(/\s+/).length : 0;
    const snap = { savedAt: new Date().toISOString(), wordCount: wc, text: activeDoc.text };
    updateActiveDoc({ versions: [snap, ...activeDoc.versions].slice(0, 20) });
    notify("Version snapshot saved");
  };

  const handleRunRewrite = async (mode: RewriteMode) => {
    if (!activeDoc.text.trim()) return;
    setRewriting(true);
    setBrowserAiProgress(null);
    try {
      if (aiProvider === "browser_neural") {
        const res = await runBrowserNeuralRewrite(activeDoc.text, mode, (_pct, status) =>
          setBrowserAiProgress(status)
        );
        setRewrittenText(res.rewritten);
        setRewriteEngine(res.engine);
        notify(`Rewrite ready (${res.engine})`);
      } else {
        const res = await api.rewrite(
          activeDoc.text,
          mode,
          aiProvider,
          ollamaModel,
          userApiKey || undefined,
          glossary,
          activeDoc.goalAudience,
          activeDoc.goalFormality
        );
        setRewrittenText(res.rewritten);
        setRewriteEngine(res.engine);
        notify(`Rewrite ready (${res.engine})`);
      }
    } catch (e) {
      notify(`AI Rewrite error: ${String(e)}`);
    } finally {
      setRewriting(false);
      setBrowserAiProgress(null);
    }
  };

  const handleRunHumanize = async () => {
    if (!activeDoc.text.trim()) return;
    setRewriting(true);
    try {
      const res = await api.humanize(activeDoc.text, aiProvider === "browser_neural" ? "auto" : aiProvider, userApiKey || undefined);
      setRewrittenText(res.rewritten);
      setRewriteEngine(res.engine);
      notify(`Humanized (${res.engine})`);
    } catch (e) {
      notify(`Humanizer error: ${String(e)}`);
    } finally {
      setRewriting(false);
    }
  };

  const handleRunDeepAiReview = async () => {
    if (activeDoc.text.trim().length < 15) return;
    setDeepReviewing(true);
    try {
      const p = aiProvider === "browser_neural" || aiProvider === "fast_polish" ? "auto" : aiProvider;
      const res = await api.deepAiReview(activeDoc.text, p, userApiKey || undefined, activeDoc.goalAudience, activeDoc.goalFormality);
      setAiReviewIssues(res.issues || []);
      notify(res.issues?.length ? `Deep AI Review found ${res.issues.length} improvement(s)` : res.engine);
    } catch (e) {
      notify(`Deep AI Review: ${String(e)}`);
    } finally {
      setDeepReviewing(false);
    }
  };

  const handleRunOriginality = async () => {
    setCheckingOriginality(true);
    try {
      const rep = await api.originality(activeDoc.text);
      setOriginality(rep);
      notify(`Originality: ${rep.originality_score}%`);
    } catch (e) {
      notify(`Originality check failed: ${String(e)}`);
    } finally {
      setCheckingOriginality(false);
    }
  };

  const handleRunAiDetector = async () => {
    setCheckingDetector(true);
    try {
      const rep = await api.aiDetector(activeDoc.text);
      setAiDetector(rep);
      notify(`AI Detector: ${rep.ai_likelihood_pct}% (${rep.verdict})`);
    } catch (e) {
      notify(`AI Detector failed: ${String(e)}`);
    } finally {
      setCheckingDetector(false);
    }
  };

  const handleRunReaderReactions = async () => {
    setCheckingReactions(true);
    try {
      const p = aiProvider === "browser_neural" ? "auto" : aiProvider;
      const rep = await api.readerReactions(activeDoc.text, activeDoc.goalAudience, p, userApiKey || undefined);
      setReactions(rep);
    } catch (e) {
      notify(`Reader Reactions failed: ${String(e)}`);
    } finally {
      setCheckingReactions(false);
    }
  };

  const handleRunAiGrader = async () => {
    setCheckingGrader(true);
    try {
      const p = aiProvider === "browser_neural" ? "auto" : aiProvider;
      const rep = await api.aiGrader(activeDoc.text, activeDoc.goalAudience, p, userApiKey || undefined);
      setGrader(rep);
      notify(`Graded: ${rep.letter_grade} (${rep.numeric_score}/100)`);
    } catch (e) {
      notify(`AI Grader failed: ${String(e)}`);
    } finally {
      setCheckingGrader(false);
    }
  };

  const handleSendChat = async (prompt: string) => {
    setActiveTool("chat");
    setChatMessages((prev) => [...prev, { role: "user", content: prompt }]);
    setChatLoading(true);
    try {
      const p = aiProvider === "browser_neural" ? "auto" : aiProvider;
      const res = await api.aiChat(prompt, activeDoc.text, p, userApiKey || undefined);
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.reply, insertable: res.insertable, engine: res.engine },
      ]);
    } catch (e) {
      setChatMessages((prev) => [...prev, { role: "assistant", content: `Error: ${String(e)}` }]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleExport = async (format: "docx" | "md" | "txt" | "html") => {
    try {
      await api.exportDocument(activeDoc.title, activeDoc.text, format);
      notify(`Exported ${activeDoc.title}.${format}`);
    } catch (e) {
      notify(`Export failed: ${String(e)}`);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col p-2.5 gap-2.5 overflow-hidden">
      {/* GramaCheck Brand Header */}
      <header className="h-12 px-4 gf-paper rounded-2xl flex items-center justify-between gap-3 shrink-0 shadow-sm">
        <div className="flex items-center gap-2.5">
          {!zenMode && (
            <button
              onClick={() => setShowSidebar((v) => !v)}
              className="p-1.5 rounded-xl gf-surface text-[var(--gf-text-sub)] hover:text-[#027E6F] transition"
              title="Toggle Docs, History, Terms & Trash"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}
          <img src="/favicon.svg" alt="GramaCheck" className="w-7 h-7 rounded-xl shadow-sm" />
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-sm tracking-tight text-[var(--gf-text)]">GramaCheck</span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#027E6F]/10 text-[#027E6F] text-[10px] font-bold">
              <Zap className="w-2.5 h-2.5" />
              All Pro Tools Free • Zero Login
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full gf-surface text-xs text-[var(--gf-text-sub)]">
            <Globe className="w-3.5 h-3.5 text-[#027E6F]" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="bg-transparent focus:outline-none text-xs font-medium text-[var(--gf-text)]"
            >
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="es">Spanish</option>
              <option value="fr">French</option>
              <option value="de-DE">German</option>
              <option value="auto">Auto-Detect</option>
            </select>
          </label>

          <span className="hidden lg:flex items-center gap-1.5 px-3 py-1 rounded-full gf-surface text-[11px] font-semibold text-[#027E6F]">
            <Cpu className="w-3.5 h-3.5" />
            <span>{health?.cloud_ai?.active_cloud_engine || "Harper WASM + Cloud AI"}</span>
          </span>

          <button
            onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            className="p-1.5 rounded-full gf-surface text-[var(--gf-text-sub)] hover:text-[#027E6F] transition"
            title="Toggle Light / Deep Emerald Dark Mode"
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#19CFA3]" />}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex gap-2.5 min-h-0">
        {showSidebar && !zenMode && (
          <DocumentSidebar
            documents={documents}
            trashedDocuments={trashedDocuments}
            activeDoc={activeDoc}
            glossary={glossary}
            uploadingDoc={uploadingDoc}
            onSelectDoc={(id) => {
              setActiveDocId(id);
              setRewrittenText(null);
              setOriginality(null);
              setAiDetector(null);
              setGrader(null);
              setReactions(null);
              setActiveIssueId(null);
            }}
            onCreateDoc={handleCreateDoc}
            onTrashDoc={handleTrashDoc}
            onRestoreDoc={handleRestoreDoc}
            onPermanentDeleteDoc={handlePermanentDeleteDoc}
            onUploadDocumentFile={handleUploadDocumentFile}
            onSaveSnapshot={handleSaveSnapshot}
            onRestoreVersion={(t) => {
              updateActiveDoc({ text: t });
              notify("Restored version snapshot");
            }}
            onAddGlossaryTerm={handleAddGlossaryTerm}
            onRemoveGlossaryTerm={handleRemoveGlossaryTerm}
            onExport={handleExport}
          />
        )}

        <EditorCanvas
          title={activeDoc.title}
          text={activeDoc.text}
          issues={mergedIssues}
          activeIssueId={activeIssueId}
          stats={stats}
          zenMode={zenMode}
          onTitleChange={(title) => updateActiveDoc({ title })}
          onTextChange={(text) => {
            updateActiveDoc({ text });
            if (rewrittenText) setRewrittenText(null);
          }}
          onSelectIssue={(iss) => setActiveIssueId(iss ? iss.id : null)}
          onApplyIssue={handleApplyIssue}
          onToggleZen={() => setZenMode((z) => !z)}
          onQuickAiFixAll={() => {
            setActiveTool("rewriter");
            handleRunRewrite("grammar");
          }}
          onUploadDocumentFile={handleUploadDocumentFile}
          onQuickPrompt={handleSendChat}
          onOpenChat={() => setActiveTool("chat")}
          rewriting={rewriting}
        />

        {!zenMode && (
          <AssistantPanel
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            text={activeDoc.text}
            issues={mergedIssues}
            activeIssueId={activeIssueId}
            scores={scores}
            stats={stats}
            tones={tones}
            toneEngine={toneEngine}
            health={health}
            rewrittenText={rewrittenText}
            rewriteEngine={rewriteEngine}
            rewriting={rewriting}
            originality={originality}
            checkingOriginality={checkingOriginality}
            aiDetector={aiDetector}
            checkingDetector={checkingDetector}
            reactions={reactions}
            checkingReactions={checkingReactions}
            grader={grader}
            checkingGrader={checkingGrader}
            chatMessages={chatMessages}
            chatLoading={chatLoading}
            aiProvider={aiProvider}
            userApiKey={userApiKey}
            ollamaModel={ollamaModel}
            goalAudience={activeDoc.goalAudience}
            goalFormality={activeDoc.goalFormality}
            deepReviewing={deepReviewing}
            browserAiProgress={browserAiProgress}
            onAiProviderChange={setAiProvider}
            onUserApiKeyChange={(k) => {
              setUserApiKey(k);
              try {
                window.localStorage.setItem("gramacheck_user_api_key_v1", k);
              } catch {}
            }}
            onOllamaModelChange={setOllamaModel}
            onGoalChange={(goalAudience, goalFormality) => updateActiveDoc({ goalAudience, goalFormality })}
            onRunDeepAiReview={handleRunDeepAiReview}
            onSelectIssue={(iss) => {
              setActiveTool("proofread");
              setActiveIssueId(iss.id);
            }}
            onApplyIssue={handleApplyIssue}
            onDismissIssue={handleDismissIssue}
            onAddGlossaryTerm={handleAddGlossaryTerm}
            onRunRewrite={handleRunRewrite}
            onRunHumanize={handleRunHumanize}
            onAcceptRewrite={(next) => {
              handleSaveSnapshot();
              updateActiveDoc({ text: next });
              setRewrittenText(null);
              notify("Applied changes (previous draft saved in History!)");
            }}
            onDiscardRewrite={() => setRewrittenText(null)}
            onRunOriginality={handleRunOriginality}
            onRunAiDetector={handleRunAiDetector}
            onRunReaderReactions={handleRunReaderReactions}
            onRunAiGrader={handleRunAiGrader}
            onSendChat={handleSendChat}
            onInsertChatText={(txt) => {
              const sep = activeDoc.text.trim() ? "\n\n" : "";
              updateActiveDoc({ text: activeDoc.text + sep + txt });
              notify("Inserted into document");
            }}
          />
        )}
      </div>

      {toast && (
        <div className="fixed top-16 right-16 z-50 px-4 py-2 rounded-full bg-[#027E6F] text-white text-xs font-semibold shadow-xl flex items-center gap-2 max-w-md">
          <Sparkles className="w-3.5 h-3.5 text-[#19CFA3] shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}
    </div>
  );
}
