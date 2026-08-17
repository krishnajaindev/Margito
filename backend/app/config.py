from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Database
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/margito"

    # Auth
    SECRET_KEY: str = "replace-me-with-strong-secret"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    ACCESS_TOKEN_COOKIE: str = "margito_token"

    # LLM (Groq, free tier)
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "qwen/qwen3.6-27b"
    GROQ_BASE_URL: str = "https://api.groq.com/openai/v1/chat/completions"
    GROQ_STT_MODEL: str = "whisper-large-v3-turbo"
    GROQ_STT_URL: str = "https://api.groq.com/openai/v1/audio/transcriptions"

    # Voice agent (edge-tts is free, no API key required)
    EDGE_TTS_VOICE: str = "en-US-AriaNeural"

    # Embeddings (scikit-learn HashingVectorizer, 384-dim)
    EMBEDDING_DIM: int = 384

    # JSearch API (RapidAPI) for real job listings
    JSEARCH_API_KEY: str = ""

    # App
    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_URL: str = "http://localhost:8000"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
