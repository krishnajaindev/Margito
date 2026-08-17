import logging
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import Profile, User
from ..deps import get_current_user
from ..models.resume import ResumeIn, ResumeOut, ResumeSubScores, ResumeUploadOut, ResumeExtract
from ..services.resume_parser import extract_text_from_bytes, ensure_readable_text, extract_structure
from ..services.resume_scorer import score_resume, enhance_suggestions

router = APIRouter(prefix="/resume", tags=["resume"])
logger = logging.getLogger(__name__)


def _to_out(res: dict, suggestions: list) -> ResumeOut:
    sub = ResumeSubScores(
        keyword_match=res["sub_scores"]["keyword_match"],
        formatting_parseability=res["sub_scores"]["formatting_parseability"],
        section_completeness=res["sub_scores"]["section_completeness"],
        action_verb_usage=res["sub_scores"]["action_verb_usage"],
        quantified_impact=res["sub_scores"]["quantified_impact"],
    )
    return ResumeOut(
        ats_score=res["ats_score"],
        sub_scores=sub,
        suggestions=suggestions,
        matched_keywords=res["matched_keywords"],
        parsed_sections=res["parsed_sections"],
    )


async def _save_analysis(db: AsyncSession, user_id: str, resume_text: str, analysis: dict):
    result = await db.execute(select(Profile).where(Profile.user_id == user_id))
    profile = result.scalar_one_or_none()
    if profile is None:
        profile = Profile(user_id=user_id, name="")
        db.add(profile)
    profile.resume_text = resume_text
    profile.resume_analysis = analysis
    await db.commit()


@router.post("/analyze", response_model=ResumeOut)
async def analyze_resume(
    payload: ResumeIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        res = score_resume(payload.resume_text, payload.job_description)
        suggestions = await enhance_suggestions(res, payload.resume_text, payload.job_description)
        analysis = res.copy()
        analysis["suggestions"] = suggestions
        await _save_analysis(db, user.id, payload.resume_text, analysis)
        return _to_out(res, suggestions)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Resume analysis failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to analyze resume.")


@router.get("/me", response_model=ResumeOut)
async def get_my_resume_analysis(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    result = await db.execute(select(Profile).where(Profile.user_id == user.id))
    profile = result.scalar_one_or_none()
    if profile is None or not profile.resume_analysis:
        raise HTTPException(status_code=404, detail="No resume analysis yet. Analyze your resume first.")
    analysis = profile.resume_analysis
    return _to_out(analysis, analysis.get("suggestions") or [])


@router.post("/upload", response_model=ResumeUploadOut)
async def upload_resume(
    file: UploadFile = File(...),
    job_description: str = Form(None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Upload a resume file (PDF / DOCX / TXT / MD). The file is parsed to text,
    structured data (skills, projects, education, links, …) is extracted, and
    an ATS score is computed over the whole document. Results are saved to the
    user's profile so the resume page and AI interview see them immediately.
    """
    try:
        data = await file.read()
        text = extract_text_from_bytes(file.filename, data)
        text = ensure_readable_text(text)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as exc:
        logger.warning("Resume file parse failed: %s", exc)
        raise HTTPException(status_code=400, detail="Could not parse this file.")

    try:
        structure = extract_structure(text)
        res = score_resume(text, job_description, structure=structure)
        suggestions = await enhance_suggestions(res, text, job_description)
        analysis = res.copy()
        analysis["suggestions"] = suggestions
        analysis["structure"] = structure
        await _save_analysis(db, user.id, text, analysis)
        return ResumeUploadOut(
            analysis=_to_out(res, suggestions),
            resume_text=text,
            structure=ResumeExtract(**structure),
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Resume upload scoring failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to score resume.")
