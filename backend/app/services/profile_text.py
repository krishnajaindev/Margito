"""Build a plain-text summary of a user profile for embedding / matching."""


def build_profile_text(profile) -> str:
    parts = [profile.name or ""]
    if profile.career_stage:
        parts.append(f"Career stage: {profile.career_stage}")
    if profile.years_of_experience is not None:
        parts.append(f"Years of experience: {profile.years_of_experience}")
    if profile.current_job_title:
        parts.append(f"Current/previous role: {profile.current_job_title}")
    if profile.target_seniority:
        parts.append(f"Target seniority: {profile.target_seniority}")
    if profile.education_level:
        parts.append(f"Education: {profile.education_level}")
    if profile.field_of_study:
        parts.append(f"Field of study: {profile.field_of_study}")
    if profile.education_institution:
        parts.append(f"Institution: {profile.education_institution}")
    if profile.career_goal:
        parts.append(f"Career goal: {profile.career_goal}")
    skill_names = [s.get("name") for s in (profile.skills or []) if s.get("name")]
    if skill_names:
        parts.append("Skills: " + ", ".join(skill_names))
    if profile.interests:
        parts.append("Interests: " + ", ".join(profile.interests))
    if profile.work_mode:
        parts.append("Preferred work mode: " + ", ".join(profile.work_mode))
    if profile.employment_type:
        parts.append("Preferred employment: " + ", ".join(profile.employment_type))
    for p in profile.projects or []:
        if isinstance(p, dict) and p.get("name"):
            desc = f" — {p['description']}" if p.get("description") else ""
            parts.append(f"Project: {p['name']}{desc}")
    if profile.certifications:
        parts.append("Certifications: " + ", ".join(profile.certifications))
    if profile.languages:
        parts.append("Languages: " + ", ".join(profile.languages))
    if profile.resume_text:
        parts.append(profile.resume_text)
    return "\n".join(p for p in parts if p).strip()
