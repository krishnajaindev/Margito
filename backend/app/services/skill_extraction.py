"""
Skill normalization against `data/skill_taxonomy.json`.

Order of matching for each raw input skill:
1. exact match on canonical skill name (case-insensitive)
2. alias lookup (e.g. "js" -> JavaScript)
3. substring match on canonical names
4. fallback: title-cased raw input (uncategorized)

Returns (normalized_names, categories).
"""
import json
from pathlib import Path
from typing import List, Tuple

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
TAXONOMY_PATH = DATA_DIR / "skill_taxonomy.json"

_cache: dict | None = None


def _load_taxonomy() -> dict:
    global _cache
    if _cache is not None:
        return _cache
    if not TAXONOMY_PATH.exists():
        _cache = {"categories": [], "aliases": {}}
        return _cache
    with open(TAXONOMY_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    categories = data.get("categories", []) if isinstance(data, dict) else []
    aliases = data.get("aliases", {}) if isinstance(data, dict) else {}
    _cache = {"categories": categories, "aliases": aliases}
    return _cache


def _canon_map() -> dict:
    """lower-cased skill name -> (canonical name, category name)"""
    tax = _load_taxonomy()
    canon = {}
    for cat in tax["categories"]:
        cat_name = cat.get("name")
        for s in cat.get("skills", []):
            canon[s.lower()] = (s, cat_name)
    return canon


def normalize_skills(input_skills: List[str]) -> Tuple[List[str], List[str]]:
    """
    Returns (normalized_skill_names, categories_detected).
    """
    tax = _load_taxonomy()
    canon = _canon_map()
    aliases = {str(k).lower(): str(v) for k, v in tax.get("aliases", {}).items()}

    normalized = []
    detected_cats = set()

    for raw in input_skills:
        if not raw:
            continue
        key = raw.strip().lower()

        resolved = None
        # 1. exact canonical match
        if key in canon:
            resolved = canon[key]
        # 2. alias match (resolve alias -> canonical key)
        if resolved is None and key in aliases:
            canonical_key = aliases[key].lower()
            if canonical_key in canon:
                resolved = canon[canonical_key]
            else:
                normalized.append(aliases[key])
                continue
        # 3. substring match — prefer the shortest canonical name that fits,
        #    so "react" resolves to React before anything longer.
        if resolved is None:
            candidates = [k for k, (s, _c) in canon.items() if k in key or key in k]
            if candidates:
                best = min(candidates, key=len)
                resolved = canon[best]
        if resolved is None:
            # 4. fallback: title-case the raw skill
            normalized.append(raw.strip().title())
            continue

        name, cat = resolved
        normalized.append(name)
        detected_cats.add(cat)

    return list(dict.fromkeys(normalized)), sorted(detected_cats)


def skill_categories() -> list:
    """The raw list of category dicts from the taxonomy."""
    return _load_taxonomy().get("categories", [])


def taxonomy_stats() -> dict:
    """Counts for content endpoints: categories, skills, aliases."""
    tax = _load_taxonomy()
    categories = tax.get("categories", [])
    skills_count = sum(len(c.get("skills", [])) for c in categories)
    return {
        "categories": len(categories),
        "skills": skills_count,
        "aliases": len(tax.get("aliases", {})),
    }
