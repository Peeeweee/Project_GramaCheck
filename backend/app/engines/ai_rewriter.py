"""
Granami Smart Cloud AI & Deep Review Engine (<1s latency, <90MB RAM on Render Free Tier!)

Supported Cloud Models (zero server RAM, blazing fast):
- Groq Free Cloud: `llama-3.3-70b-versatile` (300+ tok/s) or `deepseek-r1-distill-llama-70b`
- Google Gemini Cloud: `gemini-2.5-flash`
- OpenRouter Free Cloud: `meta-llama/llama-3.3-70b-instruct:free` / `qwen/qwen-2.5-72b-instruct:free`
- Hugging Face Serverless: `Qwen/Qwen2.5-72B-Instruct`
- Built-in Smart Polish v2 (100% free, zero API key, proper-noun safe, 40+ academic/clarity rules)
"""
import json
import os
import re
from typing import Any, Dict, List, Optional

import requests

from .rules_engine import WORDY_PHRASES, run_languagetool_check

GROQ_MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free")
HF_REWRITE_MODEL = os.environ.get("HF_REWRITE_MODEL", "Qwen/Qwen2.5-72B-Instruct")

EXTENDED_CLARITY_RULES = {
    **WORDY_PHRASES,
    "at the present time": ("currently", "Replace wordy time phrase with 'currently'."),
    "in the near future": ("soon", "Tighten to 'soon'."),
    "a majority of": ("most", "Replace with 'most'."),
    "is able to": ("can", "Use the direct modal 'can'."),
    "are able to": ("can", "Use the direct modal 'can'."),
    "was able to": ("could", "Use the direct modal 'could'."),
    "in light of the fact that": ("because", "Replace with 'because'."),
    "on the grounds that": ("because", "Replace with 'because'."),
    "prior to": ("before", "Prefer 'before' for clearer prose."),
    "subsequent to": ("after", "Prefer 'after' for clearer prose."),
    "in close proximity to": ("near", "Replace with 'near'."),
    "take into consideration": ("consider", "Use the stronger verb 'consider'."),
    "give consideration to": ("consider", "Use the stronger verb 'consider'."),
    "conduct an investigation": ("investigate", "Use the stronger verb 'investigate'."),
    "perform an analysis": ("analyze", "Use the stronger verb 'analyze'."),
    "come to a conclusion": ("conclude", "Use the stronger verb 'conclude'."),
    "has a tendency to": ("tends to", "Tighten to 'tends to'."),
    "it is important to note that": ("notably,", "Remove throat-clearing filler."),
    "each and every": ("every", "Remove redundancy ('each and every' -> 'every')."),
    "first and foremost": ("first", "Remove redundancy."),
    "various different": ("various", "Remove redundant adjective."),
    "completely eliminate": ("eliminate", "Remove redundant adverb."),
    "past history": ("history", "Remove tautology."),
    "end result": ("result", "Remove tautology."),
    "future plans": ("plans", "Remove tautology."),
    "basic fundamentals": ("fundamentals", "Remove tautology."),
    "very unique": ("unique", "'Unique' is absolute — drop 'very'."),
    "in addition to this": ("additionally", "Tighten transition."),
    "as a matter of fact": ("in fact", "Tighten transition."),
}

ACADEMIC_UPGRADES = {
    "a lot of": "numerous",
    "lots of": "numerous",
    "get better": "improve",
    "find out": "determine",
    "look into": "investigate",
    "show that": "demonstrate that",
    "shows that": "demonstrates that",
    "big": "substantial",
    "really good": "effective",
    "very good": "effective",
    "really important": "critical",
    "very important": "essential",
    "kind of": "somewhat",
    "sort of": "somewhat",
}

MODE_INSTRUCTIONS = {
    "grammar": "Fix all grammar, spelling, punctuation, tense, and subject-verb agreement errors while preserving the author's exact voice and meaning.",
    "clarity": "Rewrite this text for crystal-clear readability, crisp active voice, and effortless sentence flow while keeping every fact intact.",
    "concise": "Make this text significantly tighter and more impactful by eliminating redundancy, weak qualifiers, and filler without losing any meaning.",
    "formal": "Rewrite this text in a polished, authoritative, formal academic style suitable for peer-reviewed publication.",
    "casual": "Rewrite this text in a warm, natural, engaging, conversational tone.",
    "paraphrase": "Paraphrase this text with fresh, sophisticated vocabulary and varied sentence structure while preserving the exact meaning.",
    "simplify": "Simplify this text into plain, accessible English with shorter sentences and everyday words.",
    "neutral": "Rewrite this text in a completely objective, balanced, unbiased tone.",
}


def get_cloud_ai_status() -> Dict[str, Any]:
    has_groq = bool(os.environ.get("GROQ_API_KEY", "").strip())
    has_gemini = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    has_openrouter = bool(os.environ.get("OPENROUTER_API_KEY", "").strip())
    has_hf = bool(os.environ.get("HF_TOKEN", "").strip())
    active = (
        f"Groq ({GROQ_MODEL})"
        if has_groq
        else f"Gemini ({GEMINI_MODEL})"
        if has_gemini
        else f"OpenRouter ({OPENROUTER_MODEL.split('/')[-1]})"
        if has_openrouter
        else f"HF Cloud ({HF_REWRITE_MODEL.split('/')[-1]})"
        if has_hf
        else "Smart Polish v2 + Browser Neural AI"
    )
    return {
        "groq_enabled": has_groq,
        "gemini_enabled": has_gemini,
        "openrouter_enabled": has_openrouter,
        "hf_enabled": has_hf,
        "active_cloud_engine": active,
    }


def _build_goal_context(audience: str, formality: str) -> str:
    return f"Target Audience: {audience.capitalize()}. Target Formality: {formality.capitalize()}."


def _call_openai_compat(url: str, api_key: str, model: str, system_prompt: str, user_prompt: str, extra_headers: Optional[Dict[str, str]] = None, temp: float = 0.25) -> str:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    if extra_headers:
        headers.update(extra_headers)
    r = requests.post(
        url,
        headers=headers,
        json={
            "model": model,
            "temperature": temp,
            "max_tokens": 1600,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        },
        timeout=30,
    )
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"].strip()


def _call_gemini(api_key: str, system_prompt: str, user_prompt: str) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={api_key}"
    r = requests.post(
        url,
        json={
            "contents": [{"parts": [{"text": f"{system_prompt}\n\n{user_prompt}"}]}],
            "generationConfig": {"temperature": 0.25},
        },
        timeout=30,
    )
    r.raise_for_status()
    candidates = r.json().get("candidates") or []
    return candidates[0]["content"]["parts"][0]["text"].strip() if candidates else ""


def _resolve_cloud_call(
    provider: str,
    user_api_key: Optional[str],
    system_prompt: str,
    user_prompt: str,
    temp: float = 0.25,
) -> Optional[tuple[str, str]]:
    """Return (output_text, engine_label) if any cloud LLM is available, else None."""
    groq_key = (user_api_key if provider == "groq" and user_api_key else os.environ.get("GROQ_API_KEY", "")).strip()
    gemini_key = (user_api_key if provider == "gemini" and user_api_key else os.environ.get("GEMINI_API_KEY", "")).strip()
    or_key = (user_api_key if provider == "openrouter" and user_api_key else os.environ.get("OPENROUTER_API_KEY", "")).strip()
    hf_key = (user_api_key if provider == "hf" and user_api_key else os.environ.get("HF_TOKEN", "")).strip()

    if provider == "groq":
        if not groq_key:
            raise RuntimeError("Paste your free Groq API key (console.groq.com) or set GROQ_API_KEY on Render.")
        return _call_openai_compat("https://api.groq.com/openai/v1/chat/completions", groq_key, GROQ_MODEL, system_prompt, user_prompt, temp=temp), f"Groq Cloud ({GROQ_MODEL})"
    if provider == "gemini":
        if not gemini_key:
            raise RuntimeError("Paste your free Gemini API key (aistudio.google.com) or set GEMINI_API_KEY on Render.")
        return _call_gemini(gemini_key, system_prompt, user_prompt), f"Gemini Cloud ({GEMINI_MODEL})"
    if provider == "openrouter":
        if not or_key:
            raise RuntimeError("Paste your free OpenRouter API key (openrouter.ai) or set OPENROUTER_API_KEY on Render.")
        return _call_openai_compat(
            "https://openrouter.ai/api/v1/chat/completions",
            or_key,
            OPENROUTER_MODEL,
            system_prompt,
            user_prompt,
            extra_headers={"HTTP-Referer": "https://granami.app", "X-Title": "Granami"},
            temp=temp,
        ), f"OpenRouter ({OPENROUTER_MODEL.split('/')[-1]})"
    if provider == "hf":
        if not hf_key:
            raise RuntimeError("Paste your free HuggingFace token or set HF_TOKEN on Render.")
        return _call_openai_compat("https://router.huggingface.co/v1/chat/completions", hf_key, HF_REWRITE_MODEL, system_prompt, user_prompt, temp=temp), f"HF Cloud ({HF_REWRITE_MODEL.split('/')[-1]})"

    if provider == "auto":
        for fn in (
            lambda: (_call_openai_compat("https://api.groq.com/openai/v1/chat/completions", groq_key, GROQ_MODEL, system_prompt, user_prompt, temp=temp), f"Groq Cloud ({GROQ_MODEL})") if groq_key else None,
            lambda: (_call_gemini(gemini_key, system_prompt, user_prompt), f"Gemini Cloud ({GEMINI_MODEL})") if gemini_key else None,
            lambda: (_call_openai_compat("https://openrouter.ai/api/v1/chat/completions", or_key, OPENROUTER_MODEL, system_prompt, user_prompt, extra_headers={"HTTP-Referer": "https://granami.app", "X-Title": "Granami"}, temp=temp), f"OpenRouter ({OPENROUTER_MODEL.split('/')[-1]})") if or_key else None,
            lambda: (_call_openai_compat("https://router.huggingface.co/v1/chat/completions", hf_key, HF_REWRITE_MODEL, system_prompt, user_prompt, temp=temp), f"HF Cloud ({HF_REWRITE_MODEL.split('/')[-1]})") if hf_key else None,
        ):
            try:
                res = fn()
                if res:
                    return res
            except Exception:
                continue
    return None


def rewrite_fast_polish(
    text: str,
    mode: str = "grammar",
    glossary: Optional[List[str]] = None,
    audience: str = "general",
    formality: str = "neutral",
) -> Dict[str, Any]:
    """
    Zero-API-key, <0.5s, 0-MB-GPU Smart Polish v2:
    - Proper-noun & glossary safe (never mangles brand names like 'Granami'!)
    - Applies verified LanguageTool grammar/spelling fixes
    - Applies 40+ clarity, conciseness, and academic upgrades tailored to mode & formality
    """
    safe_terms = {"granami", "coedit", "harper", "languagetool", "openalex"}
    if glossary:
        safe_terms |= {g.strip().lower() for g in glossary if g.strip()}

    revised = text
    # 1. LanguageTool top replacements (skip capitalized proper nouns & glossary terms!)
    lt_issues = run_languagetool_check(revised, "en-US", list(safe_terms))
    applicable = []
    for iss in lt_issues:
        if not iss.get("replacements"):
            continue
        orig = iss.get("original", "")
        if orig.strip().lower() in safe_terms:
            continue
        # Protect capitalized single-word proper nouns from spelling-only guesses
        if (
            iss.get("title", "").lower().startswith("spelling")
            and len(orig) > 1
            and orig[0].isupper()
            and orig[1:].islower()
            and iss["offset"] > 0
            and revised[iss["offset"] - 1] not in ".!?\n"
        ):
            continue
        applicable.append(iss)

    applicable.sort(key=lambda x: x["offset"], reverse=True)
    last_start = len(revised) + 1
    for iss in applicable:
        start = iss["offset"]
        end = start + iss["length"]
        if end > last_start:
            continue
        revised = revised[:start] + iss["replacements"][0] + revised[end:]
        last_start = start

    # 2. Clarity & Conciseness upgrades (40+ rules)
    if mode in ("clarity", "concise", "grammar", "formal", "simplify"):
        for phrase, (rep, _) in EXTENDED_CLARITY_RULES.items():
            pattern = re.compile(rf"\b{re.escape(phrase)}\b", re.IGNORECASE)
            def _repl(m, r_val=rep):
                orig = m.group(0)
                return r_val.capitalize() if orig[:1].isupper() else r_val
            revised = pattern.sub(_repl, revised)

    # 3. Academic / Formal upgrades
    if mode == "formal" or formality == "formal" or audience == "academic":
        contractions = {
            "don't": "do not", "doesn't": "does not", "didn't": "did not",
            "can't": "cannot", "won't": "will not", "shouldn't": "should not",
            "wouldn't": "would not", "couldn't": "could not", "isn't": "is not",
            "aren't": "are not", "wasn't": "was not", "weren't": "were not",
            "it's": "it is", "that's": "that is", "there's": "there is",
        }
        for c, full in contractions.items():
            revised = re.sub(rf"\b{re.escape(c)}\b", full, revised, flags=re.IGNORECASE)
        for casual_p, acad_p in ACADEMIC_UPGRADES.items():
            revised = re.sub(rf"\b{re.escape(casual_p)}\b", acad_p, revised, flags=re.IGNORECASE)

    # 4. Concise mode: trim weak filler adverbs
    if mode == "concise":
        revised = re.sub(r"\b(very|really|actually|basically|literally|simply)\s+", "", revised, flags=re.IGNORECASE)

    revised = re.sub(r"[ \t]{2,}", " ", revised)
    return {
        "rewritten": revised,
        "engine": "Granami Smart Polish v2 (Instant Free)",
        "mode": mode,
    }


def smart_rewrite(
    text: str,
    mode: str = "grammar",
    provider: str = "auto",
    user_api_key: Optional[str] = None,
    glossary: Optional[List[str]] = None,
    audience: str = "general",
    formality: str = "neutral",
) -> Dict[str, Any]:
    clean = text.strip()
    if not clean:
        return {"rewritten": "", "engine": "none", "mode": mode}

    if provider == "fast_polish":
        return rewrite_fast_polish(clean, mode, glossary, audience, formality)

    inst = MODE_INSTRUCTIONS.get(mode, MODE_INSTRUCTIONS["grammar"])
    goal_ctx = _build_goal_context(audience, formality)
    gloss_ctx = f" Never alter these protected terms: {', '.join(glossary[:25])}." if glossary else ""
    system_prompt = (
        f"You are Granami, an elite AI writing editor far superior to Grammarly Premium. "
        f"{inst} {goal_ctx}{gloss_ctx} "
        f"Return ONLY the revised text with no preamble, no quotes, and no explanation."
    )
    temp = 0.2 if mode in ("grammar", "clarity", "concise") else 0.45

    cloud = _resolve_cloud_call(provider, user_api_key, system_prompt, clean, temp=temp)
    if cloud:
        out, engine = cloud
        return {"rewritten": out or clean, "engine": engine, "mode": mode}

    return rewrite_fast_polish(clean, mode, glossary, audience, formality)


def deep_ai_review(
    text: str,
    provider: str = "auto",
    user_api_key: Optional[str] = None,
    audience: str = "general",
    formality: str = "neutral",
) -> Dict[str, Any]:
    """
    Deep Neural Span-Level Review: finds subtle grammar, logic, passive voice,
    clarity, and tone improvements that rule engines miss, returning clickable inline cards!
    """
    clean = text.strip()
    if len(clean) < 15:
        return {"issues": [], "engine": "none"}

    goal_ctx = _build_goal_context(audience, formality)
    system_prompt = (
        "You are Granami Deep AI Reviewer. Analyze the user's text and return ONLY a valid JSON array "
        "(no markdown code fences) of up to 8 high-impact writing improvements. Each item MUST have:\n"
        '{"original": "<exact substring from text>", "replacement": "<improved version>", '
        '"pillar": "correctness|clarity|engagement|delivery", "title": "<2-4 word label>", '
        '"message": "<concise 1-sentence reason>"}\n'
        f"{goal_ctx} Only include genuinely helpful improvements where 'original' appears verbatim in the text."
    )

    cloud = _resolve_cloud_call(provider, user_api_key, system_prompt, clean[:6000], temp=0.15)
    if not cloud:
        return {
            "issues": [],
            "engine": "Add a free Groq/Gemini/OpenRouter key (or switch to Browser Neural AI) for Deep LLM Review",
        }

    raw, engine = cloud
    # Extract JSON array safely
    m = re.search(r"\[[\s\S]*\]", raw)
    if not m:
        return {"issues": [], "engine": engine}
    try:
        items = json.loads(m.group(0))
    except Exception:
        return {"issues": [], "engine": engine}

    issues: List[Dict[str, Any]] = []
    used_spans = set()
    for idx, it in enumerate(items[:10]):
        orig = str(it.get("original") or "").strip()
        repl = str(it.get("replacement") or "").strip()
        if not orig or orig == repl:
            continue
        pos = text.find(orig)
        if pos < 0:
            continue
        key = (pos, len(orig))
        if key in used_spans:
            continue
        used_spans.add(key)
        pillar = str(it.get("pillar") or "clarity").lower()
        if pillar not in ("correctness", "clarity", "engagement", "delivery"):
            pillar = "clarity"
        issues.append(
            {
                "id": f"ai_{idx}_{pos}_{len(orig)}",
                "source": f"AI ({engine.split(' ')[0]})",
                "pillar": pillar,
                "title": str(it.get("title") or "AI Suggestion"),
                "message": str(it.get("message") or "Suggested improvement."),
                "offset": pos,
                "length": len(orig),
                "original": orig,
                "replacements": [repl],
            }
        )
    return {"issues": issues, "engine": engine}
