from io import BytesIO

import pytest
from httpx import AsyncClient

from app.services.resume_parser import _extract_structure_regex, extract_text_from_bytes
from app.services.resume_scorer import score_resume

SAMPLE_RESUME = """\
Aarav Sharma
Senior Software Engineer | Bengaluru

Professional summary: Backend engineer with 6 years building scalable services.

Experience
- Led a team of 5 building a payments service. Increased throughput by 30%.
- Designed and implemented microservices in Python and Django. Reduced latency by 40%.

Education
- B.Tech in Computer Science, IIT Delhi, 2020

Projects
- AI Resume Parser — GitHub: https://github.com/aarav/resume-parser — used by 1,000+ users
- E-commerce dashboard with React and PostgreSQL

Skills
- Python, Django, React, PostgreSQL, Docker, Kubernetes, Machine Learning

Certifications
- AWS Certified Solutions Architect

Languages
- English, Hindi

Links: https://linkedin.com/in/aaravsharma
"""


def test_plain_text_extraction():
    text = extract_text_from_bytes("resume.txt", SAMPLE_RESUME.encode("utf-8"))
    assert "Python" in text
    assert "Aarav Sharma" in text


def test_unsupported_extension_raises():
    with pytest.raises(ValueError):
        extract_text_from_bytes("photo.png", b"not a resume")


def test_structure_extraction():
    structure = _extract_structure_regex(SAMPLE_RESUME)
    assert "Python" in structure["skills"]
    assert "Docker" in structure["skills"]
    assert structure["experience"], "should find experience bullets"
    assert structure["education"], "should find education lines"
    assert structure["projects"], "should find projects"
    assert structure["projects"][0]["link"].startswith("https://github.com")
    assert "english" in [l.lower() for l in structure["languages"]]
    assert structure["links"]["linkedin"] == "https://linkedin.com/in/aaravsharma"
    fields = structure["education_fields"]
    assert fields["education_level"] == "Bachelor's degree"
    assert fields["education_institution"]


def test_score_resume_with_structure():
    structure = _extract_structure_regex(SAMPLE_RESUME)
    res = score_resume(SAMPLE_RESUME, structure=structure)
    assert res["ats_score"] > 0
    # A complete resume with quantified impact scores clearly above a bare one
    bare = score_resume("My name is John. Skills: nothing. No sections here at all.", structure=None)
    assert res["sub_scores"]["section_completeness"] > bare["sub_scores"]["section_completeness"]
    assert any("Projects" in s for s in res["suggestions"]) is False


@pytest.mark.asyncio
async def test_upload_txt_and_persist(client: AsyncClient, auth_headers: dict):
    resp = await client.post(
        "/resume/upload",
        headers=auth_headers,
        files={"file": ("resume.txt", SAMPLE_RESUME.encode("utf-8"), "text/plain")},
        data={"job_description": "Backend developer with Python and Django"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["analysis"]["ats_score"] > 0
    assert data["structure"]["skills"]
    assert data["resume_text"].startswith("Aarav Sharma")

    mine = await client.get("/resume/me", headers=auth_headers)
    assert mine.status_code == 200
    assert mine.json()["ats_score"] == data["analysis"]["ats_score"]


@pytest.mark.asyncio
async def test_upload_docx(client: AsyncClient, auth_headers: dict):
    import docx

    document = docx.Document()
    document.add_heading("Test Candidate", 0)
    document.add_paragraph("Experience")
    document.add_paragraph("- Built an analytics pipeline. Cut costs by 20%.")
    document.add_paragraph("Education")
    document.add_paragraph("B.E. in Computer Science, NIT Trichy")
    document.add_paragraph("Skills")
    document.add_paragraph("Python, SQL, AWS, Pandas")
    buffer = BytesIO()
    document.save(buffer)
    buffer.seek(0)

    resp = await client.post(
        "/resume/upload",
        headers=auth_headers,
        files={"file": ("resume.docx", buffer, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "Python" in data["structure"]["skills"]
    assert data["resume_text"].count("Test Candidate") == 1


@pytest.mark.asyncio
async def test_upload_unsupported_type(client: AsyncClient, auth_headers: dict):
    resp = await client.post(
        "/resume/upload",
        headers=auth_headers,
        files={"file": ("resume.exe", b"binary", "application/octet-stream")},
    )
    assert resp.status_code == 400
    assert "Unsupported" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_upload_scanned_pdf_returns_400(client: AsyncClient, auth_headers: dict):
    import fitz

    doc = fitz.open()
    doc.new_page()  # blank page, no text layer
    pdf_bytes = doc.tobytes()
    doc.close()

    resp = await client.post(
        "/resume/upload",
        headers=auth_headers,
        files={"file": ("scanned.pdf", pdf_bytes, "application/pdf")},
    )
    assert resp.status_code == 400
    assert "No readable text" in resp.json()["detail"]
