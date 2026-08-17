"""
Add the rich onboarding columns to an existing ``profiles`` table.

``Base.metadata.create_all`` never adds columns to existing tables, so run this
once after pulling the new onboarding fields (idempotent):

    python -m scripts.migrate_profile_fields
"""
import asyncio

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db import engine as app_engine

# Column -> SQL type. Only applied when the column is missing.
COLUMNS = [
    ("education_institution", "VARCHAR(200)"),
    ("graduation_year", "INTEGER"),
    ("career_stage", "VARCHAR(40)"),
    ("years_of_experience", "DOUBLE PRECISION"),
    ("current_job_title", "VARCHAR(120)"),
    ("target_seniority", "VARCHAR(30)"),
    ("work_mode", "JSON"),
    ("employment_type", "JSON"),
    ("availability", "VARCHAR(60)"),
    ("projects", "JSON"),
    ("certifications", "JSON"),
    ("languages", "JSON"),
    ("links", "JSON"),
]


async def migrate(engine: AsyncEngine = None) -> None:
    engine = engine or app_engine
    async with engine.begin() as conn:
        existing = {
            row[0]
            for row in (
                await conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'profiles'"))
            ).all()
        }
        added = 0
        for col, sqltype in COLUMNS:
            if col in existing:
                continue
            await conn.execute(text(f'ALTER TABLE profiles ADD COLUMN "{col}" {sqltype}'))
            added += 1
            print(f"Added profiles.{col} ({sqltype})")
        if added == 0:
            print("No new columns needed — profiles table is up to date.")


if __name__ == "__main__":
    asyncio.run(migrate(app_engine))
    asyncio.run(app_engine.dispose())
