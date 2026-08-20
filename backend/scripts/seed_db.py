"""
Seed the PostgreSQL database schema.

Usage (from backend/):
    python -m scripts.seed_db
"""
import asyncio

from app.db import init_db
from scripts.migrate_profile_fields import migrate as migrate_profiles


async def main():
    await init_db()
    await migrate_profiles()
    print("Database schema ready.")


if __name__ == "__main__":
    asyncio.run(main())
