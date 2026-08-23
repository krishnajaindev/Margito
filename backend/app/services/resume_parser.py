"""
Resume file parsing + structured data extraction.

Two jobs:

1. ``extract_text_from_bytes`` — turn an uploaded PDF / DOCX / TXT into plain
   text (PyMuPDF for PDF, python-docx for DOCX). Image-only (scanned) PDFs have
   no text layer and are detected so the UI can ask the user to paste instead.

2. ``extract_structure`` — LLM-powered extraction (Groq primary → Gemini
   fallback) that pulls out ALL sections from a resume with human-level
   understanding. Falls back to regex-based extraction when no API key is
   available.
"""
import asyncio
import json
import re
from io import BytesIO
from typing import Dict, List, Optional

from .skill_extraction import TAXONOMY_PATH

MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 MB
MIN_READABLE_CHARS = 40

SUPPORTED_EXTENSIONS = (".pdf", ".docx", ".txt", ".md")

# ═══════════════════════════════════════════════════════════════════
# SECTION HEADERS — comprehensive mapping of every possible resume section
# ═══════════════════════════════════════════════════════════════════

_SECTION_HEADERS: Dict[str, List[str]] = {
    # Core sections
    "summary": [
        "summary", "professional summary", "profile", "objective",
        "career objective", "about me", "about", "personal statement",
        "career summary", "professional profile", "career profile",
    ],
    "experience": [
        "experience", "work experience", "professional experience",
        "employment history", "work history", "internship", "internships",
        "clinical experience", "research experience",
    ],
    "education": [
        "education", "academic background", "academics",
        "educational qualification", "educational background",
        "academic qualification",
    ],
    "skills": [
        "skills", "technical skills", "technologies", "tech stack",
        "core competencies", "competencies", "key skills",
        "technical competencies", "proficiencies", "technical proficiency",
        "programming languages", "tools & technologies",
    ],
    "projects": [
        "projects", "project work", "personal projects",
        "academic projects", "key projects", "notable projects",
        "side projects", "open source", "open-source",
    ],
    "certifications": [
        "certifications", "certification", "licenses", "license",
        "professional certifications", "certificates",
    ],
    "languages": ["languages", "language", "foreign languages"],

    # Extended sections — achievements, leadership, training, etc.
    "achievements": [
        "achievements", "awards", "honors", "accomplishments",
        "recognition", "distinctions", "academic achievements",
        "awards & honors", "awards and honors", "notable achievements",
        "key achievements", "major achievements",
    ],
    "leadership": [
        "leadership", "positions of responsibility", "positions of trust",
        "activities", "extracurricular", "extracurricular activities",
        "community involvement", "involvement", "student activities",
        "campus activities", "leadership & activities",
        "leadership and activities", "responsibilities",
        "leadership experience", "volunteer leadership",
    ],
    "training": [
        "training", "workshops", "seminars", "bootcamp", "boot camp",
        "training programs", "professional development",
        "continuing education", "courses", "workshop",
        "conferences attended", "conferences",
    ],
    "publications": [
        "publications", "research", "papers", "journal",
        "conference papers", "research papers", "articles",
        "published works", "published papers", "patents",
    ],
    "volunteer": [
        "volunteer", "volunteering", "volunteer work",
        "community service", "social service", "social work",
        "ngo", "pro bono",
    ],
    "interests": [
        "interests", "hobbies", "interests & hobbies",
        "personal interests", "interpersonal",
    ],
    "coursework": [
        "coursework", "relevant coursework", "key courses",
        "courses", "coursework & training",
    ],
    "competitions": [
        "competitions", "hackathons", "coding competitions",
        "programming contests", "contests", "challenges",
        "competitive programming", "competitive programming achievements",
    ],
    "references": ["references", "references available upon request"],
    "custom": [],  # catch-all for unrecognized sections
}


# ═══════════════════════════════════════════════════════════════════
# EXTRACTION CONSTANTS
# ═══════════════════════════════════════════════════════════════════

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
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b")


# ═══════════════════════════════════════════════════════════════════
# FILE -> TEXT
# ═══════════════════════════════════════════════════════════════════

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
    try:
        import pymupdf
        doc = pymupdf.open(stream=data, filetype="pdf")
    except ImportError:
        import fitz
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


# ═══════════════════════════════════════════════════════════════════
# TEXT -> STRUCTURE
# ═══════════════════════════════════════════════════════════════════


def _split_sections(text: str) -> Dict[str, str]:
    """Split a resume into named sections using line-start header matching.

    Handles ALL possible resume sections including achievements, leadership,
    training, publications, volunteer work, interests, coursework,
    competitions, references, and custom sections.
    """
    lines = text.splitlines()
    if not lines:
        return {}

    # map of section key -> first occurrence line index
    found: List[tuple] = []  # (line_index, key, header_text)
    for i, raw in enumerate(lines):
        line = raw.strip()
        if not line or len(line) > 80:
            continue
        lowered = line.lower().rstrip(":-—_|")
        matched = False
        for key, headers in _SECTION_HEADERS.items():
            if key == "custom":
                continue
            for header in headers:
                if lowered == header or lowered.startswith(header + " "):
                    found.append((i, key))
                    matched = True
                    break
            if matched:
                break

        # Catch unrecognized ALL-CAPS or bold-looking headers as "custom"
        if not matched and line and len(line) < 50:
            is_header_like = (
                # ALL CAPS or Title Case with no lowercase
                (line.isupper() and len(line.split()) <= 6) or
                # Bold-looking: short, title case, no period
                (len(line.split()) <= 5 and line[0].isupper() and
                 not line.endswith('.') and not any(c.isdigit() for c in line) and
                 # Not a name (names are in first 10 lines only)
                 i > 10)
            )
            if is_header_like:
                # Only add if it looks like a section header, not a company/project name
                low = line.lower()
                # Skip known non-section patterns
                skip_patterns = (
                    "university", "college", "institute", "school",
                    "private ltd", "inc.", "corp", "technologies",
                    "solutions", "systems", "company",
                )
                if not any(p in low for p in skip_patterns):
                    found.append((i, "custom"))

    if not found:
        return {"body": text}

    sections: Dict[str, str] = {}
    found.sort()

    # Group consecutive "custom" sections that might be misidentified
    # by checking if there's a known section between them
    merged = []
    for entry in found:
        if merged and entry[1] == "custom" and merged[-1][1] == "custom":
            # Two custom headers in a row — keep both (could be different sections)
            pass
        merged.append(entry)

    for pos, (i, key) in enumerate(merged):
        start = i + 1
        end = merged[pos + 1][0] if pos + 1 < len(merged) else len(lines)
        body = "\n".join(lines[start:end]).strip()
        if body:
            # Deduplicate: if we already have this key, append with a suffix
            if key in sections and key == "custom":
                suffix = 2
                while f"{key}_{suffix}" in sections:
                    suffix += 1
                sections[f"{key}_{suffix}"] = body
            else:
                sections[key] = body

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
    lines = [l.strip() for l in source.splitlines() if l.strip()]
    if not lines:
        return []

    # Group lines into project entries: a non-bullet line followed by bullet lines
    # is a single project; standalone bullet lines are individual projects
    i = 0
    while i < len(lines):
        line = lines[i]
        is_bullet = bool(_BULLET_RE.match(line))

        if not is_bullet:
            # This line is a project header — collect bullets below it
            header = _BULLET_RE.sub("", line).strip()
            url = ""
            m = _URL_RE.search(header)
            if m:
                url = m.group(0).rstrip(".,;:)]}")
                header = (_URL_RE.sub("", header)).strip(" -—:|")

            bullets = []
            j = i + 1
            while j < len(lines) and _BULLET_RE.match(lines[j]):
                bullets.append(_BULLET_RE.sub("", lines[j]).strip())
                j += 1

            name = re.split(r"\s*[—–|:]\s*", header, maxsplit=1)[0].strip()
            name = name.rstrip(":;-")
            if len(name) < 3 or len(name) > 60:
                name = header[:60].strip()
            if name:
                key = name.lower()
                if key not in seen:
                    seen.add(key)
                    desc = "; ".join(bullets) if bullets else header[:300]
                    projects.append({"name": name, "description": desc, "link": url})
            i = j
        else:
            # Standalone bullet line — treat as a single project
            c = _BULLET_RE.sub("", line).strip()
            if c:
                url = ""
                m = _URL_RE.search(c)
                if m:
                    url = m.group(0).rstrip(".,;:)]}")
                    c = (_URL_RE.sub("", c)).strip(" -—:|")
                name = re.split(r"\s*[—–|:]\s*", c, maxsplit=1)[0].strip()
                name = name.rstrip(":;-")
                if len(name) < 3 or len(name) > 60:
                    name = c[:60].strip()
                if name:
                    key = name.lower()
                    if key not in seen:
                        seen.add(key)
                        projects.append({"name": name, "description": c[:300], "link": url})
            i += 1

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


def _extract_name(text: str) -> str:
    """Extract the candidate's name from the first few lines of a resume."""
    lines = [l.strip() for l in text.splitlines()[:10] if l.strip()]
    for line in lines:
        low = line.lower()
        # Skip section headers, contact lines, etc.
        if any(kw in low for kw in ("experience", "education", "skills", "summary",
                                     "objective", "profile", "contact", "phone",
                                     "email", "linkedin", "github", "project")):
            continue
        # Skip lines that are clearly not names
        if _EMAIL_RE.search(line) or _PHONE_RE.search(line) or _URL_RE.search(line):
            continue
        if _YEAR_RE.search(line):
            continue
        # Likely a name: 2-4 words, starts with uppercase, no special chars
        words = line.split()
        if 2 <= len(words) <= 5 and all(w[0].isupper() for w in words if len(w) > 1):
            # Remove any trailing title like "resume" or separator
            cleaned = re.split(r"\s*[-–|]\s*", line)[0].strip()
            if 2 <= len(cleaned.split()) <= 5:
                return cleaned
    return ""


def _extract_email(text: str) -> str:
    m = _EMAIL_RE.search(text)
    return m.group(0) if m else ""


def _extract_phone(text: str) -> str:
    """Extract phone number, preferring lines with 'phone' or 'tel' labels."""
    for line in text.splitlines():
        low = line.lower()
        if any(kw in low for kw in ("phone", "tel", "mobile", "cell", "contact")):
            m = _PHONE_RE.search(line)
            if m:
                return m.group(0).strip()
    # Fallback: first phone-like pattern in top 15 lines
    for line in text.splitlines()[:15]:
        m = _PHONE_RE.search(line)
        if m:
            phone = m.group(0).strip()
            # Filter out years and small numbers
            digits = re.sub(r"\D", "", phone)
            if len(digits) >= 7:
                return phone
    return ""


def _extract_location(text: str) -> str:
    """Best-effort location extraction from resume header lines."""
    lines = text.splitlines()[:15]
    for line in lines:
        low = line.lower()
        if any(kw in low for kw in ("experience", "education", "skills", "summary",
                                     "objective", "project", "phone", "email")):
            continue
        if _EMAIL_RE.search(line) or _URL_RE.search(line):
            continue
        # Match "City, State" or "City, Country" pattern
        m = re.search(r"([A-Z][a-z]+(?:\s[A-Z][a-z]+)*),\s*([A-Z][a-z]+(?:\s[A-Z][a-z]+)*)", line)
        if m:
            return m.group(0).strip()
    return ""


# ═══════════════════════════════════════════════════════════════════
# EXTRA SECTION EXTRACTION
# ═══════════════════════════════════════════════════════════════════

def _extract_section_bullets(section_text: str, max_items: int = 10) -> List[str]:
    """Generic extractor: pull bullet points or lines from any section."""
    items = _bullets(section_text)
    if not items:
        items = [l.strip() for l in section_text.splitlines() if l.strip() and len(l.strip()) > 5]
    # Deduplicate while preserving order
    seen = set()
    out = []
    for item in items:
        key = item.lower().strip()
        if key not in seen and len(key) > 3:
            seen.add(key)
            out.append(item[:300])
    return out[:max_items]


def _extract_from_custom_sections(sections: Dict[str, str]) -> Dict[str, List[str]]:
    """Extract content from unrecognized 'custom' sections.

    Returns a dict of section_number -> list of bullet items, so the resume
    builder can render them as additional sections.
    """
    extras = {}
    for key, body in sections.items():
        if key.startswith("custom"):
            items = _extract_section_bullets(body, max_items=10)
            if items:
                extras[key] = items
    return extras


# ═══════════════════════════════════════════════════════════════════
# LLM-POWERED EXTRACTION
# ═══════════════════════════════════════════════════════════════════

_EXTRACTION_SYSTEM = """You are an expert resume parser. Given raw resume text, extract ALL information into a precise JSON structure.

CRITICAL RULES:
1. Extract EXACTLY what the resume says — never fabricate or guess.
2. Projects: Group each project with its name, full description (all bullets combined), and link. Do NOT split bullet points into separate projects.
3. Experience: Each bullet point from the work experience section is one entry. Keep them as complete sentences.
4. Skills: List every technical skill, tool, framework, language, and technology mentioned.
5. Education: Extract degree, institution, year/GPA, and any additional details (honors, coursework, etc.) as a single string.
6. Summary: The full professional summary/objective text.
7. Achievements: Actual awards, honors, recognitions — not random keywords.
8. All list fields (experience, achievements, etc.) must be arrays of strings.
9. links.linkedin, links.github, links.portfolio: full URLs or empty string.
10. If a section is missing from the resume, use an empty array [] or empty string "".

Return ONLY valid JSON matching this schema:
{
  "name": "Full Name",
  "email": "email@example.com",
  "phone": "+1 234 567 8900",
  "location": "City, Country",
  "summary": "Professional summary text...",
  "experience": ["Company — Role | Date\n- Bullet point 1\n- Bullet point 2", ...],
  "education": ["Degree — Institution — Year\nAdditional details", ...],
  "education_fields": {
    "education_level": "Bachelor's degree" or null,
    "field_of_study": "Computer Science" or null,
    "education_institution": "MIT" or null,
    "graduation_year": "2025" or null
  },
  "projects": [{"name": "Project Name", "description": "Full description with all details", "link": "url or ""}],
  "skills": ["Skill1", "Skill2", ...],
  "certifications": ["Cert1", "Cert2", ...],
  "languages": ["English", "Hindi", ...],
  "links": {"linkedin": "url", "github": "url", "portfolio": "url"},
  "achievements": ["Achievement 1", ...],
  "leadership": ["Activity 1", ...],
  "training": ["Workshop 1", ...],
  "publications": ["Paper 1", ...],
  "volunteer": ["Activity 1", ...],
  "interests": ["Interest 1", ...],
  "coursework": ["Course 1", ...],
  "competitions": ["Competition 1", ...]
}"""

import logging as _logging

_logger = _logging.getLogger("margito.parser")


def _extract_structure_regex(text: str) -> Dict[str, object]:
    """Rule-based regex extraction — used as fallback when no LLM key is available."""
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

    achievements = _extract_section_bullets(sections.get("achievements", ""))
    leadership = _extract_section_bullets(sections.get("leadership", ""))
    training = _extract_section_bullets(sections.get("training", ""))
    publications = _extract_section_bullets(sections.get("publications", ""))
    volunteer = _extract_section_bullets(sections.get("volunteer", ""))
    interests = _extract_section_bullets(sections.get("interests", ""))
    coursework = _extract_section_bullets(sections.get("coursework", ""))
    competitions = _extract_section_bullets(sections.get("competitions", ""))
    references = _extract_section_bullets(sections.get("references", ""))

    custom_extras = _extract_from_custom_sections(sections)

    result: Dict[str, object] = {
        "name": _extract_name(text),
        "email": _extract_email(text),
        "phone": _extract_phone(text),
        "location": _extract_location(text),
        "summary": summary,
        "experience": experience,
        "education": education,
        "education_fields": education_fields,
        "projects": projects,
        "skills": skills,
        "certifications": certifications,
        "languages": languages,
        "links": links,
        "achievements": achievements,
        "leadership": leadership,
        "training": training,
        "publications": publications,
        "volunteer": volunteer,
        "interests": interests,
        "coursework": coursework,
        "competitions": competitions,
        "references": references,
    }
    if custom_extras:
        result["custom_sections"] = custom_extras
    return result


def _validate_llm_result(data: dict) -> Dict[str, object]:
    """Validate and normalize LLM output to match expected schema."""
    if not isinstance(data, dict):
        return {}

    out: Dict[str, object] = {}
    out["name"] = str(data.get("name") or "").strip()
    out["email"] = str(data.get("email") or "").strip()
    out["phone"] = str(data.get("phone") or "").strip()
    out["location"] = str(data.get("location") or "").strip()
    out["summary"] = str(data.get("summary") or "").strip()[:500]

    def _str_list(val) -> List[str]:
        if isinstance(val, list):
            return [str(x).strip() for x in val if x and str(x).strip()]
        return []

    out["experience"] = _str_list(data.get("experience"))[:10]
    out["education"] = _str_list(data.get("education"))[:6]

    ef = data.get("education_fields") or {}
    if isinstance(ef, dict):
        out["education_fields"] = {
            "education_level": str(ef.get("education_level") or "").strip() or None,
            "field_of_study": str(ef.get("field_of_study") or "").strip() or None,
            "education_institution": str(ef.get("education_institution") or "").strip() or None,
            "graduation_year": str(ef.get("graduation_year") or "").strip() or None,
        }
    else:
        out["education_fields"] = {
            "education_level": None, "field_of_study": None,
            "education_institution": None, "graduation_year": None,
        }

    projects_raw = data.get("projects") or []
    projects = []
    if isinstance(projects_raw, list):
        for p in projects_raw[:8]:
            if isinstance(p, dict):
                name = str(p.get("name") or "").strip()
                desc = str(p.get("description") or "").strip()[:500]
                link = str(p.get("link") or "").strip()
                if name:
                    projects.append({"name": name, "description": desc, "link": link})
            elif isinstance(p, str) and p.strip():
                projects.append({"name": p.strip()[:60], "description": p.strip()[:500], "link": ""})
    out["projects"] = projects

    out["skills"] = _str_list(data.get("skills"))
    out["certifications"] = _str_list(data.get("certifications"))
    out["languages"] = _str_list(data.get("languages"))

    links_raw = data.get("links") or {}
    if isinstance(links_raw, dict):
        out["links"] = {
            "linkedin": str(links_raw.get("linkedin") or "").strip(),
            "github": str(links_raw.get("github") or "").strip(),
            "portfolio": str(links_raw.get("portfolio") or "").strip(),
        }
    else:
        out["links"] = {"linkedin": "", "github": "", "portfolio": ""}

    out["achievements"] = _str_list(data.get("achievements"))
    out["leadership"] = _str_list(data.get("leadership"))
    out["training"] = _str_list(data.get("training"))
    out["publications"] = _str_list(data.get("publications"))
    out["volunteer"] = _str_list(data.get("volunteer"))
    out["interests"] = _str_list(data.get("interests"))
    out["coursework"] = _str_list(data.get("coursework"))
    out["competitions"] = _str_list(data.get("competitions"))
    out["references"] = _str_list(data.get("references"))

    return out


async def extract_structure(resume_text: str) -> Dict[str, object]:
    """
    LLM-powered resume extraction with regex fallback.

    Tries Groq (primary) → Gemini (fallback) → regex (no API key).
    Always returns a complete dict with all fields.
    """
    text = ensure_readable_text(resume_text)

    # ── Try LLM extraction ──
    try:
        from .llm_client import llm_json

        result = await llm_json(_EXTRACTION_SYSTEM, text, max_tokens=2000)
        if result and isinstance(result, dict) and result.get("name"):
            validated = _validate_llm_result(result)
            _logger.info("LLM resume extraction succeeded")
            return validated

        # If LLM returned something but no name, try regex fallback on the LLM output
        if result and isinstance(result, dict):
            validated = _validate_llm_result(result)
            # Fill any missing critical fields from regex
            regex_result = _extract_structure_regex(text)
            for key in ("name", "email", "phone", "location"):
                if not validated.get(key) and regex_result.get(key):
                    validated[key] = regex_result[key]
            # Always use LLM skills if available, else regex
            if not validated.get("skills"):
                validated["skills"] = regex_result.get("skills", [])
            # Always use LLM links if available, else regex
            if not any(validated.get("links", {}).values()):
                validated["links"] = regex_result.get("links", {"linkedin": "", "github": "", "portfolio": ""})
            _logger.info("LLM extraction partially succeeded, merged with regex")
            return validated

    except Exception as exc:
        _logger.warning("LLM resume extraction failed: %s", exc)

    # ── Regex fallback (no API key or LLM failed) ──
    _logger.info("Falling back to regex extraction")
    return _extract_structure_regex(text)
