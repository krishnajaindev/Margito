import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import dispose_engine, init_db
from .routers import (
    auth,
    content,
    dashboard,
    health,
    interview,
    jobs,
    profile,
    recommendations,
    resume,
    roadmap,
    skill_verification,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("margito")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await init_db()
        logger.info("Database schema ready (PostgreSQL + pgvector).")
    except Exception as exc:  # noqa: BLE001
        logger.warning("Database unavailable at startup (%s); API will degrade gracefully.", exc)
    yield
    await dispose_engine()


app = FastAPI(title="Margito - Backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.FRONTEND_URL,
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal server error. Check the backend is connected to the database and try again."
        },
    )


app.include_router(health.router)
app.include_router(content.router)
app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(dashboard.router)
app.include_router(recommendations.router)
app.include_router(roadmap.router)
app.include_router(resume.router)
app.include_router(jobs.router)
app.include_router(interview.router)
app.include_router(skill_verification.router)


@app.get("/")
async def root():
    return {"message": "Margito backend is running", "version": "1.0.0"}
