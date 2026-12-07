/**
 * Zero-Login Local-First Document Library & Custom Glossary (IndexedDB + localStorage)
 * Every document, version snapshot, and custom term is saved automatically with zero account required.
 */
import type { LocalDocument } from "../types";

const DB_NAME = "grammaforge_docs_v1";
const STORE = "documents";
const GLOSSARY_KEY = "grammaforge_glossary_v1";
const THEME_KEY = "grammaforge_theme_v1";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listDocuments(): Promise<LocalDocument[]> {
  try {
    const db = await openDb();
    const docs = await new Promise<LocalDocument[]>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        db.close();
        const list = ((req.result as LocalDocument[]) || []).sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt)
        );
        resolve(list);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
    // Seamlessly transition any old GrammaForge or Granami starter doc to GramaCheck!
    let migrated = false;
    const cleaned = docs.map((d) => {
      if (
        d.title.includes("GrammaForge") ||
        d.text.includes("GrammaForge") ||
        d.title.includes("Granami") ||
        d.text.includes("Granami")
      ) {
        migrated = true;
        return {
          ...d,
          title: d.title.replace(/GrammaForge|Granami/g, "GramaCheck"),
          text: d.text.replace(/GrammaForge|Granami/g, "GramaCheck"),
        };
      }
      return d;
    });
    if (migrated) {
      for (const d of cleaned) {
        await saveDocument(d).catch(() => {});
      }
    }
    return cleaned;
  } catch {
    return [];
  }
}

export async function saveDocument(doc: LocalDocument): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(doc);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export function loadGlossary(): string[] {
  try {
    const raw = window.localStorage.getItem(GLOSSARY_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveGlossary(terms: string[]): void {
  try {
    window.localStorage.setItem(GLOSSARY_KEY, JSON.stringify(Array.from(new Set(terms))));
  } catch {}
}

export function loadTheme(): "light" | "dark" {
  try {
    return window.localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function saveTheme(theme: "light" | "dark"): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {}
}

export function createStarterDocument(): LocalDocument {
  const now = new Date().toISOString();
  return {
    id: `doc_${Date.now()}`,
    title: "Welcome to GramaCheck",
    text:
      "In order to write with clarity and confidence, you shouldnt have to pay an expensive monthly subscription. " +
      "GramaCheck combine instant offline grammar checking with Grammarly's own open-source CoEdIT AI model, " +
      "allowing you to fix grammar, improve clarity, adjust tone, and verify academic originality completely free.\n\n" +
      "Try clicking any underlined phrase to apply a 1-click fix, or open the AI Rewriter tab on the right to see a live word-by-word diff!",
    createdAt: now,
    updatedAt: now,
    goalAudience: "general",
    goalFormality: "neutral",
    versions: [],
  };
}
