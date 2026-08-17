import json
import sys
from pathlib import Path

base = Path("app/data")

tax = json.loads((base / "skill_taxonomy.json").read_text(encoding="utf-8"))
skills = {s.lower() for cat in tax["categories"] for s in cat["skills"]}
aliases = {k.lower(): v for k, v in tax.get("aliases", {}).items()}
alias_targets = {v.lower() for v in aliases.values()}
all_known = skills | alias_targets
print(f"categories: {len(tax['categories'])}, skills: {len(skills)}, aliases: {len(aliases)}")

roles = json.loads((base / "role_requirements.json").read_text(encoding="utf-8"))
print(f"roles: {len(roles)}")
ids = [r["id"] for r in roles]
assert len(ids) == len(set(ids)), "duplicate role ids"
cats = set(r["category"] for r in roles)
print(f"role categories ({len(cats)}): {sorted(cats)}")

missing = {}
for r in roles:
    mm = [s for s in r["required_skills"] if s.lower() not in all_known]
    if mm:
        missing[r["id"]] = mm
print("required skills missing from taxonomy:", json.dumps(missing, indent=1) if missing else "NONE")

res = json.loads((base / "learning_resources.json").read_text(encoding="utf-8"))
covered = {r["skill"].lower() for r in res}
print(f"resources: {len(res)} entries, skills covered: {len(covered)}")
print("taxonomy skills with curated resources:", len(skills & covered), "/", len(skills))

bad_alias = [a for a, t in aliases.items() if t.lower() not in skills and t.lower() not in alias_targets]
print("alias targets not in taxonomy:", bad_alias or "NONE")

# every skill referenced by any role's required or nice_to_have
all_role_skills = {s.lower() for r in roles for s in r["required_skills"] + r.get("nice_to_have", [])}
no_res = sorted(all_role_skills - covered)
print("role skills WITHOUT curated resources:", len(no_res), "->", no_res[:40])
