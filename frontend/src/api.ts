import type {
  AiDetectorReport,
  AiGraderReport,
  AiProvider,
  HealthResponse,
  OriginalityReport,
  ReaderReactionsReport,
  RewriteMode,
  TextStats,
  ToneItem,
  WritingIssue,
  WritingScores,
} from "./types";

const BASE = "/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(txt || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => req<HealthResponse>("/health"),

  warmupModels: () =>
    req<{ coedit: HealthResponse["coedit"]; tone: HealthResponse["tone"] }>("/models/warmup", {
      method: "POST",
    }),

  analyze: (text: string, language = "en-US", use_languagetool = true, glossary: string[] = [], audience = "general") =>
    req<{
      issues: WritingIssue[];
      stats: TextStats;
      scores: WritingScores;
      tone: { tones: ToneItem[]; engine: string };
    }>("/analyze", {
      method: "POST",
      body: JSON.stringify({ text, language, use_languagetool, glossary, audience }),
    }),

  rewrite: (
    text: string,
    mode: RewriteMode,
    provider: AiProvider = "auto",
    ollama_model?: string,
    user_api_key?: string,
    glossary: string[] = [],
    audience = "general",
    formality = "neutral"
  ) =>
    req<{ rewritten: string; engine: string; mode: string }>("/rewrite", {
      method: "POST",
      body: JSON.stringify({ text, mode, provider, ollama_model, user_api_key, glossary, audience, formality }),
    }),

  deepAiReview: (
    text: string,
    provider: AiProvider = "auto",
    user_api_key?: string,
    audience = "general",
    formality = "neutral"
  ) =>
    req<{ issues: WritingIssue[]; engine: string }>("/ai-review", {
      method: "POST",
      body: JSON.stringify({ text, provider, user_api_key, audience, formality }),
    }),

  originality: (text: string) =>
    req<OriginalityReport>("/originality", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  uploadDocument: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${BASE}/upload-document`, { method: "POST", body: fd });
    if (!res.ok) throw new Error(await res.text());
    return res.json() as Promise<{ title: string; text: string }>;
  },

  aiDetector: (text: string) =>
    req<AiDetectorReport>("/ai-detector", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  humanize: (text: string, provider: AiProvider = "auto", user_api_key?: string) =>
    req<{ rewritten: string; engine: string }>("/humanize", {
      method: "POST",
      body: JSON.stringify({ text, provider, user_api_key }),
    }),

  readerReactions: (text: string, audience = "general", provider: AiProvider = "auto", user_api_key?: string) =>
    req<ReaderReactionsReport>("/reader-reactions", {
      method: "POST",
      body: JSON.stringify({ text, audience, provider, user_api_key }),
    }),

  aiGrader: (text: string, audience = "academic", provider: AiProvider = "auto", user_api_key?: string) =>
    req<AiGraderReport>("/ai-grader", {
      method: "POST",
      body: JSON.stringify({ text, audience, provider, user_api_key }),
    }),

  aiChat: (prompt: string, text: string, provider: AiProvider = "auto", user_api_key?: string) =>
    req<{ reply: string; insertable: boolean; engine: string }>("/chat", {
      method: "POST",
      body: JSON.stringify({ prompt, text, provider, user_api_key }),
    }),

  exportDocument: async (title: string, text: string, format: "docx" | "md" | "txt" | "html") => {
    const res = await fetch(`${BASE}/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, text, format }),
    });
    if (!res.ok) throw new Error(await res.text());
    const blob = await res.blob();
    const cd = res.headers.get("Content-Disposition") || "";
    const m = cd.match(/filename="([^"]+)"/);
    const filename = m ? m[1] : `${title || "document"}.${format}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
