"""
Resume file parsing + structured data extraction.

Two jobs:

1. ``extract_text_from_bytes`` — turn an uploaded PDF / DOCX / TXT into plain
   text (PyMuPDF for PDF, python-docx for DOCX). Image-only (scanned) PDFs have
   no text layer and are detected so the UI can ask the user to paste instead.

2. ``extract_structure`` — a deterministic, rule-based pass over the text that
   pulls out the same fields the onboarding wizard collects: skills (from the
   skill taxonomy), projects, experience bullets, education details,
   certifications, languages and links. This is what lets onboarding pre-fill
   itself from a resume instead of asking the user to type everything again.

The rule-based extractor is intentionally free of any API key. An LLM
enrichment pass can be layered on top later without changing this contract.
"""
import re
from io import BytesIO
from typing import Dict, List, Optional

from .skill_extraction import TAXONOMY_PATH

MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 MB
MIN_READABLE_CHARS = 40

SUPPORTED_EXTENSIONS = (".pdf", ".docx", ".txt", ".md")

_SECTION_HEADERS: Dict[str, List[str]] = {
    "summary": ["summary", "profile", "objective", "about me"],
    "experience": ["experience", "work experience", "professional experience", "employment history", "work history"],
    "education": ["education", "academic background", "academics"],
    "projects": ["projects", "project work", "personal projects", "academic projects"],
    "skills": ["skills", "technical skills", "technologies", "tech stack", "core competencies"],
    "certifications": ["certifications", "certification", "licenses", "awards", "honors"],
    "languages": ["languages", "language"],
}

_DEGREE_KEYWORDS = [
    "b.tech", "b.tech.", "b.e", "b.e.", "bsc", "b.sc", "b.s.", "bachelor",
    "m.tech", "m.tech.", "m.e", "m.e.", "msc", "m.sc", "m.s.", "master",
    "mba", "bba", "bca", "mca", "ph.d", "phd", "doctorate",
    "high school", "diploma", "b.com", "bcom", "m.com", "mcom", "llb",
]

_EDU_LEVEL_MAP = [
    ("phd", "phd", "PhD / Doctorate"),
    ("doctorate", "phd", "PhD / Doctorate"),
    ("master", "graduate", "Master's degree"),
    ("m.tech", "engineering", "Master's degree"),
    ("m.sc", "science", "Master's degree"),
    ("m.e", "engineering", "Master's degree"),
    ("mba", "business", "Master's degree"),
    ("mca", "computer", "Master's degree"),
    ("bachelor", "undergrad", "Bachelor's degree"),
    ("b.tech", "engineering", "Bachelor's degree"),
    ("b.sc", "science", "Bachelor's degree"),
    ("b.e", "engineering", "Bachelor's degree"),
    ("bca", "computer", "Bachelor's degree"),
    ("bba", "business", "Bachelor's degree"),
    ("diploma", "diploma", "Diploma / Certificate"),
    ("high school", "school", "High School"),
]

_EDU_LEVEL_RE = [
    (
        re.compile(
            r"\b" + r"\s+".join(re.escape(w) for w in k.split()) + r"\b",
            re.IGNORECASE,
        ),
        label,
    )
    for k, _, label in _EDU_LEVEL_MAP
]

_INSTITUTION_HINTS = re.compile(
    r"\b(?:\w+(?:\s+\w+){0,3}\s+(?:University|College|Institute|School)\b|"
    r"\b(IIT|NIT|IIIT|IISc|IISC|MIT|Stanford|Harvard|Oxford|Cambridge|Berkeley)\b)",
    re.IGNORECASE,
)

_LANGUAGE_NAMES = [
    "english", "hindi", "spanish", "french", "german", "mandarin", "chinese",
    "japanese", "korean", "portuguese", "russian", "arabic", "tamil", "telugu",
    "bengali", "marathi", "gujarati", "kannada", "malayalam", "punjabi", "urdu",
    "italian", "dutch", "polish", "turkish", "greek", "hebrew",
]

_CERT_PATTERNS = [
    r"\bAWS\s+Certified\b", r"\bGoogle\s+(?:Cloud|Professional)\b",
    r"\bMicrosoft\s+Certified\b", r"\bCisco\s+Certified\b",
    r"\bCertified\s+\w+\b", r"\bPMP\b", r"\bCCNA\b", r"\bCCNP\b", r"\bCISSP\b",
    r"\bCFA\b", r"\bCPA\b", r"\bSCRUM\b", r"\b(?:Azure|Oracle|Salesforce|Tableau)\b",
]

_URL_RE = re.compile(r"https?://[^\s<>\"']+|www\.[^\s<>\"']+")
_BULLET_RE = re.compile(r"^\s*(?:[-*•‣◦▪●>]|\d+[.)])\s*")
_YEAR_RE = re.compile(r"\b(19\d{2}|20\d{2})\b")


# --------------------------------------------------------------------------- #
# File -> text                                                                #
# --------------------------------------------------------------------------- #


def extract_text_from_bytes(filename: Optional[str], data: bytes) -> str:
    """Extract readable text from an uploaded resume file."""
    name = (filename or "resume").lower()
    ext = "." + name.rsplit(".", 1)[-1] if "." in name else ""
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file type '{ext or 'none'}'. Please upload a PDF, DOCX, TXT or Markdown file."
        )
    if not data:
        raise ValueError("The uploaded file is empty.")
    if len(data) > MAX_FILE_SIZE:
        raise ValueError("The file is larger than 5 MB — please upload a smaller copy.")

    if ext == ".pdf":
        return _pdf_to_text(data)
    if ext == ".docx":
        return _docx_to_text(data)
    return _plain_text(data)


def _pdf_to_text(data: bytes) -> str:
    import fitz  # PyMuPDF

    doc = fitz.open(stream=data, filetype="pdf")
    try:
        pages = [page.get_text("text") for page in doc]
    finally:
        doc.close()
    return "\n".join(pages)


def _docx_to_text(data: bytes) -> str:
    import docx

    document = docx.Document(BytesIO(data))
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text for cell in row.cells))
    return "\n".join(parts)


def _plain_text(data: bytes) -> str:
    for encoding in ("utf-8", "utf-16", "latin-1"):
        try:
            return data.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            continue
    return data.decode("utf-8", errors="ignore")


def ensure_readable_text(text: str) -> str:
    """Returns normalized text or raises ValueError when a scanned PDF was uploaded."""
    text = (text or "").replace("\x00", "").strip()
    if len(text.strip()) < MIN_READABLE_CHARS:
        raise ValueError(
            "No readable text found in this file — it looks like a scanned image or photo. "
            "Please paste the text manually below."
        )
    return text


# --------------------------------------------------------------------------- #
# Text -> structure                                                           #
# --------------------------------------------------------------------------- #


def _split_sections(text: str) -> Dict[str, str]:
    """Split a resume into named sections using line-start header matching."""
    lines = text.splitlines()
    if not lines:
        return {}

    # map of section key -> first occurrence line index
    found: List[tuple] = []  # (line_index, key, header_text)
    for i, raw in enumerate(lines):
        line = raw.strip()
        if not line or len(line) > 60:
            continue
        lowered = line.lower().rstrip(":-—_|")
        for key, headers in _SECTION_HEADERS.items():
            for header in headers:
                if lowered == header or lowered.startswith(header + " "):
                    found.append((i, key))
                    break
    if not found:
        return {"body": text}

    sections: Dict[str, str] = {}
    found.sort()
    for pos, (i, key) in enumerate(found):
        start = i + 1
        end = found[pos + 1][0] if pos + 1 < len(found) else len(lines)
        body = "\n".join(lines[start:end]).strip()
        sections[key] = body if body else ""
    return sections


def _canonical_skill_names() -> List[str]:
    import json

    if not TAXONOMY_PATH.exists():
        return []
    with open(TAXONOMY_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    names = []
    for cat in data.get("categories", []):
        names.extend(cat.get("skills", []))
    names = [n for n in names if len(n) >= 2]
    # longest first so "Machine Learning" wins over "Machine"
    return sorted(set(names), key=len, reverse=True)


_skill_index_cache: List[str] | None = None


def detect_skills(text: str) -> List[str]:
    """Detect taxonomy skill names mentioned in a resume (word-boundary match)."""
    global _skill_index_cache
    if _skill_index_cache is None:
        _skill_index_cache = _canonical_skill_names()
    if not _skill_index_cache:
        return []
    lowered = text.lower()
    found = []
    for name in _skill_index_cache:
        if re.search(rf"\b{re.escape(name.lower())}\b", lowered):
            found.append(name)
    return found


def _urls_in(text: str) -> List[str]:
    urls = []
    for m in _URL_RE.finditer(text):
        url = m.group(0).rstrip(".,;:)]}")
        if url not in urls:
            urls.append(url)
    return urls


def _classify_links(text: str) -> Dict[str, str]:
    links = {"linkedin": "", "github": "", "portfolio": ""}
    for url in _urls_in(text):
        low = url.lower()
        if "linkedin.com" in low:
            links["linkedin"] = url
        elif "github.com" in low or "gitlab.com" in low or "bitbucket.org" in low:
            links["github"] = url
        elif not links["portfolio"]:
            links["portfolio"] = url
    return links


def _bullets(section: str) -> List[str]:
    out = []
    for line in section.splitlines():
        line = line.strip()
        if not line:
            continue
        if _BULLET_RE.match(line):
            out.append(_BULLET_RE.sub("", line).strip())
        elif not re.search(r"[a-zA-Z]{3,}", line):
            continue  # skip bare separators
        elif line and line[0].isupper() and len(line) > 4 and out and out[-1].endswith(":"):
            out.append(line)
    return out


def _extract_projects(sections: Dict[str, str], full_text: str) -> List[dict]:
    projects: List[dict] = []
    seen = set()
    source = sections.get("projects", "")
    candidates = _bullets(source)
    if not candidates:
        candidates = [l.strip() for l in source.splitlines() if l.strip()]
    for c in candidates:
        c = c.strip()
        if not c:
            continue
        url = ""
        m = _URL_RE.search(c)
        if m:
            url = m.group(0).rstrip(".,;:)]}")
            c = (_URL_RE.sub("", c)).strip(" -—:|")
        name = re.split(r"\s*[—–|:]\s*", c, maxsplit=1)[0].strip()
        name = name.rstrip(":;-")
        if len(name) < 3 or len(name) > 60:
            name = c[:60].strip()
        if not name:
            continue
        key = name.lower()
        if key in seen:
            continue
        seen.add(key)
        projects.append({"name": name, "description": c[:300], "link": url})
    return projects[:8]


def _extract_education(sections: Dict[str, str]) -> List[str]:
    source = sections.get("education", "")
    lines = [l.strip() for l in source.splitlines() if l.strip()]
    if not lines:
        return []
    kept = []
    for line in lines:
        low = line.lower()
        has_degree = any(k in low for k in _DEGREE_KEYWORDS)
        has_year = bool(_YEAR_RE.search(line))
        has_institution = bool(_INSTITUTION_HINTS.search(line))
        if has_degree or has_year or has_institution:
            kept.append(line)
    return kept[:6]


def extract_education_fields(education_lines: List[str]) -> Dict[str, Optional[str]]:
    """Best-effort split of raw education lines into wizard-friendly fields."""
    result = {
        "education_level": None,
        "field_of_study": None,
        "education_institution": None,
        "graduation_year": None,
    }
    joined = " ".join(education_lines)
    if not joined.strip():
        return result

    low = joined.lower()
    level = None
    for regex, label in _EDU_LEVEL_RE:
        if regex.search(joined):
            level = label
            break
    if level:
        result["education_level"] = level

    field = None
    for pattern in [
        r"(?:in|of)\s+([A-Z][A-Za-z &+]+?)(?:\s*(?:from|at|,|$))",
        r"(?:Bachelor|Master|B\.?Tech|M\.?Tech|B\.?Sc|M\.?Sc)\s+in\s+([A-Z][A-Za-z &+]+)",
    ]:
        m = re.search(pattern, joined)
        if m and len(m.group(1).strip()) >= 3:
            field = m.group(1).strip()
            break
    if field:
        result["field_of_study"] = field

    m = _INSTITUTION_HINTS.search(joined)
    if m:
        start = m.start()
        tail = re.match(r"[^,;\n]*", joined[start:]).group(0)
        institution = (joined[start:start + len(tail)]).strip(" ,;:")
        if len(institution) >= 3:
            result["education_institution"] = institution

    m = _YEAR_RE.search(joined)
    if m:
        result["graduation_year"] = m.group(1)
    return result


def _extract_certifications(sections: Dict[str, str], full_text: str) -> List[str]:
    source = sections.get("certifications", "")
    candidates = _bullets(source) or [l.strip() for l in source.splitlines() if l.strip()]
    certs = []
    for c in candidates:
        if any(re.search(p, c, re.IGNORECASE) for p in _CERT_PATTERNS):
            certs.append(c[:120])
    if not certs:
        for p in _CERT_PATTERNS:
            for m in re.finditer(p, full_text, re.IGNORECASE):
                start = max(0, m.start() - 30)
                chunk = full_text[start:m.end() + 30].splitlines()[0]
                certs.append(chunk.strip()[:120])
    seen = set()
    out = []
    for c in certs:
        key = c.lower()
        if key not in seen:
            seen.add(key)
            out.append(c)
    return out[:8]


def _extract_languages(sections: Dict[str, str], full_text: str) -> List[str]:
    source = sections.get("languages", "")
    text = source if source.strip() else full_text
    low = text.lower()
    langs = []
    for lang in _LANGUAGE_NAMES:
        if re.search(rf"\b{lang}\b", low):
            langs.append(lang.title())
    return langs[:8]


def _extract_summary(sections: Dict[str, str], full_text: str) -> str:
    if sections.get("summary"):
        return " ".join(l.strip() for l in sections["summary"].splitlines() if l.strip())[:500]
    # catch inline labels like "Professional summary: ..." or "Objective: ..."
    inline = re.search(
        r"(?:professional\s+)?(?:summary|profile|objective)\s*[:\-]\s*(.+?)(?:\n\s*\n|\Z)",
        full_text,
        re.IGNORECASE | re.DOTALL,
    )
    if inline:
        return " ".join(inline.group(1).split())[:500]
    return ""


def extract_structure(resume_text: str) -> Dict[str, object]:
    """
    Extract structured profile data from resume text.

    Returns keys: summary, experience, education, education_fields, projects,
    skills, certifications, languages, links.
    """
    text = ensure_readable_text(resume_text)
    sections = _split_sections(text)

    skills = detect_skills(text)
    experience = _bullets(sections.get("experience", ""))[:8]
    education = _extract_education(sections)
    education_fields = extract_education_fields(education)
    projects = _extract_projects(sections, text)
    certifications = _extract_certifications(sections, text)
    languages = _extract_languages(sections, text)
    links = _classify_links(text)
    summary = _extract_summary(sections, text)

    return {
        "summary": summary,
        "experience": experience,
        "education": education,
        "education_fields": education_fields,
        "projects": projects,
        "skills": skills,
        "certifications": certifications,
        "languages": languages,
        "links": links,
    }
