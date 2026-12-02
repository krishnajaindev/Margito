from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parents[1]
_REPO_ROOT = _BACKEND_DIR.parent


class Settings(BaseSettings):
    # Database
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/margito"

    # Auth
    SECRET_KEY: str = "replace-me-with-strong-secret"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    ACCESS_TOKEN_COOKIE: str = "margito_token"

    # LLM — Primary: Groq (free tier)
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    GROQ_FALLBACK_MODELS: str = "llama-3.3-70b-versatile,llama-3.1-8b-instant"
    GROQ_BASE_URL: str = "https://api.groq.com/openai/v1/chat/completions"
    GROQ_STT_MODEL: str = "whisper-large-v3-turbo"
    GROQ_STT_URL: str = "https://api.groq.com/openai/v1/audio/transcriptions"

    # LLM — Fallback: Google Gemini (free tier, OpenAI-compatible chat completions endpoint)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_FALLBACK_MODELS: str = "gemini-2.5-flash,gemini-2.5-flash-lite,gemini-2.0-flash"
    GEMINI_BASE_URL: str = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"

    # Reranking: Cohere Rerank (free tier)
    COHERE_API_KEY: str = ""
    COHERE_RERANK_MODEL: str = "rerank-english-v3.0"

    # Voice agent (edge-tts is free, no API key required)
    EDGE_TTS_VOICE: str = "en-US-EmmaMultilingualNeural"
    EDGE_TTS_RATE: str = "-8%"
    EDGE_TTS_PITCH: str = "+1Hz"

    # Embeddings (scikit-learn HashingVectorizer, 384-dim)
    EMBEDDING_DIM: int = 384

    # ─── Job Search APIs (priority order) ───
    JSEARCH_API_KEY: str = ""
    JOOBLE_API_KEY: str = ""
    ADZUNA_APP_ID: str = ""
    ADZUNA_API_KEY: str = ""
    SERPAPI_KEY: str = ""
    SCRAPEDO_TOKEN: str = ""

    # App
    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_URL: str = "http://localhost:8000"

    model_config = SettingsConfigDict(
        env_file=(str(_REPO_ROOT / ".env"), str(_BACKEND_DIR / ".env"), ".env"),
        extra="ignore",
    )


settings = Settings()
