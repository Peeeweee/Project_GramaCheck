import React, { useState } from "react";
import {
  BookMarked,
  Download,
  FilePlus2,
  FileText,
  History,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { LocalDocument } from "../types";

interface Props {
  documents: LocalDocument[];
  trashedDocuments: LocalDocument[];
  activeDoc: LocalDocument;
  glossary: string[];
  uploadingDoc: boolean;
  onSelectDoc: (id: string) => void;
  onCreateDoc: () => void;
  onTrashDoc: (id: string) => void;
  onRestoreDoc: (id: string) => void;
  onPermanentDeleteDoc: (id: string) => void;
  onUploadDocumentFile: (file: File) => void;
  onSaveSnapshot: () => void;
  onRestoreVersion: (text: string) => void;
  onAddGlossaryTerm: (term: string) => void;
  onRemoveGlossaryTerm: (term: string) => void;
  onExport: (format: "docx" | "md" | "txt" | "html") => void;
}

export const DocumentSidebar: React.FC<Props> = ({
  documents,
  trashedDocuments,
  activeDoc,
  glossary,
  uploadingDoc,
  onSelectDoc,
  onCreateDoc,
  onTrashDoc,
  onRestoreDoc,
  onPermanentDeleteDoc,
  onUploadDocumentFile,
  onSaveSnapshot,
  onRestoreVersion,
  onAddGlossaryTerm,
  onRemoveGlossaryTerm,
  onExport,
}) => {
  const [section, setSection] = useState<"docs" | "history" | "glossary" | "trash">("docs");
  const [termInput, setTermInput] = useState("");

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadDocumentFile(file);
    e.target.value = "";
  };

  return (
    <aside className="w-64 shrink-0 gf-paper rounded-2xl flex flex-col h-full overflow-hidden">
      {/* Navigation Tabs (Docs | Versions | Glossary | Trash) */}
      <div className="p-2 border-b border-[var(--gf-border)] grid grid-cols-4 gap-1">
        {(
          [
            { id: "docs", label: "Docs", icon: FileText },
            { id: "history", label: "History", icon: History },
            { id: "glossary", label: "Terms", icon: BookMarked },
            { id: "trash", label: `Trash${trashedDocuments.length ? ` (${trashedDocuments.length})` : ""}`, icon: Trash2 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setSection(t.id)}
              className={`py-1.5 px-1 rounded-xl text-[10px] font-semibold flex flex-col items-center gap-0.5 transition ${
                section === t.id
                  ? "bg-[#027E6F] text-white shadow-sm"
                  : "text-[var(--gf-text-sub)] hover:bg-[var(--gf-surface)]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate max-w-full">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* DOCS LIST */}
      {section === "docs" && (
        <div className="flex-1 flex flex-col min-h-0 p-3 gap-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={onCreateDoc}
              className="gf-brand-grad py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm hover:opacity-95 active:scale-[0.98] transition"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New Doc
            </button>
            <label
              className="gf-surface py-1.5 px-2.5 rounded-xl text-xs font-medium text-[var(--gf-text-sub)] hover:text-[#027E6F] hover:border-[#027E6F] flex items-center justify-center gap-1.5 cursor-pointer transition"
              title="Upload Word (.docx), PDF (.pdf), Markdown (.md), or Text (.txt)"
            >
              <Upload className="w-3.5 h-3.5 text-[#027E6F]" />
              {uploadingDoc ? "Reading..." : "Upload"}
              <input
                type="file"
                accept=".docx,.pdf,.txt,.md,.rtf"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>
          </div>
          <div className="text-[10px] text-[var(--gf-text-muted)] text-center -mt-1">
            Supports <strong>.docx, .pdf, .md, .txt</strong>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
            {documents.map((d) => {
              const active = d.id === activeDoc.id;
              const wc = d.text.trim() ? d.text.trim().split(/\s+/).length : 0;
              return (
                <div
                  key={d.id}
                  onClick={() => onSelectDoc(d.id)}
                  className={`group p-2.5 rounded-xl cursor-pointer border transition ${
                    active
                      ? "bg-[#027E6F]/10 border-[#027E6F]/40"
                      : "border-transparent hover:bg-[var(--gf-surface)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="font-semibold text-xs truncate text-[var(--gf-text)]">
                      {d.title || "Untitled Document"}
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onTrashDoc(d.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-[var(--gf-text-muted)] hover:text-[#FF5A5F] p-0.5 transition"
                      title="Move to Trash"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[11px] text-[var(--gf-text-muted)] truncate mt-0.5">
                    {d.text.slice(0, 48) || "Empty draft..."}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[var(--gf-text-muted)] mt-1.5 font-mono">
                    <span>{wc} words</span>
                    <span>{new Date(d.updatedAt).toLocaleDateString()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VERSION HISTORY */}
      {section === "history" && (
        <div className="flex-1 flex flex-col min-h-0 p-3 gap-2.5">
          <button
            onClick={onSaveSnapshot}
            className="gf-brand-grad py-1.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <History className="w-3.5 h-3.5" />
            Save Version Snapshot
          </button>
          <div className="flex-1 overflow-y-auto space-y-2">
            {activeDoc.versions.length === 0 && (
              <p className="text-[11px] text-[var(--gf-text-muted)] italic">
                Save snapshots anytime to compare or restore earlier drafts.
              </p>
            )}
            {activeDoc.versions.map((v, idx) => (
              <div key={idx} className="p-2.5 rounded-xl gf-surface space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--gf-text)]">
                    {new Date(v.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--gf-text-muted)]">{v.wordCount}w</span>
                </div>
                <p className="text-[11px] text-[var(--gf-text-sub)] line-clamp-2">{v.text}</p>
                <button
                  onClick={() => onRestoreVersion(v.text)}
                  className="text-[11px] font-semibold text-[#027E6F] hover:underline"
                >
                  Restore this version
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CUSTOM GLOSSARY */}
      {section === "glossary" && (
        <div className="flex-1 flex flex-col min-h-0 p-3 gap-2.5">
          <p className="text-[11px] text-[var(--gf-text-sub)] leading-relaxed">
            Add scientific terms, brand names, or jargon you never want flagged.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (termInput.trim()) {
                onAddGlossaryTerm(termInput.trim());
                setTermInput("");
              }
            }}
            className="flex gap-1.5"
          >
            <input
              value={termInput}
              onChange={(e) => setTermInput(e.target.value)}
              placeholder="Add custom term..."
              className="flex-1 gf-surface rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#027E6F]"
            />
            <button
              type="submit"
              className="p-1.5 rounded-xl bg-[#027E6F] text-white hover:bg-[#2DA58A] transition"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>
          <div className="flex-1 overflow-y-auto flex flex-wrap content-start gap-1.5">
            {glossary.length === 0 && (
              <span className="text-[11px] text-[var(--gf-text-muted)] italic">No custom terms yet.</span>
            )}
            {glossary.map((term) => (
              <span
                key={term}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-[#027E6F]/10 text-[#027E6F] font-medium"
              >
                {term}
                <button
                  onClick={() => onRemoveGlossaryTerm(term)}
                  className="hover:text-[#FF5A5F]"
                  title="Remove term"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* TRASH WITH RESTORE */}
      {section === "trash" && (
        <div className="flex-1 flex flex-col min-h-0 p-3 gap-2">
          <div className="flex-1 overflow-y-auto space-y-2">
            {trashedDocuments.length === 0 ? (
              <p className="text-[11px] text-[var(--gf-text-muted)] italic">Trash is empty.</p>
            ) : (
              trashedDocuments.map((d) => (
                <div key={d.id} className="p-2.5 rounded-xl gf-surface space-y-1.5">
                  <div className="font-semibold text-xs truncate text-[var(--gf-text)]">{d.title}</div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onRestoreDoc(d.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#027E6F] hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      onClick={() => onPermanentDeleteDoc(d.id)}
                      className="text-[11px] font-semibold text-[#FF5A5F] hover:underline"
                    >
                      Delete forever
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Bottom Export Bar */}
      <div className="p-3 border-t border-[var(--gf-border)] space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--gf-text-muted)] flex items-center gap-1">
          <Download className="w-3 h-3" />
          Export Document
        </div>
        <div className="grid grid-cols-4 gap-1">
          {(["docx", "md", "html", "txt"] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => onExport(fmt)}
              className="py-1 rounded-lg gf-surface hover:border-[#027E6F] text-[11px] font-semibold uppercase text-[var(--gf-text-sub)] hover:text-[#027E6F] transition"
            >
              .{fmt}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
