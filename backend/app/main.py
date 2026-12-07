"""
GramaCheck — Open-Source AI Writing & Grammar Studio Backend (FastAPI)
Zero Login • 100% Free • Local RTX GPU CoEdIT-Large + LanguageTool + GoEmotions + OpenAlex
"""
import io
import re
from pathlib import Path
from typing import List, Optional

from docx import Document
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .engines.ai_rewriter import deep_ai_review, get_cloud_ai_status, smart_rewrite
from .engines.gramacheck_tools import (
    extract_uploaded_document,
    run_ai_chat,
    run_ai_detector,
    run_ai_grader,
    run_humanizer,
    run_reader_reactions,
)
from .engines.coedit_ai import (
    get_coedit_status,
    list_ollama_models,
    rewrite_with_coedit,
    rewrite_with_ollama,
    warmup_coedit_async,
)
from .engines.originality import check_originality_and_citations
from .engines.rules_engine import (
    compute_readability_and_stats,
    compute_scores,
    run_languagetool_check,
    run_local_style_checks,
)
from .engines.tone_ai import analyze_tone, get_tone_status, warmup_tone_async

BASE_DIR = Path(__file__).resolve().parents[2]
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"

app = FastAPI(title="GramaCheck — Open-Source AI Writing Studio", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzePayload(BaseModel):
    text: str = ""
    language: str = "en-US"
    use_languagetool: bool = True
    glossary: List[str] = Field(default_factory=list)
    audience: str = "general"


class RewritePayload(BaseModel):
    text: str
    mode: str = "grammar"
    provider: str = "auto"  # "auto" | "fast_polish" | "groq" | "gemini" | "openrouter" | "hf" | "coedit" | "ollama"
    ollama_model: Optional[str] = None
    user_api_key: Optional[str] = None
    glossary: List[str] = Field(default_factory=list)
    audience: str = "general"
    formality: str = "neutral"


class DeepReviewPayload(BaseModel):
    text: str
    provider: str = "auto"
    user_api_key: Optional[str] = None
    audience: str = "general"
    formality: str = "neutral"


class ToolPayload(BaseModel):
    text: str
    provider: str = "auto"
    user_api_key: Optional[str] = None
    audience: str = "general"
    prompt: str = ""


class TonePayload(BaseModel):
    text: str
    use_ai: bool = True


class OriginalityPayload(BaseModel):
    text: str


class ExportPayload(BaseModel):
    title: str = "Untitled Document"
    text: str = ""
    format: str = "docx"  # "docx" | "md" | "txt" | "html"


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app": "GramaCheck",
        "cloud_ai": get_cloud_ai_status(),
        "coedit": get_coedit_status(),
        "tone": get_tone_status(),
        "ollama_models": list_ollama_models(),
    }


@app.post("/api/models/warmup")
def warmup_models():
    co = warmup_coedit_async()
    warmup_tone_async()
    return {"coedit": co, "tone": get_tone_status()}


@app.post("/api/analyze")
def analyze_text(payload: AnalyzePayload):
    text = payload.text or ""
    stats = compute_readability_and_stats(text)
    issues = run_local_style_checks(text, payload.glossary, payload.audience)
    if payload.use_languagetool and text.strip():
        lt_issues = run_languagetool_check(text, payload.language, payload.glossary)
        issues.extend(lt_issues)
    # Deduplicate overlapping spans from different engines (prefer LanguageTool over style if exact match)
    seen = set()
    deduped = []
    for iss in sorted(issues, key=lambda x: (x["offset"], 0 if x["source"] == "LanguageTool" else 1)):
        key = (iss["offset"], iss["length"])
        if key in seen:
            continue
        seen.add(key)
        deduped.append(iss)

    scores = compute_scores(deduped, stats)
    tone = analyze_tone(text, use_ai=True)
    return {
        "issues": deduped,
        "stats": stats,
        "scores": scores,
        "tone": tone,
    }


@app.post("/api/rewrite")
def rewrite_text(payload: RewritePayload):
    if not payload.text.strip():
        return {"rewritten": "", "engine": "none", "mode": payload.mode}
    try:
        if payload.provider == "ollama":
            models = list_ollama_models()
            model = payload.ollama_model or (models[0] if models else "qwen2.5:7b")
            return rewrite_with_ollama(payload.text, payload.mode, model)
        if payload.provider == "coedit":
            return rewrite_with_coedit(payload.text, payload.mode)
        return smart_rewrite(
            payload.text,
            payload.mode,
            payload.provider,
            payload.user_api_key,
            payload.glossary,
            payload.audience,
            payload.formality,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/ai-review")
def run_deep_ai_review(payload: DeepReviewPayload):
    try:
        return deep_ai_review(
            payload.text,
            payload.provider,
            payload.user_api_key,
            payload.audience,
            payload.formality,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/tone")
def get_tone(payload: TonePayload):
    return analyze_tone(payload.text, use_ai=payload.use_ai)


@app.post("/api/originality")
def run_originality(payload: OriginalityPayload):
    return check_originality_and_citations(payload.text)


@app.post("/api/upload-document")
async def upload_document(file: UploadFile = File(...)):
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty file uploaded")
    try:
        return extract_uploaded_document(file.filename or "document.txt", raw)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not read document: {e}")


@app.post("/api/ai-detector")
def api_ai_detector(payload: ToolPayload):
    return run_ai_detector(payload.text)


@app.post("/api/humanize")
def api_humanize(payload: ToolPayload):
    try:
        return run_humanizer(payload.text, payload.provider, payload.user_api_key)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/reader-reactions")
def api_reader_reactions(payload: ToolPayload):
    return run_reader_reactions(payload.text, payload.audience, payload.provider, payload.user_api_key)


@app.post("/api/ai-grader")
def api_ai_grader(payload: ToolPayload):
    return run_ai_grader(payload.text, payload.audience, payload.provider, payload.user_api_key)


@app.post("/api/chat")
def api_chat(payload: ToolPayload):
    return run_ai_chat(payload.prompt, payload.text, payload.provider, payload.user_api_key)


@app.post("/api/export")
def export_document(payload: ExportPayload):
    safe_title = re.sub(r"[^A-Za-z0-9._-]+", "_", payload.title.strip() or "document").strip("_") or "document"
    fmt = payload.format.lower()

    if fmt == "docx":
        doc = Document()
        doc.add_heading(payload.title or "Untitled Document", level=1)
        for para in payload.text.split("\n"):
            doc.add_paragraph(para)
        buf = io.BytesIO()
        doc.save(buf)
        buf.seek(0)
        return StreamingResponse(
            buf,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="{safe_title}.docx"'},
        )
    if fmt == "md":
        md = f"# {payload.title}\n\n{payload.text}\n"
        return StreamingResponse(
            io.BytesIO(md.encode("utf-8")),
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_title}.md"'},
        )
    if fmt == "html":
        escaped = payload.text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        paras = "".join(f"<p>{p}</p>" for p in escaped.split("\n") if p.strip())
        html = f"<!doctype html><html><head><meta charset='utf-8'><title>{payload.title}</title></head><body style='font-family:Georgia,serif;max-width:740px;margin:40px auto;line-height:1.7;color:#232627'><h1>{payload.title}</h1>{paras}</body></html>"
        return StreamingResponse(
            io.BytesIO(html.encode("utf-8")),
            media_type="text/html; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_title}.html"'},
        )
    return StreamingResponse(
        io.BytesIO(payload.text.encode("utf-8")),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_title}.txt"'},
    )


if FRONTEND_DIST.exists():
    assets = FRONTEND_DIST / "assets"
    if assets.exists():
        app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        target = FRONTEND_DIST / full_path
        if full_path and target.is_file():
            return FileResponse(str(target))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
