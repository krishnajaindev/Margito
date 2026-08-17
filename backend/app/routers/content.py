"""
Public content endpoints: role catalog, skill taxonomy, and platform stats.

These are unauthenticated because they expose only curated static content
(roles, skills, counts) — never user data. Frontend pickers and landing pages
consume these.
"""
import json
from pathlib import Path
from typing import Dict, List

from fastapi import APIRouter

from ..services.recommendation_engine import count_roles, role_catalog
from ..services.skill_extraction import skill_categories, taxonomy_stats

router = APIRouter(prefix="/content", tags=["content"])

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
RESOURCES_PATH = DATA_DIR / "learning_resources.json"


def _load_resources() -> List[Dict]:
    if not RESOURCES_PATH.exists():
        return []
    with open(RESOURCES_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data if isinstance(data, list) else []


@router.get("/roles")
async def get_roles() -> List[Dict]:
    """Full role catalog with requirements."""
    return role_catalog()


@router.get("/skills")
async def get_skills() -> Dict:
    """Skill taxonomy grouped by category (with aliases)."""
    return {"categories": skill_categories()}


@router.get("/resources")
async def get_resources() -> List[Dict]:
    """Curated learning resources keyed by skill."""
    return _load_resources()


@router.get("/stats")
async def get_stats() -> Dict:
    """Platform content stats for landing/dashboard surfaces."""
    categories = skill_categories()
    skills_count = sum(len(c.get("skills", [])) for c in categories)
    return {
        "roles": count_roles(),
        "categories": len(categories),
        "skills": skills_count,
        "resources": len(_load_resources()),
    }
