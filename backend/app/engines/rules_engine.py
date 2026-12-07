"""
GramaCheck v2 Deep Rule Engine (LanguageTool) + Scientifically Valid Readability,
Proper Sentence Segmentation, Academic/Biomedical Lexicon, and 4-Pillar Scoring.
"""
import math
import os
import re
from collections import Counter
from typing import Any, Dict, List, Set

import requests

LANGUAGETOOL_URL = os.environ.get("LANGUAGETOOL_URL", "https://api.languagetool.org/v2/check")

# Built-in Academic, Biomedical & Technical Lexicon (prevents Grammarly-style false positives!)
SCIENTIFIC_LEXICON: Set[str] = {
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
}

ABBREVIATIONS_RE = re.compile(
    r"\b(?:et al|e\.g|i\.e|vs|etc|fig|figs|eq|eqs|dr|mr|mrs|ms|prof|no|vol|pp|st|jr|sr|approx|min|max|std|avg)\.",
    re.IGNORECASE,
)

STOPWORDS = {
    "the", "be", "to", "of", "and", "a", "in", "that", "have", "i", "it", "for", "not", "on", "with",
    "he", "as", "you", "do", "at", "this", "but", "his", "by", "from", "they", "we", "say", "her",
    "she", "or", "an", "will", "my", "one", "all", "would", "there", "their", "what", "so", "up",
    "out", "if", "about", "who", "get", "which", "go", "me", "when", "make", "can", "like", "time",
    "no", "just", "him", "know", "take", "into", "year", "your", "good", "some", "could", "them",
    "see", "other", "than", "then", "now", "look", "only", "come", "its", "over", "think", "also",
    "back", "after", "use", "two", "how", "our", "work", "first", "well", "way", "even", "new",
    "want", "because", "any", "these", "give", "day", "most", "us", "is", "are", "was", "were",
    "been", "being", "has", "had", "does", "did", "very", "really", "just", "that", "this",
}

WORDY_PHRASES = {
    "in order to": ("to", "Use a simpler preposition for tighter prose."),
    "due to the fact that": ("because", "Replace wordy connector with 'because'."),
    "at this point in time": ("now", "Replace filler phrase with 'now'."),
    "for the purpose of": ("for", "Simplify to 'for' or 'to'."),
    "in the event that": ("if", "Replace with 'if'."),
    "with regard to": ("regarding", "Tighten to 'regarding' or 'about'."),
    "a large number of": ("many", "Replace with 'many'."),
    "in spite of the fact that": ("although", "Replace with 'although'."),
    "on a daily basis": ("daily", "Replace with 'daily'."),
    "has the ability to": ("can", "Replace with 'can'."),
    "make a decision": ("decide", "Use the stronger direct verb 'decide'."),
    "utilize": ("use", "Prefer the clearer, simpler word 'use'."),
    "prior to": ("before", "Prefer 'before' for tighter prose."),
    "subsequent to": ("after", "Prefer 'after' for tighter prose."),
}


def split_sentences_smart(text: str) -> List[str]:
    """
    Scientifically valid sentence splitter:
    Does NOT split on decimals (6.4, 0.05), abbreviations (et al., e.g., Fig., Dr.),
    or dotted file/sample IDs (SP.CENIZA.4A.11.10.2026).
    """
    clean = text.strip()
    if not clean:
        return []
    # Protect decimals, abbreviations, and dotted codes with placeholder
    protected = re.sub(r"(\d)\.(\d)", r"\1<DOT>\2", clean)
    protected = re.sub(r"\b([A-Z]{1,4})\.([A-Z0-9])", r"\1<DOT>\2", protected)
    protected = ABBREVIATIONS_RE.sub(lambda m: m.group(0).replace(".", "<DOT>"), protected)
    # Split on sentence-ending punctuation followed by whitespace or newline
    raw_sents = re.split(r"(?<=[.!?])(?:\s+|\n+)|\n{2,}", protected)
    out = []
    for s in raw_sents:
        restored = s.replace("<DOT>", ".").strip()
        if len(re.findall(r"[A-Za-z]", restored)) >= 2:
            out.append(restored)
    return out


def extract_citation_surnames(text: str) -> Set[str]:
    """Extract author surnames inside parenthetical citations like (Adewoyin & Nwogoh, 2014; Palmer et al., 2015)."""
    surnames: Set[str] = set()
    for paren in re.findall(r"\([^()]{4,140}\d{4}[^()]*\)", text):
        for w in re.findall(r"\b[A-Z][a-zA-Z'-]{2,}\b", paren):
            surnames.add(w.lower())
    return surnames


def _count_syllables(word: str) -> int:
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return 0
    if len(w) <= 3:
        return 1
    w = re.sub(r"(?:[^laeiouy]es|ed|[^laeiouy]e)$", "", w)
    w = re.sub(r"^y", "", w)
    groups = re.findall(r"[aeiouy]{1,2}", w)
    return max(1, len(groups))


def compute_readability_and_stats(text: str) -> Dict[str, Any]:
    clean = text.strip()
    words = re.findall(r"\b[A-Za-z0-9'-]+\b", clean)
    word_count = len(words)
    char_count = len(clean)
    sentences = split_sentences_smart(clean)
    sentence_count = max(1, len(sentences)) if word_count > 0 else 0
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", clean) if p.strip()]

    if word_count == 0:
        return {
            "word_count": 0,
            "char_count": 0,
            "sentence_count": 0,
            "paragraph_count": 0,
            "avg_word_length": 0.0,
            "avg_sentence_length": 0.0,
            "flesch_reading_ease": 100.0,
            "grade_level": 0.0,
            "reading_time_sec": 0,
            "speaking_time_sec": 0,
            "unique_word_pct": 0.0,
            "repetitive_words": [],
        }

    total_syllables = sum(_count_syllables(w) for w in words)
    avg_sentence_len = word_count / max(1, sentence_count)
    avg_syllables_per_word = total_syllables / max(1, word_count)
    avg_word_len = sum(len(w) for w in words) / max(1, word_count)

    flesch = 206.835 - 1.015 * avg_sentence_len - 84.6 * avg_syllables_per_word
    flesch = max(0.0, min(100.0, round(flesch, 1)))
    fk_grade = 0.39 * avg_sentence_len + 11.8 * avg_syllables_per_word - 15.59
    fk_grade = max(1.0, min(18.0, round(fk_grade, 1)))

    lower_words = [w.lower() for w in words if len(w) > 2]
    unique_pct = round((len(set(lower_words)) / max(1, len(lower_words))) * 100, 1)

    content_words = [w for w in lower_words if w not in STOPWORDS and len(w) >= 4]
    counts = Counter(content_words)
    repetitive = [
        {"word": w, "count": c}
        for w, c in counts.most_common(6)
        if c >= 3 and (c / max(1, len(content_words))) >= 0.04
    ]

    return {
        "word_count": word_count,
        "char_count": char_count,
        "sentence_count": sentence_count,
        "paragraph_count": len(paragraphs),
        "avg_word_length": round(avg_word_len, 1),
        "avg_sentence_length": round(avg_sentence_len, 1),
        "flesch_reading_ease": flesch,
        "grade_level": fk_grade,
        "reading_time_sec": int(math.ceil((word_count / 238.0) * 60)),
        "speaking_time_sec": int(math.ceil((word_count / 150.0) * 60)),
        "unique_word_pct": unique_pct,
        "repetitive_words": repetitive,
    }


def _map_lt_category(cat_id: str, issue_type: str) -> str:
    cid = (cat_id or "").upper()
    itype = (issue_type or "").lower()
    if itype in ("misspelling", "grammar", "typographical") or cid in (
        "TYPOS", "GRAMMAR", "PUNCTUATION", "CASING", "CONFUSED_WORDS", "MISC"
    ):
        return "correctness"
    if cid in ("REDUNDANCY", "STYLE", "PLAIN_ENGLISH", "CLARITY"):
        return "clarity"
    if cid in ("COLLOCATIONS", "REPETITIONS", "CREATIVE_WRITING", "SEMANTICS"):
        return "engagement"
    return "delivery"


def run_local_style_checks(text: str, glossary: List[str], audience: str = "general") -> List[Dict[str, Any]]:
    """High-precision local clarity checks (zero false-positive noise)."""
    issues: List[Dict[str, Any]] = []
    lower_text = text.lower()
    glossary_lower = {g.strip().lower() for g in glossary if g.strip()} | SCIENTIFIC_LEXICON

    for phrase, (replacement, explanation) in WORDY_PHRASES.items():
        if phrase in glossary_lower:
            continue
        for m in re.finditer(rf"\b{re.escape(phrase)}\b", lower_text):
            orig = text[m.start():m.end()]
            rep = replacement.capitalize() if orig[:1].isupper() else replacement
            issues.append(
                {
                    "id": f"style_{m.start()}_{m.end()}",
                    "source": "GramaCheck Style",
                    "pillar": "clarity",
                    "title": "Conciseness",
                    "message": explanation,
                    "offset": m.start(),
                    "length": m.end() - m.start(),
                    "original": orig,
                    "replacements": [rep],
                }
            )

    # Calibrated long-sentence threshold: 50 words for academic/technical prose, 40 for general
    max_words = 50 if audience == "academic" else 40
    pos = 0
    for sent in split_sentences_smart(text):
        idx = text.find(sent, pos)
        if idx >= 0:
            pos = idx + len(sent)
            w_cnt = len(re.findall(r"\b\w+\b", sent))
            if w_cnt > max_words:
                # Highlight only the opening clause (up to 45 chars) instead of turning whole paragraphs blue!
                hl_len = min(len(sent), 48)
                issues.append(
                    {
                        "id": f"longsent_{idx}_{hl_len}",
                        "source": "GramaCheck Style",
                        "pillar": "clarity",
                        "title": f"Long sentence ({w_cnt} words)",
                        "message": f"This {w_cnt}-word sentence may be dense to read. Consider splitting it into two clearer sentences.",
                        "offset": idx,
                        "length": hl_len,
                        "original": sent[:hl_len],
                        "replacements": [],
                    }
                )
    return issues


def run_languagetool_check(text: str, language: str = "en-US", glossary: List[str] = []) -> List[Dict[str, Any]]:
    """Query LanguageTool API with scientific lexicon & citation-surname false-positive filtering."""
    if not text.strip():
        return []
    safe_terms = (
        {g.strip().lower() for g in glossary if g.strip()}
        | SCIENTIFIC_LEXICON
        | extract_citation_surnames(text)
    )
    try:
        resp = requests.post(
            LANGUAGETOOL_URL,
            data={"text": text[:18000], "language": language, "enabledOnly": "false"},
            timeout=10,
        )
        if resp.status_code != 200:
            return []
        matches = resp.json().get("matches", [])
    except Exception:
        return []

    out: List[Dict[str, Any]] = []
    for i, m in enumerate(matches):
        offset = int(m.get("offset", 0))
        length = int(m.get("length", 0))
        orig = text[offset : offset + length]
        orig_clean = orig.strip().lower()
        rule = m.get("rule") or {}
        rule_id = str(rule.get("id") or "")
        cat = (rule.get("category") or {}).get("id", "")
        itype = str(rule.get("issueType") or "")

        # Filter out false positives on scientific terms, citation surnames, and uppercase acronyms (e.g. RBC, EDTA, pH)
        if orig_clean in safe_terms:
            continue
        if itype == "misspelling" and (orig.isupper() and len(orig) <= 6):
            continue
        if rule_id in ("WHITESPACE_RULE",) and "\n" in orig:
            continue

        pillar = _map_lt_category(cat, itype)
        repls = [r.get("value", "") for r in (m.get("replacements") or [])[:5] if r.get("value") is not None]
        out.append(
            {
                "id": f"lt_{i}_{offset}_{length}",
                "source": "LanguageTool",
                "pillar": pillar,
                "title": m.get("shortMessage") or rule.get("description") or "Grammar suggestion",
                "message": m.get("message") or "",
                "offset": offset,
                "length": length,
                "original": orig,
                "replacements": repls,
            }
        )
    return out


def compute_scores(issues: List[Dict[str, Any]], stats: Dict[str, Any]) -> Dict[str, int]:
    wc = max(15, stats.get("word_count", 0))
    by_p = Counter(i.get("pillar", "correctness") for i in issues)

    def _pillar_score(count: int, weight: float) -> int:
        penalty = (count / (wc / 100.0)) * weight
        return max(35, min(100, int(round(100 - penalty))))

    correctness = _pillar_score(by_p["correctness"], 8.0)
    clarity = _pillar_score(by_p["clarity"], 5.5)
    engagement = _pillar_score(by_p["engagement"] + len(stats.get("repetitive_words", [])), 4.5)
    delivery = _pillar_score(by_p["delivery"], 4.5)
    overall = int(round(0.40 * correctness + 0.25 * clarity + 0.20 * engagement + 0.15 * delivery))
    return {
        "overall": overall,
        "correctness": correctness,
        "clarity": clarity,
        "engagement": engagement,
        "delivery": delivery,
    }
