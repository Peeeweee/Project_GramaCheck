"""Unit tests for the GramaCheck rules engine."""

from app.engines.rules_engine import (
    compute_readability_and_stats,
    compute_scores,
    extract_citation_surnames,
    run_local_style_checks,
    split_sentences_smart,
)


def test_split_sentences_smart_preserves_abbreviations_and_decimals():
    text = (
        "Dr. Smith et al. reported p < 0.05 in Fig. 2 for sample SP.CENIZA.4A. "
        "The mean diameter was 6.4 micrometers!"
    )
    sentences = split_sentences_smart(text)
    assert len(sentences) == 2
    assert sentences[0].startswith("Dr. Smith et al.")
    assert "6.4 micrometers!" in sentences[1]


def test_split_sentences_smart_empty():
    assert split_sentences_smart("") == []
    assert split_sentences_smart("   \n\n  ") == []


def test_extract_citation_surnames():
    text = "Previous hematology work (Adewoyin & Nwogoh, 2014; Palmer et al., 2015) confirms this."
    surnames = extract_citation_surnames(text)
    assert {"adewoyin", "nwogoh", "palmer"}.issubset(surnames)


def test_compute_readability_and_stats_empty():
    stats = compute_readability_and_stats("   ")
    assert stats["word_count"] == 0
    assert stats["sentence_count"] == 0
    assert stats["flesch_reading_ease"] == 100.0
    assert stats["repetitive_words"] == []


def test_compute_readability_and_stats_counts_and_repetition():
    text = (
        "Microscopy reveals cellular structure clearly. "
        "Microscopy enables accurate measurement. "
        "Microscopy supports diagnostic workflows."
    )
    stats = compute_readability_and_stats(text)
    assert stats["word_count"] == 13
    assert stats["sentence_count"] == 3
    assert stats["paragraph_count"] == 1
    assert 0.0 <= stats["flesch_reading_ease"] <= 100.0
    assert 1.0 <= stats["grade_level"] <= 18.0
    rep_words = {item["word"]: item["count"] for item in stats["repetitive_words"]}
    assert rep_words.get("microscopy") == 3


def test_run_local_style_checks_wordy_phrase_and_capitalization():
    text = "In order to improve clarity, we utilize concise wording."
    issues = run_local_style_checks(text, glossary=[])
    originals = {i["original"]: i["replacements"] for i in issues}
    assert originals["In order to"] == ["To"]
    assert originals["utilize"] == ["use"]


def test_run_local_style_checks_respects_glossary():
    text = "We utilize this exact phrase."
    issues = run_local_style_checks(text, glossary=["utilize"])
    assert issues == []


def test_run_local_style_checks_long_sentence_audience_threshold():
    sentence_45_words = " ".join(["word"] * 45) + "."
    general_issues = run_local_style_checks(sentence_45_words, glossary=[], audience="general")
    academic_issues = run_local_style_checks(sentence_45_words, glossary=[], audience="academic")
    assert any(i["title"].startswith("Long sentence") for i in general_issues)
    assert not any(i["title"].startswith("Long sentence") for i in academic_issues)


def test_compute_scores_bounds_and_penalties():
    stats = compute_readability_and_stats("Clean concise prose works well for every reader.")
    perfect = compute_scores([], stats)
    assert perfect == {
        "overall": 100,
        "correctness": 100,
        "clarity": 100,
        "engagement": 100,
        "delivery": 100,
    }

    issues = [{"pillar": "correctness"} for _ in range(25)] + [{"pillar": "clarity"}]
    penalized = compute_scores(issues, stats)
    assert penalized["correctness"] == 35
    assert penalized["clarity"] < 100
    assert penalized["overall"] < 100
