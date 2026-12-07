"""
28-Emotion AI Tone Radar powered by open-source `SamLowe/roberta-base-go_emotions`
with instant zero-latency lexical fallback so tone detection never blocks typing.
"""
import os
import re
import threading
from typing import Any, Dict, List, Optional

TONE_MODEL_ID = os.environ.get("TONE_MODEL_ID", "SamLowe/roberta-base-go_emotions")

_lock = threading.Lock()
_pipe = None
_loading = False
_load_error: Optional[str] = None

LABEL_STYLE = {
    "admiration": ("Appreciative", "#19CFA3"),
    "approval": ("Confident", "#027E6F"),
    "optimism": ("Optimistic", "#10B981"),
    "joy": ("Friendly", "#2DA58A"),
    "gratitude": ("Grateful", "#14B8A6"),
    "curiosity": ("Inquisitive", "#2563EB"),
    "realization": ("Analytical", "#3B82F6"),
    "neutral": ("Objective", "#6B7280"),
    "caring": ("Empathetic", "#06B6D4"),
    "excitement": ("Enthusiastic", "#F59E0B"),
    "desire": ("Persuasive", "#8B5CF6"),
    "annoyance": ("Critical", "#EF4444"),
    "anger": ("Assertive / Tense", "#DC2626"),
    "disapproval": ("Skeptical", "#F97316"),
    "nervousness": ("Cautious", "#EAB308"),
    "remorse": ("Apologetic", "#A855F7"),
    "confusion": ("Uncertain", "#F59E0B"),
}


def get_tone_status() -> Dict[str, Any]:
    return {
        "model_id": TONE_MODEL_ID,
        "loaded": _pipe is not None,
        "loading": _loading,
        "error": _load_error,
    }


def _ensure_tone_loaded() -> bool:
    global _pipe, _loading, _load_error
    if _pipe is not None:
        return True
    with _lock:
        if _pipe is not None:
            return True
        _loading = True
        _load_error = None
        try:
            import torch
            from transformers import pipeline

            dev = 0 if torch.cuda.is_available() else -1
            _pipe = pipeline("text-classification", model=TONE_MODEL_ID, top_k=6, device=dev)
            return True
        except Exception as e:
            _load_error = str(e)
            return False
        finally:
            _loading = False


def warmup_tone_async() -> None:
    if _pipe is None and not _loading:
        threading.Thread(target=_ensure_tone_loaded, daemon=True).start()


def _lexical_tone_fallback(text: str) -> List[Dict[str, Any]]:
    low = text.lower()
    scores = {
        "Objective": 0.45,
        "Confident": 0.20,
        "Analytical": 0.18,
        "Friendly": 0.12,
        "Formal": 0.15,
        "Urgent": 0.05,
    }
    if re.search(r"\b(therefore|however|consequently|furthermore|methodology|hypothesis|results|significant)\b", low):
        scores["Formal"] += 0.45
        scores["Analytical"] += 0.35
    if re.search(r"\b(great|thanks|happy|love|excited|awesome|glad|appreciate)\b", low):
        scores["Friendly"] += 0.45
    if re.search(r"\b(asap|urgent|immediately|critical|deadline|must)\b", low):
        scores["Urgent"] += 0.45
    if re.search(r"\b(clearly|definitely|proven|demonstrates|ensures|strong)\b", low):
        scores["Confident"] += 0.35

    palette = {
        "Formal": "#027E6F",
        "Analytical": "#2563EB",
        "Confident": "#19CFA3",
        "Objective": "#6B7280",
        "Friendly": "#2DA58A",
        "Urgent": "#F59E0B",
    }
    ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)[:5]
    total = sum(v for _, v in ranked) or 1.0
    return [
        {"label": k, "score": round((v / total) * 100), "color": palette.get(k, "#027E6F")}
        for k, v in ranked
    ]


def analyze_tone(text: str, use_ai: bool = True) -> Dict[str, Any]:
    clean = text.strip()
    if not clean:
        return {"tones": [], "engine": "none"}

    if use_ai and _pipe is not None:
        try:
            res = _pipe(clean[:1500])
            items = res[0] if isinstance(res, list) and res and isinstance(res[0], list) else res
            tones = []
            for item in items[:5]:
                raw_lbl = str(item.get("label", "neutral")).lower()
                pretty, color = LABEL_STYLE.get(raw_lbl, (raw_lbl.capitalize(), "#2DA58A"))
                tones.append(
                    {
                        "label": pretty,
                        "raw": raw_lbl,
                        "score": max(1, min(100, int(round(float(item.get("score", 0)) * 100)))),
                        "color": color,
                    }
                )
            return {"tones": tones, "engine": TONE_MODEL_ID}
        except Exception:
            pass
    elif use_ai and os.environ.get("ENABLE_LOCAL_MODELS", "0") == "1":
        # Only download/load local RoBERTa when explicitly enabled (keeps Render Free Tier <100MB RAM!)
        warmup_tone_async()

    return {"tones": _lexical_tone_fallback(clean), "engine": "GramaCheck Fast Tone Radar"}
