import re
from typing import List, Dict, Tuple

ACTION_VERBS = [
    'achieved','led','managed','designed','developed','implemented','improved','increased',
    'reduced','created','built','launched','orchestrated','spearheaded','facilitated',
    'negotiated','authored','mentored','optimized','streamlined','established','delivered',
    'architected','automated','scaled','migrated','integrated','debugged','refactored',
    'delivered','coordinated','drove','initiated','pioneered','transformed','revamped',
]
STOPWORDS = {
    'the','and','for','with','our','this','that','are','was','were','been','being',
    'have','has','had','not','but','from','you','your','will','can','all','any',
    'each','which','their','there','they','them','than','then','when','where',
    'what','how','who','whom','its','also','such','just','only','over','into',
    'more','most','other','some','very','does','did','may','might','shall',
    'should','would','could','must','need','use','using','used','per','via',
}
SECTION_HEADERS = ['experience','education','skills','projects','certifications','summary','work experience']


def _extract_sections(text: str) -> Dict[str, str]:
    """Very small heuristic-based section splitter using common headers."""
    lower = text.lower()
    sections = {}
    # find headers positions
    positions = []
    for h in SECTION_HEADERS:
        idx = lower.find(h)
        if idx != -1:
            positions.append((idx, h))
    positions.sort()

    if not positions:
        # fallback: return whole text as 'body'
        return {'body': text}

    for i, (pos, h) in enumerate(positions):
        start = pos
        end = positions[i + 1][0] if i + 1 < len(positions) else len(text)
        sections[h] = text[start:end].strip()
    return sections


def _keyword_match_score(resume_text: str, job_desc: str) -> Tuple[float, List[str]]:
    if not job_desc:
        return 0.0, []
    words = re.findall(r"\b[a-zA-Z0-9+#\-]{3,}\b", job_desc.lower())
    freq = {}
    for w in words:
        if w not in STOPWORDS:
            freq[w] = freq.get(w, 0) + 1
    top = sorted(freq.items(), key=lambda kv: kv[1], reverse=True)[:40]
    keywords = [k for k, _ in top]
    resume_lower = resume_text.lower()
    matched = [k for k in keywords if re.search(rf"\b{re.escape(k)}\b", resume_lower)]
    score = 0.0
    if keywords:
        score = len(matched) / len(keywords)
    return round(score, 3), matched


def _formatting_score(text: str) -> float:
    # naive parseability: penalize very short text and extremely long lines
    lines = text.splitlines()
    if len(lines) < 5:
        return 0.2
    long_lines = [l for l in lines if len(l) > 200]
    score = 1.0 - min(0.5, len(long_lines) * 0.02)
    return round(max(0.1, min(1.0, score)), 3)


def _section_completeness(sections: Dict[str, str], structure: Dict = None) -> float:
    """Whole-format completeness: experience, education, skills, projects, summary.

    When a parsed ``structure`` is available it is the source of truth (it knows
    about data that lives outside neatly-labeled sections); otherwise the text
    section splitter is used.
    """
    if structure is not None:
        present = 0
        for key in ("experience", "education", "skills", "projects", "summary"):
            val = structure.get(key)
            if isinstance(val, (list, dict)) and val:
                present += 1
            elif isinstance(val, str) and val.strip():
                present += 1
        return round(present / 5.0, 3)
    present = 0
    for h in ['experience', 'education', 'skills']:
        if any(h in k for k in sections.keys()):
            present += 1
    if any('project' in k for k in sections.keys()):
        present += 1
    if any('summary' in k for k in sections.keys()):
        present += 1
    return round(min(1.0, present / 5.0), 3)


def _action_verb_score(text: str) -> float:
    lower = text.lower()
    count = sum(len(re.findall(rf"\b{re.escape(v)}\w*\b", lower)) for v in ACTION_VERBS)
    score = min(1.0, count / 5.0)
    return round(score, 3)


def _quantified_impact_score(text: str) -> float:
    # detect numbers with % or numbers preceded/followed by words like x%, increased by 20
    matches = re.findall(r"\b\d{1,3}%\b|\b\d+\s?(?:people|users|customers|revenue|sales|k|m)\b|\bincreased by \d{1,3}%\b", text.lower())
    score = min(1.0, len(matches) / 3.0)
    return round(score, 3)


def score_resume(resume_text: str, job_description: str = None, structure: Dict = None) -> Dict:
    sections = _extract_sections(resume_text)
    keyword_score, matched_keywords = _keyword_match_score(resume_text, job_description) if job_description else (0.0, [])
    formatting = _formatting_score(resume_text)
    completeness = _section_completeness(sections, structure)
    action_score = _action_verb_score(resume_text)
    quantified = _quantified_impact_score(resume_text)

    if job_description:
        weights = {
            'keyword_match': 0.35,
            'formatting_parseability': 0.15,
            'section_completeness': 0.20,
            'action_verb_usage': 0.15,
            'quantified_impact': 0.15,
        }
    else:
        weights = {
            'keyword_match': 0.0,
            'formatting_parseability': 0.20,
            'section_completeness': 0.30,
            'action_verb_usage': 0.25,
            'quantified_impact': 0.25,
        }

    ats = (keyword_score * weights['keyword_match'] + formatting * weights['formatting_parseability'] +
           completeness * weights['section_completeness'] + action_score * weights['action_verb_usage'] +
           quantified * weights['quantified_impact'])
    ats_score = round(ats * 100.0, 1)

    suggestions = []
    if 'skills' not in sections and 'skill' not in ' '.join(sections.keys()):
        suggestions.append('Add a dedicated Skills section listing key technologies with proficiency levels.')
    if completeness < 1.0:
        suggestions.append('Ensure Experience, Education, and Skills sections are present and clearly labeled.')
    if action_score < 0.4:
        suggestions.append('Use more action verbs (e.g., led, implemented, improved) to start bullet points.')
    if quantified < 0.4:
        suggestions.append('Quantify achievements where possible (e.g., "Increased X by 20%", "Reduced latency by 40%").')
    if job_description and keyword_score < 0.4:
        suggestions.append('Include more keywords from the target job description, especially required skills and tools.')

    if structure is not None:
        if not structure.get("projects"):
            suggestions.append('Add a Projects section with 2-3 concrete projects (name, stack, what it did, a link).')
        if not (structure.get("summary") or "").strip():
            suggestions.append('Open with a 2-3 line professional summary — it helps both ATS parsers and recruiters.')
        if structure.get("projects"):
            project_text = " ".join(str(p) for p in structure["projects"])
            if not re.search(r"\d", project_text):
                suggestions.append('Quantify your projects (e.g. "used by 1,000+ users", "cut load time by 40%").')
        if not structure.get("education"):
            suggestions.append('Include an Education section with your degree, field and institution.')
        if structure.get("experience") and not re.search(r"\d", " ".join(structure["experience"])):
            suggestions.append('Add measurable impact to your experience bullets (e.g. "grew signups by 25%").')

    return {
        'ats_score': ats_score,
        'sub_scores': {
            'keyword_match': round(keyword_score * 100.0, 1),
            'formatting_parseability': round(formatting * 100.0, 1),
            'section_completeness': round(completeness * 100.0, 1),
            'action_verb_usage': round(action_score * 100.0, 1),
            'quantified_impact': round(quantified * 100.0, 1)
        },
        'suggestions': suggestions,
        'matched_keywords': matched_keywords,
        'parsed_sections': sections
    }


async def enhance_suggestions(analysis: Dict, resume_text: str, job_description: str = None) -> List[str]:
    """
    Optionally replaces/augments rule-based suggestions with specific, concrete
    fixes generated by the LLM. Falls back to the rule-based suggestions on any
    failure.
    """
    from .llm_client import llm_json

    system = (
        "You are an expert resume writer and ATS consultant. Based on the resume and "
        "optional job description, return a JSON object with up to 6 short, concrete, "
        "actionable suggestions to improve the resume. Format: "
        '{"suggestions": ["...", "..."]}.'
    )
    user = (
        f"Resume text:\n{resume_text[:4000]}\n\n"
        f"Target job description:\n{(job_description or 'none provided')[:2000]}\n"
        f"Current ATS score: {analysis['ats_score']}/100\n"
    )
    data = await llm_json(system, user, max_tokens=500)
    if data and isinstance(data.get("suggestions"), list) and data["suggestions"]:
        return [str(s).strip() for s in data["suggestions"]][:6]
    return analysis["suggestions"]
