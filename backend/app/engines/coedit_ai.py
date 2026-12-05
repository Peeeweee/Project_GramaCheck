"""
Neural AI Rewriting & Deep Grammar Correction Engine:
- Primary: Grammarly's open-source `grammarly/coedit-large` (FLAN-T5-Large 770M, CUDA fp16 / CPU)
- Optional: Local Ollama (`qwen2.5`, `llama3.2`, `gemma3`, etc.) when enabled by the user
"""
import os
import re
import threading
from typing import Any, Dict, List, Optional

import requests

COEDIT_MODEL_ID = os.environ.get("COEDIT_MODEL_ID", "grammarly/coedit-large")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")

MODE_PROMPTS = {
    "grammar": "Fix grammatical errors in this sentence: ",
    "clarity": "Make this text clearer and easier to read: ",
    "concise": "Make this text more concise: ",
    "formal": "Write this in a more formal, academic tone: ",
    "casual": "Write this in a friendly, conversational tone: ",
    "paraphrase": "Paraphrase this: ",
    "simplify": "Simplify this text: ",
    "neutral": "Write this in a neutral, objective tone: ",
}

_lock = threading.Lock()
_tokenizer = None
_model = None
_device = "cpu"
_load_error: Optional[str] = None
_loading = False


def get_coedit_status() -> Dict[str, Any]:
    cuda = False
    gpu_name = "CPU"
    try:
        import torch

        cuda = torch.cuda.is_available()
        if cuda:
            gpu_name = torch.cuda.get_device_name(0)
    except Exception:
        pass
    return {
        "model_id": COEDIT_MODEL_ID,
        "loaded": _model is not None,
        "loading": _loading,
        "device": _device,
        "cuda_available": cuda,
        "gpu_name": gpu_name,
        "error": _load_error,
    }


def _ensure_coedit_loaded() -> bool:
    global _tokenizer, _model, _device, _load_error, _loading
    if _model is not None:
        return True
    with _lock:
        if _model is not None:
            return True
        _loading = True
        _load_error = None
        try:
            import torch
            from transformers import AutoTokenizer, T5ForConditionalGeneration

            _device = "cuda" if torch.cuda.is_available() else "cpu"
            dtype = torch.float16 if _device == "cuda" else torch.float32
            _tokenizer = AutoTokenizer.from_pretrained(COEDIT_MODEL_ID)
            _model = T5ForConditionalGeneration.from_pretrained(COEDIT_MODEL_ID, torch_dtype=dtype)
            _model.to(_device)
            _model.eval()
            return True
        except Exception as e:
            _load_error = str(e)
            return False
        finally:
            _loading = False


def warmup_coedit_async() -> Dict[str, Any]:
    if _model is not None or _loading:
        return get_coedit_status()
    threading.Thread(target=_ensure_coedit_loaded, daemon=True).start()
    return {**get_coedit_status(), "loading": True}


def _split_paragraphs_and_sentences(text: str) -> List[List[str]]:
    paragraphs = text.split("\n")
    out: List[List[str]] = []
    for p in paragraphs:
        if not p.strip():
            out.append([""])
            continue
        sents = re.split(r"(?<=[.!?])\s+", p.strip())
        out.append([s for s in sents if s.strip()])
    return out


def rewrite_with_coedit(text: str, mode: str = "grammar") -> Dict[str, Any]:
    clean = text.strip()
    if not clean:
        return {"rewritten": "", "engine": COEDIT_MODEL_ID, "mode": mode}
    if not _ensure_coedit_loaded():
        raise RuntimeError(f"CoEdIT model unavailable: {_load_error}")

    import torch

    prefix = MODE_PROMPTS.get(mode, MODE_PROMPTS["grammar"])
    para_sents = _split_paragraphs_and_sentences(clean)
    flat_inputs: List[str] = []
    mapping: List[tuple[int, int]] = []
    for pi, sents in enumerate(para_sents):
        for si, s in enumerate(sents):
            if s:
                flat_inputs.append(prefix + s)
                mapping.append((pi, si))

    if not flat_inputs:
        return {"rewritten": clean, "engine": COEDIT_MODEL_ID, "mode": mode}

    # Batch inference for speed on RTX GPU
    batch_size = 8 if _device == "cuda" else 4
    outputs_flat: List[str] = []
    with torch.no_grad():
        for i in range(0, len(flat_inputs), batch_size):
            batch = flat_inputs[i : i + batch_size]
            enc = _tokenizer(batch, return_tensors="pt", padding=True, truncation=True, max_length=384).to(_device)
            gen = _model.generate(
                **enc,
                max_new_tokens=256,
                num_beams=2,
                early_stopping=True,
            )
            decoded = _tokenizer.batch_decode(gen, skip_special_tokens=True)
            outputs_flat.extend([d.strip() for d in decoded])

    rebuilt = [list(s) for s in para_sents]
    for (pi, si), edited in zip(mapping, outputs_flat):
        rebuilt[pi][si] = edited

    final_text = "\n".join(" ".join(sents) if sents != [""] else "" for sents in rebuilt)
    return {
        "rewritten": final_text,
        "engine": f"{COEDIT_MODEL_ID} ({_device.upper()})",
        "mode": mode,
    }


def list_ollama_models() -> List[str]:
    try:
        r = requests.get(f"{OLLAMA_URL}/api/tags", timeout=2.5)
        if r.status_code != 200:
            return []
        return [m["name"] for m in r.json().get("models", []) if m.get("name")]
    except Exception:
        return []


def rewrite_with_ollama(text: str, mode: str = "grammar", model: str = "qwen2.5:7b") -> Dict[str, Any]:
    instruction_map = {
        "grammar": "Fix all grammar, spelling, and punctuation errors while keeping the author's exact voice.",
        "clarity": "Rewrite this text for maximum clarity, smooth flow, and readability.",
        "concise": "Make this text significantly more concise without losing any key information.",
        "formal": "Rewrite this text in a polished, formal academic tone suitable for publication.",
        "casual": "Rewrite this text in a natural, friendly, conversational tone.",
        "paraphrase": "Paraphrase this text freshly while preserving the exact meaning.",
        "simplify": "Simplify this text so any reader can understand it effortlessly.",
        "neutral": "Rewrite this text in a completely neutral, objective tone.",
    }
    inst = instruction_map.get(mode, instruction_map["grammar"])
    prompt = (
        f"{inst}\nReturn ONLY the revised text with no preamble, no quotes, and no explanation.\n\n"
        f"Text:\n{text}"
    )
    r = requests.post(
        f"{OLLAMA_URL}/api/generate",
        json={"model": model, "prompt": prompt, "stream": False},
        timeout=90,
    )
    r.raise_for_status()
    out = (r.json().get("response") or "").strip()
    return {"rewritten": out or text, "engine": f"Ollama ({model})", "mode": mode}
