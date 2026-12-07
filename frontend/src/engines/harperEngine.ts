/**
 * Tier 1: Instant (<10ms) Offline Rust -> WebAssembly Grammar Engine
 * Powered by Automattic/harper (`harper.js`)
 */
import type { Pillar, WritingIssue } from "../types";

let linterInstance: any = null;
let initPromise: Promise<any> | null = null;
let harperAvailable = true;

async function getHarperLinter() {
  if (!harperAvailable) return null;
  if (linterInstance) return linterInstance;
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const mod: any = await import("harper.js");
        if (mod.LocalLinter && mod.binaryInlined) {
          linterInstance = new mod.LocalLinter({ binary: mod.binaryInlined });
          return linterInstance;
        }
        if (mod.WorkerLinter && mod.binaryInlined) {
          linterInstance = new mod.WorkerLinter({ binary: mod.binaryInlined });
          return linterInstance;
        }
        harperAvailable = false;
        return null;
      } catch {
        harperAvailable = false;
        return null;
      }
    })();
  }
  return initPromise;
}

function mapHarperKindToPillar(kind: string): Pillar {
  const k = (kind || "").toLowerCase();
  if (k.includes("spell") || k.includes("typo") || k.includes("capital") || k.includes("punct") || k.includes("grammar")) {
    return "correctness";
  }
  if (k.includes("read") || k.includes("wordy") || k.includes("redundan") || k.includes("clarity") || k.includes("style")) {
    return "clarity";
  }
  if (k.includes("repeat") || k.includes("enhance") || k.includes("wordchoice")) {
    return "engagement";
  }
  return "correctness";
}

const BUILTIN_SCIENTIFIC_TERMS = new Set([
  "monolayer", "brightfield", "darkfield", "erythrocytes", "erythrocyte", "leukocytes", "leukocyte",
  "platelets", "hemocytometer", "neubauer", "poikilocytes", "poikilocytosis", "anisocytosis",
  "echinocytes", "echinocyte", "acanthocytes", "dacryocytes", "codocytes", "schistocytes",
  "spherocytes", "stomatocytes", "elliptocytes", "normocytic", "microcytic", "macrocytic",
  "normochromic", "hypochromic", "morphometry", "morphometric", "venipuncture", "anticoagulant",
  "hematology", "hematological", "cytometry", "microscopy", "micrographs", "micrograph",
  "micrometer", "micrometers", "spectrophotometry", "centrifugation", "supernatant", "pipetted",
  "aliquot", "aliquots", "replicates", "replicate", "histological", "histopathology", "cytology",
  "immunofluorescence", "biocompatible", "nanoparticles", "bioinformatics", "genomics", "proteomics",
  "transcriptomics", "metabolomics", "phylogenetic", "mutagenesis", "pathogenicity", "biomarker",
  "biomarkers", "preprint", "preprints", "dataset", "datasets", "hyperparameter", "hyperparameters",
  "tokenization", "embeddings", "quantized", "inference", "gramacheck", "coedit", "harper",
  "languagetool", "openalex", "crossref", "cellpose", "mobilenet", "onnx", "webgpu", "wasm",
]);

function extractCitationSurnames(text: string): Set<string> {
  const out = new Set<string>();
  const parens = text.match(/\([^()]{4,140}\d{4}[^()]*\)/g) || [];
  for (const p of parens) {
    const words = p.match(/\b[A-Z][a-zA-Z'-]{2,}\b/g) || [];
    for (const w of words) out.add(w.toLowerCase());
  }
  return out;
}

export async function runHarperLint(text: string, glossary: string[] = []): Promise<WritingIssue[]> {
  if (!text.trim()) return [];
  const linter = await getHarperLinter();
  if (!linter) return [];

  try {
    const lints = await linter.lint(text);
    const citationNames = extractCitationSurnames(text);
    const glossarySet = new Set([
      ...BUILTIN_SCIENTIFIC_TERMS,
      ...citationNames,
      ...glossary.map((g) => g.trim().toLowerCase()).filter(Boolean),
    ]);
    const issues: WritingIssue[] = [];

    for (let i = 0; i < lints.length; i++) {
      const l = lints[i];
      const span = l.span();
      const offset = Number(span.start ?? 0);
      const end = Number(span.end ?? offset);
      const length = Math.max(0, end - offset);
      const original = text.slice(offset, end);
      const origClean = original.trim().toLowerCase();
      if (glossarySet.has(origClean)) continue;
      // Ignore short uppercase scientific acronyms (RBC, EDTA, pH, DNA, RNA, PCR, etc.)
      if (/^[A-Z0-9-]{2,6}$/.test(original.trim())) continue;

      const kind = typeof l.lint_kind_pretty === "function" ? l.lint_kind_pretty() : String(l.lint_kind?.() || "Grammar");
      const message = typeof l.message === "function" ? l.message() : "Suggested improvement";
      const rawSugs = typeof l.suggestions === "function" ? l.suggestions() : [];
      const replacements: string[] = [];

      for (const s of rawSugs.slice(0, 5)) {
        const sKind = typeof s.kind === "function" ? s.kind() : 0;
        if (sKind === 1) {
          // Remove suggestion
          replacements.push("");
        } else if (typeof s.get_replacement_text === "function") {
          replacements.push(s.get_replacement_text());
        }
      }

      issues.push({
        id: `harper_${i}_${offset}_${length}`,
        source: "Harper WASM",
        pillar: mapHarperKindToPillar(kind),
        title: kind,
        message,
        offset,
        length,
        original,
        replacements,
      });
    }
    return issues;
  } catch {
    return [];
  }
}
