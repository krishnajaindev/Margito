"""
Professional ATS Resume Builder — industry-best PDF generation.

Based on VitaeKit Modern + MySuperResume Meridian + industry research:
  - CENTERED premium header: name 20pt bold, contact 10pt, links 9.5pt
  - Navy accent divider under header
  - LEFT-ALIGNED body sections with accent-underlined section headers
  - Calibri font (industry #1), 10pt body, tight margins for max density
  - Single column, standard round bullets, no graphics
  - Dynamic section ordering based on candidate strength
  - Skills grouped by category with labels
  - Projects with tech stack on same line as name
"""
import io
import logging
import os
import platform
import re
from typing import Dict, List, Optional

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, HRFlowable,
)

from .llm_client import llm_json

logger = logging.getLogger("margito.resume_builder")

# ─── Colors ─────────────────────────────────────────────────────
# Monochromatic with single restrained navy accent
COLOR_NAME = colors.HexColor("#111827")      # near-black for name
COLOR_HEADING = colors.HexColor("#1f2937")   # dark gray section headers
COLOR_BODY = colors.black                     # pure black body
COLOR_MUTED = colors.HexColor("#4b5563")     # gray for dates/company
COLOR_ACCENT = colors.HexColor("#1e3a5f")    # deep navy accent (restrained)
COLOR_LINKS = colors.HexColor("#2563eb")     # blue for links
COLOR_CATEGORY = colors.HexColor("#374151")  # dark gray for skill category labels


# ─── Font Registration ──────────────────────────────────────────

def _register_fonts():
    font_map = {"Calibri": None, "Calibri-Bold": None, "Calibri-Italic": None}

    if platform.system() == "Windows":
        fonts_dir = os.path.join(os.environ.get("WINDIR", "C:\\Windows"), "Fonts")
        candidates = {
            "Calibri": os.path.join(fonts_dir, "Calibri.ttf"),
            "Calibri-Bold": os.path.join(fonts_dir, "Calibrib.ttf"),
            "Calibri-Italic": os.path.join(fonts_dir, "Calibrii.ttf"),
        }
        for name, path in candidates.items():
            if os.path.isfile(path):
                try:
                    pdfmetrics.registerFont(TTFont(name, path))
                    font_map[name] = name
                except Exception:
                    pass

    if font_map["Calibri"] is None:
        font_map["Calibri"] = "Helvetica"
        font_map["Calibri-Bold"] = "Helvetica-Bold"
        font_map["Calibri-Italic"] = "Helvetica-Oblique"

    return font_map


_FONTS = _register_fonts()
FONT = _FONTS["Calibri"]
FONT_BOLD = _FONTS["Calibri-Bold"]
FONT_ITALIC = _FONTS["Calibri-Italic"]


# ─── Formatting Constants ───────────────────────────────────────
# Industry-best sizing from master prompt research:
#   Name: 20pt bold, Section: 10.5pt bold, Body: 10pt, Bullet: 10pt
#   Margins: 0.6" top/bottom, 0.6" left/right (tight for density)
#   Line height: 1.15 body, 1.25 sections

PAGE_WIDTH, PAGE_HEIGHT = letter
MARGIN_LR = 0.6 * inch
MARGIN_TB = 0.55 * inch
CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN_LR

# Font sizes — master prompt hierarchy
NAME_SIZE = 20
CONTACT_SIZE = 9.5
LINK_SIZE = 9
TITLE_SIZE = 10          # professional title under name
SECTION_SIZE = 10.5
BODY_SIZE = 10
BULLET_SIZE = 10
SMALL_SIZE = 9.5
JOB_META_SIZE = 9.5
SKILL_CAT_SIZE = 9.5     # skill category label
SKILL_VAL_SIZE = 10      # skill values

# Spacing — master prompt tight spacing for density
LINE_HEIGHT = 1.15
SECTION_SPACING = 8      # between sections
ENTRY_SPACING = 5        # between experience/education entries
BULLET_SPACING = 1.5     # between bullets
HEADING_GAP = 3          # section heading to content


# ─── LLM Optimization ───────────────────────────────────────────

_OPTIMIZE_SYSTEM = """You are an **elite technical resume strategist, ATS optimization specialist, and senior engineering recruiter** with 15+ years of experience.

Your task is to **engineer a complete, one-page, industry-level software engineering resume** that is ATS-compatible, recruiter-friendly, technically credible, and optimized for the target role.

═══ RULES ═══

1. You MUST treat the user's provided data as the primary source of truth
2. You may rewrite weak wording, improve grammar, improve bullet structure, improve technical terminology, reorganize sections, remove redundancy, improve keyword placement, convert responsibilities into achievement-oriented statements, improve project descriptions, and improve professional tone
3. You MUST NOT invent employers, job titles, technologies, certifications, metrics, team sizes, percentages, or any factual claims not supported by the source data
4. If a metric is not available, DO NOT fabricate one — use a strong qualitative result instead

═══ RESUME OBJECTIVE ═══

The resume should communicate within seconds:
- Who is this candidate?
- What technical role are they targeting?
- What technologies do they know?
- What have they actually built?
- What evidence demonstrates their ability?

═══ EXPERIENCE BULLETS (MOST IMPORTANT) ═══

Every strong bullet MUST follow: ACTION + TECHNICAL WORK + CONTEXT + RESULT

- START every bullet with a power verb: Led, Architected, Built, Designed, Implemented, Optimized, Delivered, Spearheaded, Launched, Engineered, Migrated, Automated, Reduced, Increased, Scaled, Streamlined, Refactored, Debugged, Validated, Configured, Analyzed
- QUANTIFY everything when the source provides it: "Reduced API latency by 60%" not "Improved API performance"
- Keep each bullet under 25 words
- Use present tense for current roles, past tense for previous roles
- Remove ALL filler: "Responsible for", "Helped to", "Assisted with", "Worked on"
- Never repeatedly use the same verb across multiple bullets
- Every bullet must provide NEW information — do not repeat the same technology unless context differs

═══ PROFESSIONAL SUMMARY ═══

2-3 lines maximum (~45-65 words). Include:
- Years of experience and core expertise
- 2-3 strongest technologies
- 1 major quantified achievement if available
- Career focus aligned with target role

AVOID meaningless phrases: "hardworking", "passionate", "highly motivated", "results-driven", "team player", "dynamic professional"

═══ SKILLS ═══

Group logically by category with LABELS:
- Languages: Python, JavaScript, TypeScript, SQL
- Frontend: React, Next.js, Tailwind CSS
- Backend: Node.js, FastAPI, Express.js
- Databases: PostgreSQL, MongoDB, Redis
- Cloud & DevOps: AWS, Docker, CI/CD
- Testing: Playwright, Jest
- Tools: Git, GitHub, VS Code

Order skills by: (1) target job requirements, (2) candidate's strongest skills, (3) skills demonstrated in projects/experience
Only include categories relevant to the candidate. Do NOT create a giant keyword dump.

═══ PROJECTS ═══

For each significant project provide:
- Project name
- Technology stack
- 2-3 bullets using: Built/Engineered/Designed + WHAT + USING WHAT + WHY/IMPACT

Prioritize projects demonstrating: real engineering complexity, relevant technologies, backend/frontend depth, AI/ML integration, database usage, API integration, authentication, testing, deployment, system design

2-4 strong projects are preferable to 6-8 weak projects.

═══ EDUCATION ═══

Include: Institution, Degree/Major, Graduation date, CGPA if strong/relevant
Do NOT include high school unless materially helpful.

═══ CERTIFICATIONS ═══

Format: Certification Name — Issuing Organization | Year
Only include meaningful certifications. Do not list random participation certificates.

═══ SECTION ORDER ═══

Dynamically reorder sections based on candidate strength:
- Strong professional experience → Header → Summary → Experience → Skills → Projects → Education
- Student with no substantial experience → Header → Education → Skills → Projects → Internships → Achievements

Use standard ATS-readable headings: SUMMARY, EDUCATION, EXPERIENCE, TECHNICAL SKILLS, PROJECTS, CERTIFICATIONS, ACHIEVEMENTS

═══ KEYWORD OPTIMIZATION ═══

If a job description is provided:
1. Identify required/preferred technologies, languages, frameworks, databases, cloud tech, testing frameworks
2. Naturally incorporate matching terms into summary, skills, experience, projects
3. Do NOT keyword-stuff — every keyword must be truthful
4. Reposition truthful experience toward the target role without fabricating

═══ DATE FORMAT ═══

Use MMM YYYY consistently: Jun 2026 – Present, Jul 2024 – May 2026, Expected 2027

═══ WRITING STYLE ═══

- Technically confident, concise, precise, mature, engineering-oriented, evidence-driven
- Avoid: "passionate about technology", "hardworking individual", "quick learner", "enthusiastic developer", "seeking an opportunity to utilize my skills"

═══ OUTPUT ═══

Return a SINGLE valid JSON object with this EXACT structure. No text outside JSON. No markdown. No code fences. Just raw JSON:

{
  "name": "Full Name",
  "title": "Professional Title (e.g. Senior Software Engineer)",
  "years_of_experience": 5,
  "email": "email@example.com",
  "phone": "+1 xxx xxx xxxx",
  "location": "City, State/Country",
  "linkedin": "linkedin.com/in/username",
  "github": "github.com/username",
  "website": "personal website or empty string",
  "summary": "2-3 line professional summary (45-65 words). Start with years of experience + core expertise. Include strongest technologies. End with career focus.",
  "experience": [
    "Job Title | Company Name | Mon YYYY - Mon YYYY\\n- Bullet 1 with quantified impact\\n- Bullet 2 with technical accomplishment\\n- Bullet 3 with result"
  ],
  "education": ["Degree in Field | Institution | Year | CGPA if strong"],
  "skills": ["Category: Skill1, Skill2, Skill3", "Category: Skill4, Skill5"],
  "projects": [
    "Project Name | Tech Stack\\n- Impact and metrics"
  ],
  "certifications": ["Cert Name — Issuing Organization | Year"],
  "languages": ["Language (Proficiency)"]
}

CRITICAL: Every experience bullet MUST start with a unique power verb. Every bullet MUST be under 25 words. Quantify where the source provides metrics. Never fabricate."""


def _normalize_string_list(items) -> list:
    if not items:
        return []
    result = []
    for item in items:
        if isinstance(item, str):
            s = item.strip()
            if s:
                result.append(s)
        elif isinstance(item, dict):
            name = item.get("name") or item.get("title") or item.get("label") or ""
            if name:
                result.append(str(name).strip())
        elif item is not None:
            s = str(item).strip()
            if s:
                result.append(s)
    return result


async def _optimize_content(data: Dict, job_description: Optional[str] = None) -> Dict:
    parts = []
    parts.append(f"Name: {data.get('name', 'Not provided')}")
    parts.append(f"Email: {data.get('email', 'Not provided')}")
    parts.append(f"Phone: {data.get('phone', 'Not provided')}")
    parts.append(f"Location: {data.get('location', 'Not provided')}")
    parts.append(f"LinkedIn: {data.get('linkedin', 'Not provided')}")
    parts.append(f"GitHub: {data.get('github', 'Not provided')}")
    parts.append(f"Website: {data.get('website', 'Not provided')}")
    parts.append(f"\nProfessional Summary:\n{data.get('summary', 'Not provided')}")
    parts.append(f"\nCurrent Title: {data.get('title', 'Not provided')}")
    parts.append(f"\nExperience ({data.get('years_of_experience', 'N/A')} years):")
    for exp in _normalize_string_list(data.get("experience") or []):
        parts.append(f"  {exp}")
    parts.append(f"\nEducation:")
    for edu in _normalize_string_list(data.get("education") or []):
        parts.append(f"  {edu}")
    parts.append(f"\nSkills: {', '.join(_normalize_string_list(data.get('skills') or []))}")
    parts.append(f"\nProjects:")
    for proj in data.get("projects") or []:
        if isinstance(proj, dict):
            parts.append(f"  {proj.get('name', '')} - {proj.get('description', '')} [{proj.get('tech', '')}]")
        elif isinstance(proj, str):
            parts.append(f"  {proj}")
    parts.append(f"\nCertifications: {', '.join(_normalize_string_list(data.get('certifications') or []))}")
    parts.append(f"\nLanguages: {', '.join(_normalize_string_list(data.get('languages') or []))}")
    # Extended sections
    for section_name in ("achievements", "leadership", "training", "publications",
                         "volunteer", "coursework", "competitions", "interests"):
        items = _normalize_string_list(data.get(section_name) or [])
        if items:
            label = section_name.replace("_", " ").title()
            parts.append(f"\n{label}:")
            for item in items:
                parts.append(f"  {item}")

    user_prompt = "\n".join(parts)
    if job_description:
        user_prompt += f"\n\nTarget job description (optimize for these keywords):\n{job_description[:3000]}"
    target_role = data.get("target_role") or data.get("title") or ""
    if target_role:
        user_prompt += f"\n\nTarget role: {target_role}"
    user_prompt += "\n\nReturn the optimized resume as JSON."

    result = await llm_json(_OPTIMIZE_SYSTEM, user_prompt, max_tokens=3500)
    if result and isinstance(result, dict) and result.get("name"):
        for key in ("skills", "certifications", "languages", "education"):
            if key in result:
                result[key] = _normalize_string_list(result[key])
        if "experience" in result:
            result["experience"] = [e if isinstance(e, str) else str(e) for e in result["experience"]]
        if "projects" in result:
            result["projects"] = [p if isinstance(p, str) else str(p) for p in result["projects"]]
        return result

    return _fallback_content(data)


def _fallback_content(data: Dict) -> Dict:
    return {
        "name": data.get("name") or "Your Name",
        "title": data.get("title") or "",
        "email": data.get("email") or "",
        "phone": data.get("phone") or "",
        "location": data.get("location") or "",
        "linkedin": data.get("linkedin") or "",
        "github": data.get("github") or "",
        "website": data.get("website") or "",
        "summary": data.get("summary") or "",
        "experience": _normalize_string_list(data.get("experience") or []),
        "education": _normalize_string_list(data.get("education") or []),
        "skills": _normalize_string_list(data.get("skills") or []),
        "projects": _normalize_string_list(data.get("projects") or []),
        "certifications": _normalize_string_list(data.get("certifications") or []),
        "languages": _normalize_string_list(data.get("languages") or []),
        "achievements": _normalize_string_list(data.get("achievements") or []),
        "leadership": _normalize_string_list(data.get("leadership") or []),
        "training": _normalize_string_list(data.get("training") or []),
        "publications": _normalize_string_list(data.get("publications") or []),
        "volunteer": _normalize_string_list(data.get("volunteer") or []),
        "coursework": _normalize_string_list(data.get("coursework") or []),
        "competitions": _normalize_string_list(data.get("competitions") or []),
    }


# ─── PDF Styles ─────────────────────────────────────────────────

def _build_styles():
    return {
        # ── HEADER: centered name ──
        "name": ParagraphStyle(
            "Name",
            fontName=FONT_BOLD,
            fontSize=NAME_SIZE,
            leading=NAME_SIZE * 1.15,
            textColor=COLOR_NAME,
            alignment=TA_CENTER,
            spaceAfter=2,
        ),
        # ── Professional title under name ──
        "title": ParagraphStyle(
            "Title",
            fontName=FONT,
            fontSize=TITLE_SIZE,
            leading=TITLE_SIZE * 1.3,
            textColor=COLOR_MUTED,
            alignment=TA_CENTER,
            spaceAfter=2,
        ),
        # ── Contact line ──
        "contact": ParagraphStyle(
            "Contact",
            fontName=FONT,
            fontSize=CONTACT_SIZE,
            leading=CONTACT_SIZE * 1.3,
            textColor=COLOR_MUTED,
            alignment=TA_CENTER,
            spaceAfter=1,
        ),
        # ── Links line ──
        "links": ParagraphStyle(
            "Links",
            fontName=FONT,
            fontSize=LINK_SIZE,
            leading=LINK_SIZE * 1.3,
            textColor=COLOR_LINKS,
            alignment=TA_CENTER,
            spaceAfter=1,
        ),
        # ── Section heading (left-aligned) ──
        "section": ParagraphStyle(
            "Section",
            fontName=FONT_BOLD,
            fontSize=SECTION_SIZE,
            leading=SECTION_SIZE * 1.2,
            textColor=COLOR_HEADING,
            spaceBefore=SECTION_SPACING,
            spaceAfter=HEADING_GAP,
        ),
        # ── Body text ──
        "body": ParagraphStyle(
            "Body",
            fontName=FONT,
            fontSize=BODY_SIZE,
            leading=BODY_SIZE * LINE_HEIGHT,
            textColor=COLOR_BODY,
            spaceAfter=3,
        ),
        # ── Bullet points ──
        "bullet": ParagraphStyle(
            "Bullet",
            fontName=FONT,
            fontSize=BULLET_SIZE,
            leading=BULLET_SIZE * LINE_HEIGHT,
            textColor=COLOR_BODY,
            leftIndent=12,
            firstLineIndent=-7,
            spaceAfter=BULLET_SPACING,
        ),
        # ── Job header (company name bold) ──
        "job_header": ParagraphStyle(
            "JobHeader",
            fontName=FONT_BOLD,
            fontSize=BODY_SIZE,
            leading=BODY_SIZE * 1.2,
            textColor=COLOR_BODY,
            spaceAfter=1,
        ),
        # ── Job meta (title | dates | location) ──
        "job_meta": ParagraphStyle(
            "JobMeta",
            fontName=FONT,
            fontSize=JOB_META_SIZE,
            leading=JOB_META_SIZE * 1.25,
            textColor=COLOR_MUTED,
            spaceAfter=2,
        ),
        # ── Skills paragraph ──
        "skills": ParagraphStyle(
            "Skills",
            fontName=FONT,
            fontSize=SKILL_VAL_SIZE,
            leading=SKILL_VAL_SIZE * LINE_HEIGHT,
            textColor=COLOR_BODY,
            spaceAfter=2,
        ),
        # ── Skill category label (bold) ──
        "skill_cat": ParagraphStyle(
            "SkillCat",
            fontName=FONT_BOLD,
            fontSize=SKILL_CAT_SIZE,
            leading=SKILL_CAT_SIZE * 1.3,
            textColor=COLOR_CATEGORY,
            spaceAfter=1,
        ),
        # ── Education entry ──
        "education": ParagraphStyle(
            "Education",
            fontName=FONT,
            fontSize=BODY_SIZE,
            leading=BODY_SIZE * 1.25,
            textColor=COLOR_BODY,
            spaceAfter=2,
        ),
        # ── Certification bullet ──
        "cert": ParagraphStyle(
            "Cert",
            fontName=FONT,
            fontSize=SMALL_SIZE,
            leading=SMALL_SIZE * 1.25,
            textColor=COLOR_BODY,
            leftIndent=12,
            firstLineIndent=-7,
            spaceAfter=1.5,
        ),
    }


# ─── Helpers ────────────────────────────────────────────────────

def _esc(text: str) -> str:
    if not text:
        return ""
    return (text
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def _section_rule() -> HRFlowable:
    """Thin navy accent line under section header."""
    return HRFlowable(
        width="100%", thickness=0.7, color=COLOR_ACCENT,
        spaceBefore=0, spaceAfter=4,
    )


def _parse_exp_entry(entry: str, styles: dict) -> list:
    """Parse 'Title | Company | Dates\\n- bullet1\\n- bullet2' into flowables."""
    elements = []
    lines = entry.strip().split("\n")
    header = lines[0].strip() if lines else entry.strip()

    # Parse header: Company (bold) | Title, Dates (muted)
    parts = re.split(r"\s*\|\s*", header)
    if len(parts) >= 3:
        # Company | Title | Dates
        company = parts[0].strip()
        title = parts[1].strip()
        dates = " | ".join(p.strip() for p in parts[2:])
        elements.append(Paragraph(
            f"<b>{_esc(company)}</b>",
            styles["job_header"],
        ))
        elements.append(Paragraph(
            f"{_esc(title)} &nbsp;&nbsp; <font color='#4b5563'>{_esc(dates)}</font>",
            styles["job_meta"],
        ))
    elif len(parts) == 2:
        # Title | Company/Dates
        elements.append(Paragraph(f"<b>{_esc(parts[0].strip())}</b>", styles["job_header"]))
        elements.append(Paragraph(_esc(parts[1].strip()), styles["job_meta"]))
    else:
        elements.append(Paragraph(f"<b>{_esc(header)}</b>", styles["job_header"]))

    for line in lines[1:]:
        line = line.strip()
        if line.startswith(("-", "•", "*")):
            line = line.lstrip("-•* ").strip()
        if line:
            elements.append(Paragraph(f"\u2022  {_esc(line)}", styles["bullet"]))

    elements.append(Spacer(1, ENTRY_SPACING))
    return elements


def _parse_skills_grouped(skills: list, styles: dict) -> list:
    """Parse skills with 'Category: Skill1, Skill2' format into grouped display."""
    elements = []
    categorized = []
    uncategorized = []

    for skill in skills:
        if isinstance(skill, str) and ":" in skill:
            cat, vals = skill.split(":", 1)
            categorized.append((cat.strip(), vals.strip()))
        else:
            uncategorized.append(str(skill).strip())

    for cat, vals in categorized:
        elements.append(Paragraph(
            f"<b>{_esc(cat)}:</b>  {_esc(vals)}",
            styles["skills"],
        ))

    if uncategorized:
        elements.append(Paragraph(
            " &nbsp;|&nbsp; ".join(_esc(s) for s in uncategorized),
            styles["skills"],
        ))

    return elements


# ─── Dynamic Section Ordering ───────────────────────────────────

def _determine_section_order(content: Dict) -> list:
    """Determine optimal section order based on candidate strength."""
    has_experience = bool(content.get("experience"))
    has_projects = bool(content.get("projects"))
    has_education = bool(content.get("education"))
    has_skills = bool(content.get("skills"))
    has_certs = bool(content.get("certifications"))
    has_summary = bool(content.get("summary"))
    has_langs = bool(content.get("languages"))

    # Extended sections
    has_achievements = bool(content.get("achievements"))
    has_leadership = bool(content.get("leadership"))
    has_training = bool(content.get("training"))
    has_publications = bool(content.get("publications"))
    has_volunteer = bool(content.get("volunteer"))
    has_coursework = bool(content.get("coursework"))
    has_competitions = bool(content.get("competitions"))

    # Count experience entries to determine strength
    exp_count = len(content.get("experience") or [])
    is_experienced = exp_count >= 2

    sections = []

    if has_summary:
        sections.append("summary")

    if is_experienced:
        # Experienced: Experience → Skills → Projects → Education
        if has_experience:
            sections.append("experience")
        if has_skills:
            sections.append("skills")
        if has_projects:
            sections.append("projects")
        if has_education:
            sections.append("education")
    else:
        # Student/early-career: Education → Skills → Projects → Experience
        if has_education:
            sections.append("education")
        if has_skills:
            sections.append("skills")
        if has_projects:
            sections.append("projects")
        if has_experience:
            sections.append("experience")

    # Extended sections after core
    if has_achievements:
        sections.append("achievements")
    if has_leadership:
        sections.append("leadership")
    if has_competitions:
        sections.append("competitions")
    if has_publications:
        sections.append("publications")
    if has_training:
        sections.append("training")
    if has_coursework:
        sections.append("coursework")
    if has_volunteer:
        sections.append("volunteer")
    if has_certs:
        sections.append("certifications")
    if has_langs:
        sections.append("languages")

    return sections


# ─── Build Resume ───────────────────────────────────────────────

def _build_flowables(content: Dict, styles: dict) -> list:
    elements = []

    # ══════════════════════════════════════════════════════════════
    # CENTERED HEADER
    # ══════════════════════════════════════════════════════════════
    name = content.get("name") or "Your Name"
    elements.append(Paragraph(_esc(name), styles["name"]))

    # Professional title (if provided)
    if content.get("title"):
        elements.append(Paragraph(_esc(content["title"]), styles["title"]))

    # Contact line: email | phone | location
    contact_parts = []
    if content.get("email"):
        contact_parts.append(_esc(content["email"]))
    if content.get("phone"):
        contact_parts.append(_esc(content["phone"]))
    if content.get("location"):
        contact_parts.append(_esc(content["location"]))
    if contact_parts:
        elements.append(Paragraph("  &nbsp;|&nbsp;  ".join(contact_parts), styles["contact"]))

    # Links: linkedin | github | website
    link_parts = []
    if content.get("linkedin"):
        link_parts.append(_esc(content["linkedin"]))
    if content.get("github"):
        link_parts.append(_esc(content["github"]))
    if content.get("website"):
        link_parts.append(_esc(content["website"]))
    if link_parts:
        elements.append(Paragraph("  &nbsp;|&nbsp;  ".join(link_parts), styles["links"]))

    # ── Navy accent divider under header ──
    elements.append(Spacer(1, 3))
    elements.append(HRFlowable(
        width="100%", thickness=1.2, color=COLOR_ACCENT,
        spaceBefore=0, spaceAfter=4,
    ))

    # ══════════════════════════════════════════════════════════════
    # BODY SECTIONS — dynamically ordered
    # ══════════════════════════════════════════════════════════════
    section_order = _determine_section_order(content)

    for section in section_order:
        if section == "summary":
            elements.append(Paragraph("Professional Summary", styles["section"]))
            elements.append(_section_rule())
            elements.append(Paragraph(_esc(content["summary"]), styles["body"]))

        elif section == "experience":
            experience = content.get("experience") or []
            elements.append(Paragraph("Experience", styles["section"]))
            elements.append(_section_rule())
            for exp in experience:
                if isinstance(exp, str):
                    elements.extend(_parse_exp_entry(exp, styles))
                elif isinstance(exp, dict):
                    header = f"{exp.get('title', '')} | {exp.get('company', '')} | {exp.get('dates', '')}"
                    entry_lines = [header]
                    for b in (exp.get("bullets") or []):
                        entry_lines.append(f"- {b}")
                    elements.extend(_parse_exp_entry("\n".join(entry_lines), styles))

        elif section == "skills":
            skills = content.get("skills") or []
            elements.append(Paragraph("Technical Skills", styles["section"]))
            elements.append(_section_rule())
            elements.extend(_parse_skills_grouped(skills, styles))

        elif section == "projects":
            projects = content.get("projects") or []
            elements.append(Paragraph("Projects", styles["section"]))
            elements.append(_section_rule())
            for proj in projects:
                if isinstance(proj, str):
                    plines = proj.strip().split("\n")
                    pheader = plines[0].strip()
                    pparts = re.split(r"\s*\|\s*", pheader)
                    pname = pparts[0].strip()
                    tech = " | ".join(p.strip() for p in pparts[1:]) if len(pparts) > 1 else ""

                    heading = f"<b>{_esc(pname)}</b>"
                    if tech:
                        heading += f"  <font color='#4b5563'>{_esc(tech)}</font>"
                    elements.append(Paragraph(heading, styles["job_header"]))

                    for pl in plines[1:]:
                        pl = pl.strip()
                        if pl.startswith(("-", "•", "*")):
                            pl = pl.lstrip("-•* ").strip()
                        if pl:
                            elements.append(Paragraph(f"\u2022  {_esc(pl)}", styles["bullet"]))
                    elements.append(Spacer(1, ENTRY_SPACING))
                elif isinstance(proj, dict):
                    heading = f"<b>{_esc(proj.get('name', 'Project'))}</b>"
                    if proj.get("tech"):
                        heading += f"  <font color='#4b5563'>{_esc(proj['tech'])}</font>"
                    elements.append(Paragraph(heading, styles["job_header"]))
                    if proj.get("description"):
                        elements.append(Paragraph(_esc(proj["description"]), styles["body"]))
                    elements.append(Spacer(1, ENTRY_SPACING))

        elif section == "education":
            education = content.get("education") or []
            elements.append(Paragraph("Education", styles["section"]))
            elements.append(_section_rule())
            for edu in education:
                if isinstance(edu, str):
                    eparts = re.split(r"\s*\|\s*", edu.strip())
                    if len(eparts) >= 2:
                        degree = eparts[0].strip()
                        meta = " | ".join(p.strip() for p in eparts[1:])
                        elements.append(Paragraph(
                            f"<b>{_esc(degree)}</b>  &nbsp;&nbsp; "
                            f"<font color='#4b5563'>{_esc(meta)}</font>",
                            styles["education"],
                        ))
                    else:
                        elements.append(Paragraph(_esc(edu), styles["education"]))
                    elements.append(Spacer(1, 2))

        elif section == "certifications":
            certs = content.get("certifications") or []
            elements.append(Paragraph("Certifications", styles["section"]))
            elements.append(_section_rule())
            for cert in certs:
                if isinstance(cert, str):
                    elements.append(Paragraph(f"\u2022  {_esc(cert)}", styles["cert"]))

        elif section == "languages":
            langs = content.get("languages") or []
            elements.append(Paragraph("Languages", styles["section"]))
            elements.append(_section_rule())
            elements.append(Paragraph(
                " &nbsp;|&nbsp; ".join(_esc(l) for l in langs),
                styles["skills"],
            ))

        elif section in ("achievements", "leadership", "training", "publications",
                         "volunteer", "coursework", "competitions"):
            items = content.get(section) or []
            if items:
                label = section.replace("_", " ").title()
                elements.append(Paragraph(_esc(label), styles["section"]))
                elements.append(_section_rule())
                for item in items:
                    if isinstance(item, str):
                        elements.append(Paragraph(f"\u2022  {_esc(item)}", styles["cert"]))

    return elements


# ─── PDF Generation ─────────────────────────────────────────────

def generate_resume_pdf(content: Dict) -> bytes:
    """Generate industry-best ATS resume PDF.

    Centered premium header with navy accent divider.
    Left-aligned body sections with accent-underlined headers.
    Dynamic section ordering. Calibri font, tight margins for density.
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=MARGIN_LR,
        rightMargin=MARGIN_LR,
        topMargin=MARGIN_TB,
        bottomMargin=MARGIN_TB,
    )

    styles = _build_styles()
    elements = _build_flowables(content, styles)
    doc.build(elements)

    buf.seek(0)
    return buf.read()


# ─── Public API ─────────────────────────────────────────────────

async def build_ats_resume(
    data: Dict,
    job_description: Optional[str] = None,
) -> bytes:
    content = await _optimize_content(data, job_description)
    return generate_resume_pdf(content)
