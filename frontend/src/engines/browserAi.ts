/**
 * In-Browser Neural AI Rewriter (Zero API Key, Zero Server RAM — Render Free Tier Ready!)
 * Powered by Hugging Face Transformers.js (`Xenova/LaMini-Flan-T5-248M` quantized ONNX).
 * Cached automatically in the browser after first load!
 */
import type { RewriteMode } from "../types";

const BROWSER_MODEL_ID = "Xenova/LaMini-Flan-T5-248M";

let generatorPromise: Promise<any> | null = null;
let loadedPipeline: any = null;

const MODE_PREFIXES: Record<RewriteMode, string> = {
  grammar: "Correct all grammar and spelling mistakes in the following text without changing its meaning:\n",
  clarity: "Rewrite the following text so it is much clearer and easier to read:\n",
  concise: "Rewrite the following text to be much shorter and more concise:\n",
  formal: "Rewrite the following text in a formal, polished academic tone:\n",
  casual: "Rewrite the following text in a friendly, natural, casual tone:\n",
  paraphrase: "Paraphrase the following text using fresh wording while keeping the exact meaning:\n",
  simplify: "Simplify the following text into plain, simple English:\n",
  neutral: "Rewrite the following text in an objective, neutral tone:\n",
};

export function isBrowserAiLoaded(): boolean {
  return loadedPipeline !== null;
}

export async function runBrowserNeuralRewrite(
  text: string,
  mode: RewriteMode,
  onProgress?: (pct: number, status: string) => void
): Promise<{ rewritten: string; engine: string }> {
  const clean = text.trim();
  if (!clean) return { rewritten: "", engine: "Browser Neural T5" };

  if (!loadedPipeline) {
    if (!generatorPromise) {
      generatorPromise = (async () => {
        const { pipeline, env } = await import("@huggingface/transformers");
        env.allowLocalModels = false;
        return pipeline("text2text-generation", BROWSER_MODEL_ID, {
          dtype: "q8",
          progress_callback: (info: any) => {
            if (!onProgress) return;
            if (info.status === "progress" && typeof info.progress === "number") {
              onProgress(Math.round(info.progress), `Loading Neural AI (${Math.round(info.progress)}%)...`);
            } else if (info.status === "ready") {
              onProgress(100, "Browser Neural AI ready!");
            }
          },
        });
      })();
    }
    loadedPipeline = await generatorPromise;
  }

  onProgress?.(100, "Generating neural rewrite...");
  const prefix = MODE_PREFIXES[mode] || MODE_PREFIXES.grammar;
  // Process paragraph by paragraph so long documents stay coherent
  const paragraphs = clean.split(/\n+/);
  const rewrittenParas: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) continue;
    const out = await loadedPipeline(`${prefix}${para.trim()}`, {
      max_new_tokens: 256,
      temperature: mode === "paraphrase" || mode === "casual" ? 0.6 : 0.2,
      do_sample: mode === "paraphrase" || mode === "casual",
    });
    const gen = Array.isArray(out) && out[0]?.generated_text ? String(out[0].generated_text).trim() : para;
    rewrittenParas.push(gen || para);
  }

  return {
    rewritten: rewrittenParas.join("\n\n"),
    engine: "Browser Neural AI (LaMini-Flan-T5-248M ONNX)",
  };
}
