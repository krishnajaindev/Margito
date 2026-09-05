"""
Data-driven roadmap generator.

Builds a 4-stage roadmap from the role catalog: Foundations, Core Skills,
Projects & Portfolio, Interview Prep. Every skill is guaranteed at least one
resource (curated where available, else a generic curated-search link), so
roadmaps are never empty.
"""
import functools
import json
from pathlib import Path
from typing import Dict, List, Tuple

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
ROLES_PATH = DATA_DIR / "role_requirements.json"
RESOURCES_PATH = DATA_DIR / "learning_resources.json"

FOUNDATION_SKILLS = {
    "python",
    "javascript",
    "typescript",
    "html",
    "css",
    "sql",
    "react",
    "node.js",
    "java",
    "go",
    "git",
    "linux",
    "statistics",
    "excel",
    "bash",
    "communication",
}


def _load_roles() -> List[Dict]:
    if not ROLES_PATH.exists():
        return []
    with open(ROLES_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data if isinstance(data, list) else []


def _load_resources() -> List[Dict]:
    if not RESOURCES_PATH.exists():
        return []
    with open(RESOURCES_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data if isinstance(data, list) else []


ROLES = _load_roles()
RESOURCES = _load_resources()


def _resources_map() -> Dict[str, List[Dict]]:
    return {r["skill"].lower(): r["resources"] for r in RESOURCES if r.get("skill")}


def _resources_for(skill: str, resource_map: Dict[str, List[Dict]]) -> List[Dict]:
    curated = resource_map.get(skill.lower())
    if curated:
        return curated
    query = skill.replace(" ", "+")
    return [
        {
            "title": f"Learn {skill} — curated courses & tutorials",
            "url": f"https://www.google.com/search?q=learn+{query}+course+tutorial",
        }
    ]


def _skill_texts(skills: List[str]) -> List[str]:
    """Lower-cased skill texts for membership tests (handles partial names)."""
    lowered = [s.lower() for s in skills]
    return lowered


@functools.lru_cache(maxsize=128)
def _generate_roadmap_cached(role_id: str, skills_tuple: Tuple[str, ...]) -> Dict:
    """Cached inner function — list converted to hashable tuple."""
    user_skills = list(skills_tuple)
    role = next((r for r in ROLES if r.get("id") == role_id), None)
    if not role:
        return {"role_id": role_id, "role_title": "Unknown", "stages": [], "percent_complete": 0.0}

    required = role.get("required_skills", [])
    resource_map = _resources_map()
    user_lower = [s.lower() for s in user_skills]

    foundations = [s for s in required if s.lower() in FOUNDATION_SKILLS]
    core = [s for s in required if s.lower() not in FOUNDATION_SKILLS]

    def stage(title, desc, skills, hours, extra_resources=None):
        resources = [r for s in skills for r in _resources_for(s, resource_map)]
        if extra_resources:
            resources = extra_resources + resources
        return {
            "title": title,
            "description": desc,
            "skills": skills,
            "resources": resources[:6],
            "estimated_hours": hours,
        }

    stages = []
    if foundations:
        stages.append(
            stage(
                "Foundations",
                "Basics and language fundamentals every candidate should know.",
                foundations,
                len(foundations) * 20,
            )
        )
    if core:
        stages.append(
            stage(
                "Core Skills",
                "Role-specific skills that define this job.",
                core,
                len(core) * 25,
            )
        )

    differentiators = role.get("nice_to_have", [])
    stages.append(
        stage(
            "Projects & Portfolio",
            "Build practical projects that prove the core skills above.",
            differentiators or required,
            40,
            extra_resources=[
                {"title": "Project Ideas", "url": "https://github.com/karan/Projects"},
            ],
        )
    )
    stages.append(
        stage(
            "Interview Prep",
            "Resume polishing, storycraft, and mock interviews.",
            ["Communication", "Resume Writing", "Mock Interviews"],
            15,
            extra_resources=[
                {"title": "Interview Tips", "url": "https://interviewing.io/"},
            ],
        )
    )

    matched = sum(1 for s in required if s.lower() in user_lower)
    percent = round(matched / len(required) * 100.0, 1) if required else 0.0

    return {
        "role_id": role.get("id"),
        "role_title": role.get("title"),
        "stages": stages,
        "percent_complete": percent,
    }


def generate_roadmap_for_role(role_id: str, user_skills: List[str]) -> Dict:
    """Public API — wraps the cached inner function with a hashable tuple key."""
    return _generate_roadmap_cached(role_id, tuple(sorted(user_skills)))


SKILL_PREFIX = "skill:"


def compute_progress(roadmap: Dict, completed: List[str]) -> float:
    """
    Return a skill-level completion percentage (0–100) for a roadmap.

    `completed` tokens may be:
      - skill-level tokens:  "skill:<name>"
      - legacy whole-stage titles (e.g. "Foundations"); these are expanded to
        mark every skill in that stage complete.

    A stage is treated as fully done when every one of its skills is present.
    """
    stages = roadmap.get("stages", [])
    if not stages:
        return 0.0
    stage_titles = {s["title"] for s in stages}
    completed_skills: set = set()
    for c in completed:
        if c.startswith(SKILL_PREFIX):
            completed_skills.add(c[len(SKILL_PREFIX):])
        elif c in stage_titles:
            stage = next((s for s in stages if s["title"] == c), None)
            if stage:
                completed_skills.update(stage.get("skills") or [])

    total = sum(len(s.get("skills") or []) for s in stages)
    if total == 0:
        return 0.0
    done = sum(1 for s in stages for sk in s.get("skills") or [] if sk in completed_skills)
    return round(done / total * 100.0, 1)


def normalize_completed(roadmap: Dict, completed: List[str]) -> List[str]:
    """Expand legacy whole-stage entries into skill-level tokens."""
    stages = roadmap.get("stages", [])
    stage_titles = {s["title"] for s in stages}
    out = list(completed)
    for c in list(completed):
        if c in stage_titles:
            stage = next((s for s in stages if s["title"] == c), None)
            if stage:
                for sk in stage.get("skills") or []:
                    token = SKILL_PREFIX + sk
                    if token not in out:
                        out.append(token)
    return out


def ordered_completed(roadmap: Dict, completed: List[str]) -> List[str]:
    """Return completed tokens in a stable order: skills following stage order, then extras."""
    completed_skills = {c[len(SKILL_PREFIX):] for c in completed if c.startswith(SKILL_PREFIX)}
    ordered: list = []
    seen: set = set()
    for stage in roadmap.get("stages", []):
        for sk in stage.get("skills") or []:
            if sk in completed_skills and SKILL_PREFIX + sk not in seen:
                seen.add(SKILL_PREFIX + sk)
                ordered.append(SKILL_PREFIX + sk)
    for c in completed:
        if c not in seen:
            seen.add(c)
            ordered.append(c)
    return ordered
