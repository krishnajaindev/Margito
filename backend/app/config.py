from pydantic_settings import BaseSettings, SettingsConfigDict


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
    GROQ_MODEL: str = "qwen/qwen3.6-27b"
    GROQ_BASE_URL: str = "https://api.groq.com/openai/v1/chat/completions"
    GROQ_STT_MODEL: str = "whisper-large-v3-turbo"
    GROQ_STT_URL: str = "https://api.groq.com/openai/v1/audio/transcriptions"

    # LLM — Fallback: Google Gemini (free tier, 15 RPM / 1M tokens/day)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.0-flash"
    GEMINI_BASE_URL: str = "https://generativelanguage.googleapis.com/v1beta/openai"

    # Reranking: Cohere Rerank (free tier)
    COHERE_API_KEY: str = ""
    COHERE_RERANK_MODEL: str = "rerank-english-v3.0"

    # Voice agent (edge-tts is free, no API key required)
    # EmmaMultilingualNeural — Microsoft's conversation-optimized female voice
    # designed for chatbots with natural fillers, laughter, and human pacing.
    EDGE_TTS_VOICE: str = "en-US-EmmaMultilingualNeural"
    EDGE_TTS_RATE: str = "-8%"
    EDGE_TTS_PITCH: str = "+1Hz"

    # Embeddings (scikit-learn HashingVectorizer, 384-dim)
    EMBEDDING_DIM: int = 384

    # ─── Job Search APIs (priority order) ───

    # 1. JSearch (RapidAPI) — LinkedIn, Indeed, Glassdoor
    JSEARCH_API_KEY: str = ""

    # 2. Jooble (free)
    JOOBLE_API_KEY: str = ""

    # 3. Adzuna (250/month free)
    ADZUNA_APP_ID: str = ""
    ADZUNA_API_KEY: str = ""

    # 4. SerpAPI — Google Jobs (100/month free)
    SERPAPI_KEY: str = ""

    # 5. ScrapeDo — scraping proxy (1000/month free)
    SCRAPEDO_TOKEN: str = ""

    # 6. Remotive — remote jobs (unlimited, no key)
    # 7. Arbeitnow — startup jobs (unlimited, no key)

    # App
    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_URL: str = "http://localhost:8000"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
