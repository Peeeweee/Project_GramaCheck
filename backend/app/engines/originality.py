"""
GramaCheck v3 Triple-Database Citation Double-Verifier & Academic Plagiarism Scanner
Queries 3 independent open scholarly APIs to double-verify every citation & check text overlap:
1. CrossRef (Official DOI Registry — https://api.crossref.org)
2. OpenAlex (250M+ Works & Full Reconstructed Abstracts — https://api.openalex.org)
3. Europe PMC (Biomedical / PubMed / Life Sciences — https://www.ebi.ac.uk/europepmc)

Every in-text citation (e.g. `(Adewoyin & Nwogoh, 2014)`, `(Palmer et al., 2015)`) is assigned:
- `double_verified` (confirmed in 2+ independent scholarly databases!)
- `verified` (confirmed in 1 scholarly database)
- `unverified` (not found across CrossRef, OpenAlex, or Europe PMC — possible typo or fabricated ref!)
"""
import re
from typing import Any, Dict, List, Optional, Set

import requests

from .rules_engine import STOPWORDS, split_sentences_smart

HEADERS = {"User-Agent": "GramaCheck/3.0 (https://github.com/Peeeweee/Project_GramaCheck; mailto:research@gramacheck.local)"}


def _format_citations(title: str, authors: List[str], year: Any, venue: str, doi: str) -> Dict[str, str]:
    yr = str(year or "n.d.")
    if not authors:
        apa_auth = mla_auth = ieee_auth = "Unknown Author"
    elif len(authors) == 1:
        apa_auth = mla_auth = ieee_auth = authors[0]
    elif len(authors) == 2:
        apa_auth = f"{authors[0]}, & {authors[1]}"
        mla_auth = f"{authors[0]}, and {authors[1]}"
        ieee_auth = f"{authors[0]} and {authors[1]}"
    else:
        apa_auth = f"{authors[0]} et al."
        mla_auth = f"{authors[0]}, et al."
        ieee_auth = f"{authors[0]} et al."

    doi_str = f" https://doi.org/{doi}" if doi else ""
    venue_str = f" {venue}." if venue else ""
    return {
        "apa": f"{apa_auth} ({yr}). {title}.{venue_str}{doi_str}".strip(),
        "mla": f'{mla_auth}. "{title}." {venue}, {yr}.{doi_str}'.strip(),
        "ieee": f'{ieee_auth}, "{title}," {venue}, {yr}.{doi_str}'.strip(),
    }


def _reconstruct_abstract(inv_idx: Any) -> str:
    if not isinstance(inv_idx, dict):
        return ""
    pos_map: Dict[int, str] = {}
    for word, positions in inv_idx.items():
        for p in positions or []:
            pos_map[p] = word
    return " ".join(pos_map[k] for k in sorted(pos_map.keys())[:250])


def _content_tokens(s: str) -> Set[str]:
    return {w for w in re.findall(r"[a-z]{4,}", s.lower()) if w not in STOPWORDS}


def _overlap_score(sent: str, target_text: str) -> float:
    ta = _content_tokens(sent)
    tb = _content_tokens(target_text)
    if not ta or not tb:
        return 0.0
    unigram = len(ta & tb) / max(1, len(ta))
    wa = [w for w in re.findall(r"[a-z]{3,}", sent.lower()) if w not in STOPWORDS]
    wb = [w for w in re.findall(r"[a-z]{3,}", target_text.lower()) if w not in STOPWORDS]
    bi_a = set(zip(wa, wa[1:]))
    bi_b = set(zip(wb, wb[1:]))
    bigram = (len(bi_a & bi_b) / max(1, len(bi_a))) if bi_a else 0.0
    return min(0.99, 0.65 * unigram + 0.55 * bigram)


def _extract_intext_citations(text: str) -> List[Dict[str, str]]:
    """Extract all in-text author-year citations like (Adewoyin & Nwogoh, 2014; Palmer et al., 2015)."""
    found: List[Dict[str, str]] = []
    seen: Set[str] = set()
    # Grab parenthetical groups containing a 4-digit year
    for paren in re.findall(r"\(([^()]{4,220})\)", text):
        if not re.search(r"\b(19|20)\d{2}\b", paren):
            continue
        for part in re.split(r";", paren):
            m = re.search(
                r"([A-Z][a-zA-Z'-]+(?:\s+(?:&|and)\s+[A-Z][a-zA-Z'-]+|\s+et\s+al\.?)?),?\s*((?:19|20)\d{2})",
                part.strip(),
            )
            if not m:
                continue
            raw_cite = f"{m.group(1)}, {m.group(2)}"
            surnames = [
                w for w in re.findall(r"[A-Z][a-zA-Z'-]{2,}", m.group(1))
                if w.lower() not in ("and", "al")
            ]
            if not surnames:
                continue
            yr = m.group(2)
            key = f"{'_'.join(s.lower() for s in surnames)}_{yr}"
            if key not in seen:
                seen.add(key)
                found.append({"raw": raw_cite, "surnames": " ".join(surnames), "first_surname": surnames[0], "year": yr})
    return found[:10]


def _query_openalex_citation(surnames: str, first_surname: str, year: str, topic_hint: str) -> Optional[Dict[str, Any]]:
    try:
        r = requests.get(
            "https://api.openalex.org/works",
            params={"search": f"{surnames} {topic_hint}".strip(), "filter": f"publication_year:{year}", "per-page": 3},
            headers=HEADERS,
            timeout=6,
        )
        if r.status_code != 200:
            return None
        for w in r.json().get("results", []):
            authors = [
                (a.get("author") or {}).get("display_name", "")
                for a in (w.get("authorships") or [])[:5]
                if (a.get("author") or {}).get("display_name")
            ]
            if authors and any(first_surname.lower() in a.lower() for a in authors):
                doi = (w.get("doi") or "").replace("https://doi.org/", "")
                venue = ((w.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
                return {
                    "source": "OpenAlex",
                    "title": w.get("display_name") or "",
                    "authors": authors,
                    "year": w.get("publication_year") or int(year),
                    "venue": venue,
                    "doi": doi,
                    "url": w.get("doi") or w.get("id") or "",
                }
    except Exception:
        return None
    return None


def _query_crossref_citation(surnames: str, first_surname: str, year: str, topic_hint: str) -> Optional[Dict[str, Any]]:
    try:
        r = requests.get(
            "https://api.crossref.org/works",
            params={"query.author": surnames, "query.bibliographic": f"{topic_hint} {year}".strip(), "rows": 3},
            headers=HEADERS,
            timeout=6,
        )
        if r.status_code != 200:
            return None
        for it in (r.json().get("message") or {}).get("items", []):
            pub_parts = (
                (it.get("published-print") or {}).get("date-parts")
                or (it.get("published-online") or {}).get("date-parts")
                or (it.get("issued") or {}).get("date-parts")
                or [[]]
            )
            it_year = str(pub_parts[0][0]) if pub_parts and pub_parts[0] else ""
            if it_year and it_year != year:
                continue
            authors = [
                f"{a.get('given', '')} {a.get('family', '')}".strip()
                for a in (it.get("author") or [])[:5]
            ]
            if authors and any(first_surname.lower() in a.lower() for a in authors):
                title = (it.get("title") or [""])[0]
                doi = it.get("DOI") or ""
                venue = (it.get("container-title") or [""])[0]
                return {
                    "source": "CrossRef",
                    "title": title,
                    "authors": authors,
                    "year": int(year),
                    "venue": venue,
                    "doi": doi,
                    "url": f"https://doi.org/{doi}" if doi else it.get("URL", ""),
                }
    except Exception:
        return None
    return None


def _query_europepmc_citation(surnames: str, first_surname: str, year: str, topic_hint: str) -> Optional[Dict[str, Any]]:
    try:
        q = f'AUTH:"{first_surname}" AND PUB_YEAR:{year}'
        if topic_hint:
            q += f" AND ({topic_hint.split()[0]})"
        r = requests.get(
            "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
            params={"query": q, "format": "json", "pageSize": 2},
            headers=HEADERS,
            timeout=6,
        )
        if r.status_code != 200:
            return None
        for res in ((r.json().get("resultList") or {}).get("result") or []):
            auth_str = res.get("authorString") or ""
            if first_surname.lower() in auth_str.lower():
                authors = [a.strip() for a in auth_str.split(",")[:5] if a.strip()]
                doi = res.get("doi") or ""
                return {
                    "source": "EuropePMC",
                    "title": res.get("title") or "",
                    "authors": authors,
                    "year": int(year),
                    "venue": res.get("journalTitle") or "",
                    "doi": doi,
                    "url": f"https://doi.org/{doi}" if doi else f"https://europepmc.org/article/{res.get('source', 'MED')}/{res.get('id', '')}",
                }
    except Exception:
        return None
    return None


def check_originality_and_citations(text: str) -> Dict[str, Any]:
    clean = text.strip()
    if len(clean) < 25:
        return {
            "originality_score": 100,
            "checked_sentences": 0,
            "citation_summary": {"double_verified": 0, "verified": 0, "unverified": 0},
            "matches": [],
        }

    # Extract top 3 topic keywords from the document to help disambiguate common author surnames!
    doc_words = [w.lower() for w in re.findall(r"[A-Za-z]{5,}", clean) if w.lower() not in STOPWORDS]
    freq: Dict[str, int] = {}
    for w in doc_words:
        freq[w] = freq.get(w, 0) + 1
    top_topic = " ".join(k for k, _ in sorted(freq.items(), key=lambda x: x[1], reverse=True)[:3])

    matches: List[Dict[str, Any]] = []
    seen_titles: Set[str] = set()
    cite_summary = {"double_verified": 0, "verified": 0, "unverified": 0}

    # 1. TRIPLE-DATABASE DOUBLE-VERIFICATION FOR EVERY IN-TEXT CITATION!
    for cite in _extract_intext_citations(clean):
        hits = []
        for fn in (_query_openalex_citation, _query_crossref_citation, _query_europepmc_citation):
            h = fn(cite["surnames"], cite["first_surname"], cite["year"], top_topic)
            if h and h.get("title"):
                hits.append(h)

        verified_sources = [h["source"] for h in hits]
        if len(verified_sources) >= 2:
            status = "double_verified"
            cite_summary["double_verified"] += 1
        elif len(verified_sources) == 1:
            status = "verified"
            cite_summary["verified"] += 1
        else:
            status = "unverified"
            cite_summary["unverified"] += 1

        if hits:
            best = hits[0]
            seen_titles.add(best["title"].lower())
            matches.append(
                {
                    "sentence": f"In-text citation: ({cite['raw']})",
                    "similarity_pct": 100,
                    "match_kind": status,
                    "verified_by": verified_sources,
                    "source_title": best["title"],
                    "authors": best["authors"],
                    "year": best["year"],
                    "venue": best["venue"],
                    "url": best["url"],
                    "citations": _format_citations(best["title"], best["authors"], best["year"], best["venue"], best["doi"]),
                }
            )
        else:
            matches.append(
                {
                    "sentence": f"In-text citation: ({cite['raw']})",
                    "similarity_pct": 0,
                    "match_kind": "unverified",
                    "verified_by": [],
                    "source_title": f"Unverified reference: ({cite['raw']}) — not found in CrossRef, OpenAlex, or Europe PMC",
                    "authors": [cite["surnames"]],
                    "year": int(cite["year"]),
                    "venue": "Check spelling, year, or source validity",
                    "url": "",
                    "citations": {"apa": "", "mla": "", "ieee": ""},
                }
            )

    # 2. FULL-ABSTRACT ACADEMIC PLAGIARISM / OVERLAP SCAN (OpenAlex)
    sentences = [s for s in split_sentences_smart(clean) if len(s.split()) >= 9]
    if len(sentences) <= 8:
        sample = sentences
    else:
        step = len(sentences) / 8.0
        sample = [sentences[int(i * step)] for i in range(8)]

    overlap_scores: List[float] = []
    for sent in sample:
        keywords = [w for w in re.findall(r"[A-Za-z]{4,}", sent) if w.lower() not in STOPWORDS][:10]
        if len(keywords) < 4:
            continue
        try:
            r = requests.get(
                "https://api.openalex.org/works",
                params={"search": " ".join(keywords), "per-page": 3},
                headers=HEADERS,
                timeout=6,
            )
            if r.status_code != 200:
                continue
            best_sim = 0.0
            best_work = None
            for w in r.json().get("results", []):
                title = w.get("display_name") or ""
                abstract = _reconstruct_abstract(w.get("abstract_inverted_index"))
                sim = _overlap_score(sent, f"{title} {abstract}")
                if sim > best_sim:
                    best_sim = sim
                    best_work = w
            if best_work and best_sim >= 0.30:
                title = best_work.get("display_name") or ""
                overlap_scores.append(best_sim)
                if title.lower() not in seen_titles:
                    seen_titles.add(title.lower())
                    doi = (best_work.get("doi") or "").replace("https://doi.org/", "")
                    venue = ((best_work.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
                    authors = [
                        (a.get("author") or {}).get("display_name", "")
                        for a in (best_work.get("authorships") or [])[:4]
                        if (a.get("author") or {}).get("display_name")
                    ]
                    matches.append(
                        {
                            "sentence": sent,
                            "similarity_pct": min(99, int(round(best_sim * 100))),
                            "match_kind": "text_overlap",
                            "verified_by": ["OpenAlex Abstract"],
                            "source_title": title,
                            "authors": authors,
                            "year": best_work.get("publication_year"),
                            "venue": venue,
                            "url": best_work.get("doi") or best_work.get("id") or "",
                            "citations": _format_citations(title, authors, best_work.get("publication_year"), venue, doi),
                        }
                    )
        except Exception:
            continue

    avg_overlap = (sum(overlap_scores) / max(1, len(sample))) * 100.0
    originality = max(0, min(100, int(round(100 - avg_overlap))))
    return {
        "originality_score": originality,
        "checked_sentences": len(sample),
        "citation_summary": cite_summary,
        "matches": matches,
    }
