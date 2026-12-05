export type Pillar = "correctness" | "clarity" | "engagement" | "delivery";

export interface WritingIssue {
  id: string;
  source: string;
  pillar: Pillar;
  title: string;
  message: string;
  offset: number;
  length: number;
  original: string;
  replacements: string[];
}

export interface TextStats {
  word_count: number;
  char_count: number;
  sentence_count: number;
  paragraph_count: number;
  avg_word_length: number;
  avg_sentence_length: number;
  flesch_reading_ease: number;
  grade_level: number;
  reading_time_sec: number;
  speaking_time_sec: number;
  unique_word_pct: number;
  repetitive_words: { word: string; count: number }[];
}

export interface WritingScores {
  overall: number;
  correctness: number;
  clarity: number;
  engagement: number;
  delivery: number;
}

export interface ToneItem {
  label: string;
  raw?: string;
  score: number;
  color: string;
}

export interface OriginalityMatch {
  sentence: string;
  similarity_pct: number;
  match_kind?: "double_verified" | "verified" | "unverified" | "text_overlap";
  verified_by?: string[];
  source_title: string;
  authors: string[];
  year: number | null;
  venue: string;
  url: string;
  citations: {
    apa: string;
    mla: string;
    ieee: string;
  };
}

export interface OriginalityReport {
  originality_score: number;
  checked_sentences: number;
  citation_summary?: {
    double_verified: number;
    verified: number;
    unverified: number;
  };
  matches: OriginalityMatch[];
}

export interface DocumentVersion {
  savedAt: string;
  wordCount: number;
  text: string;
}

export interface LocalDocument {
  id: string;
  title: string;
  text: string;
  updatedAt: string;
  createdAt: string;
  trashedAt?: string | null;
  goalAudience: "general" | "academic" | "business" | "creative";
  goalFormality: "informal" | "neutral" | "formal";
  versions: DocumentVersion[];
}

export interface AiDetectorReport {
  ai_likelihood_pct: number;
  verdict: string;
  burstiness: number;
  flagged_phrases: string[];
  signals: string[];
}

export interface ReaderReactionsReport {
  persona: string;
  summary: string;
  strengths: string[];
  questions: string[];
  engine: string;
}

export interface AiGraderReport {
  letter_grade: string;
  numeric_score: number;
  feedback: string;
  rubric: { name: string; score: number; note: string }[];
  engine: string;
}

export type ToolPanelId =
  | "proofread"
  | "chat"
  | "detector"
  | "rewriter"
  | "humanizer"
  | "paraphraser"
  | "reactions"
  | "grader"
  | "citations"
  | "tone";

export type RewriteMode =
  | "grammar"
  | "clarity"
  | "concise"
  | "formal"
  | "casual"
  | "paraphrase"
  | "simplify"
  | "neutral";

export type AiProvider =
  | "auto"
  | "browser_neural"
  | "fast_polish"
  | "groq"
  | "gemini"
  | "openrouter"
  | "hf"
  | "coedit"
  | "ollama";

export interface HealthResponse {
  status: string;
  app: string;
  cloud_ai?: {
    groq_enabled: boolean;
    gemini_enabled: boolean;
    openrouter_enabled?: boolean;
    hf_enabled: boolean;
    active_cloud_engine: string;
  };
  coedit: {
    model_id: string;
    loaded: boolean;
    loading: boolean;
    device: string;
    cuda_available: boolean;
    gpu_name: string;
    error: string | null;
  };
  tone: {
    model_id: string;
    loaded: boolean;
    loading: boolean;
    error: string | null;
  };
  ollama_models: string[];
}
