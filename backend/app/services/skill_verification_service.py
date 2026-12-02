"""
Skill Verification Engine:
- Generates unique, non-repeating 10-question quizzes (3 Easy, 4 Medium, 3 Hard)
  for any skill on a candidate's profile using Groq (primary) -> Gemini (fallback),
  with a deterministic skill-aware fallback if offline.
- Grades submissions with a difficulty-weighted scoring algorithm (Easy 1.0x,
  Medium 1.5x, Hard 2.0x), per-question & per-difficulty timing analysis,
  pace/speed indexing, proficiency calibration, and integrity checks.
- Requires >= 85.0% final score to mark a skill as Verified.
"""
import logging
import random
import re
from typing import Dict, List, Optional, Tuple

from .llm_client import llm_json

logger = logging.getLogger("margito.skill_verification")

PASS_THRESHOLD = 85.0
TIME_LIMIT_SEC = 600  # 10 minutes
TARGET_DIFFICULTY_COUNTS = {"easy": 3, "medium": 4, "hard": 3}
DIFFICULTY_WEIGHTS = {"easy": 1.0, "medium": 1.5, "hard": 2.0}
# Per-question expected time budgets sum to exactly 600s (3*35 + 4*60 + 3*85 = 600)
EXPECTED_TIME_SEC = {"easy": 35.0, "medium": 60.0, "hard": 85.0}


def normalize_skill_key(skill_name: str) -> str:
    return re.sub(r"\s+", " ", (skill_name or "").strip().lower())


def _norm_stem(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _shuffle_question_options(q: Dict) -> Dict:
    """Randomize option order while preserving the correct_index."""
    options = list(q["options"])
    correct_idx = int(q["correct_index"])
    correct_text = options[correct_idx]
    indexed = list(enumerate(options))
    random.shuffle(indexed)
    new_options = [opt for _, opt in indexed]
    new_correct = next(i for i, (_, opt) in enumerate(indexed) if opt == correct_text)
    return {
        **q,
        "options": new_options,
        "correct_index": new_correct,
    }


def _validate_question(raw: Dict, expected_difficulty: Optional[str] = None) -> Optional[Dict]:
    if not isinstance(raw, dict):
        return None
    question = str(raw.get("question") or "").strip()
    options = raw.get("options")
    if not question or len(question) < 12:
        return None
    if not isinstance(options, list) or len(options) != 4:
        return None
    clean_opts = [str(o).strip() for o in options]
    if any(not o for o in clean_opts) or len(set(o.lower() for o in clean_opts)) < 4:
        return None
    try:
        correct_index = int(raw.get("correct_index"))
    except (TypeError, ValueError):
        return None
    if correct_index < 0 or correct_index > 3:
        return None

    diff = str(raw.get("difficulty") or expected_difficulty or "medium").strip().lower()
    if diff not in {"easy", "medium", "hard"}:
        diff = expected_difficulty or "medium"

    topic = str(raw.get("topic") or "Core Concepts").strip()[:80]
    explanation = str(raw.get("explanation") or "Review the core documentation and best practices for this concept.").strip()[:400]

    return _shuffle_question_options(
        {
            "difficulty": diff,
            "topic": topic,
            "question": question,
            "options": clean_opts,
            "correct_index": correct_index,
            "explanation": explanation,
        }
    )


def _fallback_questions_for_skill(skill_name: str, exclude_norms: set[str]) -> List[Dict]:
    """Deterministic, non-generic fallback bank when LLM is unavailable."""
    s = skill_name.strip()
    templates = [
        # Easy (3+)
        {
            "difficulty": "easy",
            "topic": f"{s} Fundamentals",
            "question": f"Which practice is considered a core fundamental when starting a production project with {s}?",
            "options": [
                f"Structuring modular, testable components and following official {s} conventions",
                f"Putting all {s} logic into a single global file without version control",
                f"Disabling all error handling and type/lint checks in {s} to ship faster",
                f"Copying unverified snippets without understanding {s} execution behavior",
            ],
            "correct_index": 0,
            "explanation": f"Modular structure, version control, and official {s} conventions ensure maintainability and reliability.",
        },
        {
            "difficulty": "easy",
            "topic": f"{s} Tooling & Debugging",
            "question": f"When a {s} module throws an unexpected runtime error, what is the most reliable first diagnostic step?",
            "options": [
                "Inspect the full stack trace, reproduce with a minimal input, and check recent changes",
                "Delete the configuration files and reinstall the operating system",
                "Suppress the exception with an empty catch block so execution continues",
                "Deploy directly to production to see if the error disappears under load",
            ],
            "correct_index": 0,
            "explanation": "Reproducing the error with a minimal case and reading the stack trace isolates the true root cause quickly.",
        },
        {
            "difficulty": "easy",
            "topic": f"{s} Dependencies & Versioning",
            "question": f"Why should dependency versions be pinned (using a lockfile) in a {s} project?",
            "options": [
                "To guarantee reproducible builds across local, CI, and production environments",
                "To prevent teammates from running automated unit tests",
                "To automatically upgrade major breaking versions on every deploy",
                "To increase bundle size for faster execution",
            ],
            "correct_index": 0,
            "explanation": "Lockfiles prevent unexpected breaking changes from transitive updates and guarantee reproducible builds.",
        },
        # Medium (4+)
        {
            "difficulty": "medium",
            "topic": f"{s} Testing Strategy",
            "question": f"How should you structure automated tests for a critical business workflow built with {s}?",
            "options": [
                "Combine fast unit tests for edge cases with integration tests covering real boundaries",
                "Write only manual smoke tests after deploying to production",
                "Mock every function including the code under test so tests always pass",
                "Skip testing error paths because they rarely happen",
            ],
            "correct_index": 0,
            "explanation": "Unit tests verify isolated logic rapidly while integration tests verify real contracts and data flow.",
        },
        {
            "difficulty": "medium",
            "topic": f"{s} Performance Profiling",
            "question": f"A {s} feature slows down significantly as input data grows 10x. What is the best engineering approach?",
            "options": [
                "Profile to find the actual bottleneck (time/memory complexity or I/O) before optimizing",
                "Rewrite the entire application in another language without measuring",
                "Add random sleep delays to reduce CPU spikes",
                "Disable logging and assume performance improved",
            ],
            "correct_index": 0,
            "explanation": "Profiling identifies whether the bottleneck is algorithmic complexity, memory allocation, or I/O.",
        },
        {
            "difficulty": "medium",
            "topic": f"{s} Error Handling & Validation",
            "question": f"How should external user input entering a {s} component or service be handled?",
            "options": [
                "Validate and sanitize inputs at the boundary with clear, structured error responses",
                "Trust all incoming payloads as long as the frontend form checked them",
                "Pass raw user strings directly into system commands or queries",
                "Return internal stack traces and database credentials to the client",
            ],
            "correct_index": 0,
            "explanation": "Boundary validation prevents injection attacks, data corruption, and unclear failure states.",
        },
        {
            "difficulty": "medium",
            "topic": f"{s} Maintainability & Refactoring",
            "question": f"When refactoring a complex {s} module that has high coupling, what minimizes regression risk?",
            "options": [
                "Add characterization tests first, then refactor in small, verifiable steps",
                "Rewrite all connected modules at once in a single massive commit",
                "Remove existing tests that fail during refactoring",
                "Avoid code reviews to merge the refactor faster",
            ],
            "correct_index": 0,
            "explanation": "Characterization tests lock in existing behavior so small incremental refactors remain safe.",
        },
        # Hard (3+)
        {
            "difficulty": "hard",
            "topic": f"{s} Scalability & Concurrency",
            "question": f"In a high-throughput {s} system experiencing intermittent race conditions under concurrent load, what is the strongest fix?",
            "options": [
                "Eliminate shared mutable state or enforce atomic/idempotent operations with proper synchronization",
                "Retry failed requests infinitely in a tight loop without backoff",
                "Add a fixed 100ms sleep before reading shared variables",
                "Increase server RAM without changing concurrency logic",
            ],
            "correct_index": 0,
            "explanation": "Race conditions require proper synchronization, immutability, or atomic/idempotent state transitions.",
        },
        {
            "difficulty": "hard",
            "topic": f"{s} Production Reliability",
            "question": f"When a downstream dependency used by your {s} service degrades in latency, which resilience pattern protects the whole system?",
            "options": [
                "Strict timeouts, bounded retries with exponential backoff + jitter, and a circuit breaker",
                "Infinite timeouts so requests eventually complete no matter how long they take",
                "Immediate synchronous retries in a tight loop on every timeout",
                "Caching 500 error responses permanently for all users",
            ],
            "correct_index": 0,
            "explanation": "Timeouts, backoff with jitter, and circuit breakers prevent cascading failures and thread exhaustion.",
        },
        {
            "difficulty": "hard",
            "topic": f"{s} Architecture Trade-offs",
            "question": f"When deciding whether to introduce caching in a {s} architecture, what is the primary trade-off you must design for?",
            "options": [
                "Lower read latency and load versus cache invalidation complexity and stale-data consistency",
                "Caching eliminates the need for a primary database altogether",
                "Caching guarantees strong consistency automatically across distributed nodes",
                "Caching only works for static images and never for computed data",
            ],
            "correct_index": 0,
            "explanation": "Effective caching requires explicit TTLs, invalidation strategies, and consistency tolerances.",
        },
    ]

    result: List[Dict] = []
    for item in templates:
        if _norm_stem(item["question"]) not in exclude_norms:
            result.append(_shuffle_question_options(item))
    if len(result) < 10:
        for item in templates:
            if len(result) >= 10:
                break
            result.append(_shuffle_question_options(item))
    return result[:10]


async def generate_skill_quiz(
    skill_name: str,
    previously_asked: Optional[List[str]] = None,
    candidate_context: Optional[Dict] = None,
) -> List[Dict]:
    """Generate 10 unique questions (3 Easy, 4 Medium, 3 Hard) for ``skill_name``."""
    prev_list = [p.strip() for p in (previously_asked or []) if p and p.strip()][:40]
    exclude_norms = {_norm_stem(p) for p in prev_list}

    avoid_block = ""
    if prev_list:
        avoid_lines = "\n".join(f"- {q[:160]}" for q in prev_list[-25:])
        avoid_block = (
            "\nPREVIOUSLY ASKED QUESTIONS (DO NOT REPEAT OR PARAPHRASE ANY OF THESE):\n"
            f"{avoid_lines}\n"
        )

    role_hint = ""
    if candidate_context and candidate_context.get("pinned_role"):
        role_hint = f"Candidate target role context: {candidate_context['pinned_role']}.\n"

    system = (
        "You are a senior technical assessor creating a rigorous, practical skill verification test "
        "to verify whether a student genuinely knows a skill listed on their resume.\n\n"
        "Generate EXACTLY 10 unique, realistic multiple-choice questions ordered by difficulty:\n"
        "- Questions 1-3: difficulty = \"easy\" (core syntax, fundamentals, key concepts)\n"
        "- Questions 4-7: difficulty = \"medium\" (debugging, real-world usage, edge cases, code output/behavior)\n"
        "- Questions 8-10: difficulty = \"hard\" (internals, performance optimization, architecture, subtle pitfalls)\n\n"
        "QUALITY RULES:\n"
        "- Every question must be concrete, unambiguous, and specific to the target skill (include short code snippets inline where appropriate).\n"
        "- Exactly 4 plausible, distinct options per question — avoid obvious joke/throwaway distractors.\n"
        "- Exactly 1 unambiguously correct option (correct_index: 0, 1, 2, or 3).\n"
        "- Provide a crisp 1-2 sentence explanation for why the correct answer is right.\n"
        "- NEVER repeat any question from the previously asked list.\n\n"
        'Return ONLY valid JSON: {"questions": [{"difficulty": "easy"|"medium"|"hard", '
        '"topic": "<short subtopic>", "question": "...", "options": ["...", "...", "...", "..."], '
        '"correct_index": 0, "explanation": "..."}]}'
    )

    user = (
        f"Skill to verify: {skill_name}\n"
        f"{role_hint}"
        f"{avoid_block}\n"
        "Generate 10 fresh, high-quality verification questions (3 easy, 4 medium, 3 hard) now."
    )

    validated: List[Dict] = []
    seen_now = set(exclude_norms)

    try:
        data = await llm_json(system, user, max_tokens=2800, temperature=0.75)
        raw_qs = (data or {}).get("questions") if isinstance(data, dict) else None
        if isinstance(raw_qs, list):
            for idx, rq in enumerate(raw_qs):
                expected_diff = "easy" if idx < 3 else ("medium" if idx < 7 else "hard")
                clean = _validate_question(rq, expected_difficulty=expected_diff)
                if clean:
                    norm = _norm_stem(clean["question"])
                    if norm not in seen_now:
                        seen_now.add(norm)
                        validated.append(clean)
    except Exception as exc:  # noqa: BLE001
        logger.warning("LLM skill quiz generation failed for %s: %s", skill_name, exc)

    # Organize strictly into 3 Easy -> 4 Medium -> 3 Hard; top up from fallback if LLM returned fewer
    by_diff: Dict[str, List[Dict]] = {"easy": [], "medium": [], "hard": []}
    for q in validated:
        by_diff[q["difficulty"]].append(q)

    fallback_pool = _fallback_questions_for_skill(skill_name, seen_now)
    fb_by_diff: Dict[str, List[Dict]] = {"easy": [], "medium": [], "hard": []}
    for q in fallback_pool:
        fb_by_diff[q["difficulty"]].append(q)

    ordered: List[Dict] = []
    for diff in ("easy", "medium", "hard"):
        needed = TARGET_DIFFICULTY_COUNTS[diff]
        picked = by_diff[diff][:needed]
        if len(picked) < needed:
            # Fill from fallback of same difficulty first
            for fb in fb_by_diff[diff]:
                if len(picked) >= needed:
                    break
                picked.append(fb)
        ordered.extend(picked)

    # Final safety pad to 10 if still short
    if len(ordered) < 10:
        for fb in fallback_pool:
            if len(ordered) >= 10:
                break
            if fb not in ordered:
                ordered.append(fb)

    final_questions: List[Dict] = []
    for idx, q in enumerate(ordered[:10]):
        final_questions.append(
            {
                "id": f"q{idx + 1}",
                "index": idx + 1,
                "difficulty": q["difficulty"],
                "topic": q["topic"],
                "question": q["question"],
                "options": q["options"],
                "correct_index": q["correct_index"],
                "explanation": q["explanation"],
            }
        )
    return final_questions


def strip_answers_for_client(questions: List[Dict]) -> List[Dict]:
    """Strip correct_index and explanation before sending quiz to frontend."""
    return [
        {
            "id": q["id"],
            "index": q["index"],
            "difficulty": q["difficulty"],
            "topic": q["topic"],
            "question": q["question"],
            "options": q["options"],
        }
        for q in questions
    ]


def evaluate_skill_quiz(
    questions: List[Dict],
    submitted_answers: List[Dict],
    total_time_ms: int,
    tab_switches: int = 0,
    server_elapsed_sec: Optional[float] = None,
) -> Dict:
    """Run difficulty-weighted scoring, per-difficulty timing, pace, and calibration analysis."""
    ans_map = {str(a.get("question_id")): a for a in (submitted_answers or [])}

    diff_stats: Dict[str, Dict[str, float]] = {
        "easy": {"total": 0, "correct": 0, "time_sec": 0.0},
        "medium": {"total": 0, "correct": 0, "time_sec": 0.0},
        "hard": {"total": 0, "correct": 0, "time_sec": 0.0},
    }

    total_weight = 0.0
    earned_weight = 0.0
    correct_count = 0
    expected_total_sec = 0.0
    summed_q_time_sec = 0.0
    weak_topics: List[str] = []
    question_review: List[Dict] = []

    for q in questions:
        qid = str(q["id"])
        diff = q.get("difficulty", "medium")
        if diff not in diff_stats:
            diff = "medium"
        weight = DIFFICULTY_WEIGHTS[diff]
        total_weight += weight
        expected_total_sec += EXPECTED_TIME_SEC[diff]

        sub = ans_map.get(qid, {})
        sel = sub.get("selected_index")
        q_time_ms = max(0, int(sub.get("time_ms") or 0))
        q_time_sec = round(q_time_ms / 1000.0, 1)
        summed_q_time_sec += q_time_sec

        correct_idx = int(q["correct_index"])
        is_correct = sel is not None and int(sel) == correct_idx

        diff_stats[diff]["total"] += 1
        diff_stats[diff]["time_sec"] += q_time_sec
        if is_correct:
            correct_count += 1
            earned_weight += weight
            diff_stats[diff]["correct"] += 1
        else:
            topic = q.get("topic") or "Core Concepts"
            if topic not in weak_topics:
                weak_topics.append(topic)

        question_review.append(
            {
                "id": qid,
                "index": q["index"],
                "difficulty": diff,
                "topic": q.get("topic", "Core Concepts"),
                "question": q["question"],
                "options": q["options"],
                "selected_index": int(sel) if sel is not None else None,
                "correct_index": correct_idx,
                "is_correct": is_correct,
                "time_sec": q_time_sec,
                "explanation": q.get("explanation", ""),
            }
        )

    total_questions = max(1, len(questions))
    raw_score = round((correct_count / total_questions) * 100.0, 1)
    weighted_score = round((earned_weight / max(1e-6, total_weight)) * 100.0, 1)

    # Reconcile total time across client timer, sum of per-question timers, and server wall-clock
    client_total_sec = round(max(0, int(total_time_ms)) / 1000.0, 1)
    effective_total_sec = max(client_total_sec, round(summed_q_time_sec, 1))
    if server_elapsed_sec is not None and server_elapsed_sec > effective_total_sec:
        # Cap at time_limit + 15s grace in case of network latency
        effective_total_sec = round(min(server_elapsed_sec, TIME_LIMIT_SEC + 15.0), 1)
    avg_time_sec = round(effective_total_sec / total_questions, 1)

    # Integrity check (tab switches / overtime)
    penalty = 0.0
    integrity_notes: List[str] = []
    if tab_switches >= 4:
        penalty = min(15.0, (tab_switches - 3) * 3.0)
        integrity_notes.append(f"{tab_switches} tab switches detected (-{penalty:.0f}% integrity adjustment).")
    elif tab_switches > 0:
        integrity_notes.append(f"{tab_switches} brief tab switch(es) recorded (no score penalty).")

    if server_elapsed_sec is not None and server_elapsed_sec > TIME_LIMIT_SEC + 20:
        integrity_notes.append("Submission arrived past the 10-minute timer limit.")

    final_score = round(max(0.0, min(100.0, weighted_score - penalty)), 1)
    passed = final_score >= PASS_THRESHOLD

    # Speed index (>1.0 means faster than expected budget) and pace rating
    speed_index = round(expected_total_sec / max(15.0, effective_total_sec), 2)
    if avg_time_sec < 6.0 and raw_score < 70.0:
        pace_rating = "Rushed"
    elif effective_total_sec > TIME_LIMIT_SEC:
        pace_rating = "Over Time Limit"
    elif speed_index >= 1.25 and final_score >= 85.0:
        pace_rating = "Sharp & Fast"
    elif speed_index >= 0.9:
        pace_rating = "Balanced"
    else:
        pace_rating = "Methodical"

    # Mastery tier & calibrated 1-5 proficiency suggestion
    if final_score >= 92.0:
        mastery_tier = "Verified Expert"
        suggested_proficiency = 5
    elif final_score >= PASS_THRESHOLD:
        mastery_tier = "Verified Proficient"
        suggested_proficiency = 4
    elif final_score >= 70.0:
        mastery_tier = "Developing — Close to Verified"
        suggested_proficiency = 3
    elif final_score >= 50.0:
        mastery_tier = "Foundational"
        suggested_proficiency = 2
    else:
        mastery_tier = "Needs Practice"
        suggested_proficiency = 1

    difficulty_breakdown = {}
    for diff in ("easy", "medium", "hard"):
        d = diff_stats[diff]
        t = int(d["total"])
        c = int(d["correct"])
        difficulty_breakdown[diff] = {
            "total": t,
            "correct": c,
            "accuracy_pct": round((c / t) * 100.0, 1) if t > 0 else 0.0,
            "avg_time_sec": round(d["time_sec"] / t, 1) if t > 0 else 0.0,
        }

    return {
        "passed": passed,
        "pass_threshold": PASS_THRESHOLD,
        "final_score": final_score,
        "weighted_score": weighted_score,
        "raw_score": raw_score,
        "correct_count": correct_count,
        "total_questions": total_questions,
        "total_time_sec": effective_total_sec,
        "time_limit_sec": TIME_LIMIT_SEC,
        "avg_time_per_question_sec": avg_time_sec,
        "speed_index": speed_index,
        "pace_rating": pace_rating,
        "mastery_tier": mastery_tier,
        "suggested_proficiency": suggested_proficiency,
        "tab_switches": tab_switches,
        "integrity_note": " ".join(integrity_notes) if integrity_notes else None,
        "difficulty_breakdown": difficulty_breakdown,
        "weak_topics": weak_topics[:6],
        "question_review": question_review,
    }
