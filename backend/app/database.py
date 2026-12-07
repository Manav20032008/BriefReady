"""SQLite persistence layer for BriefReady (all 9 workflow phases + demo seeding).

Uses Python's built-in sqlite3 with foreign-key enforcement and WAL journaling.
Schema mirrors the recommended PostgreSQL tables so migrating to managed
PostgreSQL requires only swapping the connection/dialect driver.
"""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from .ai_service import (
    analyze_change_request,
    analyze_project_requirements,
    calculate_progress,
    generate_structured_brief,
    suggest_milestones,
    translate_message,
)
from .auth import (
    generate_backup_codes,
    generate_totp_secret,
    hash_password,
    verify_totp,
)
from .config import Settings


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _uid(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _jload(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _jdumps(val: Any) -> str:
    return json.dumps(val, ensure_ascii=False)


class Database:
    def __init__(self, db_path: str = "briefready.db", seed_demo: bool = True, settings: Settings | None = None):
        self.db_path = db_path
        self.settings = settings or Settings(database_path=db_path, seed_demo_data=seed_demo)
        self._mem_conn: sqlite3.Connection | None = None
        if self.db_path == ":memory:":
            self._mem_conn = sqlite3.connect(":memory:", check_same_thread=False)
            self._mem_conn.row_factory = sqlite3.Row
            self._mem_conn.execute("PRAGMA foreign_keys = ON;")
        self.init_schema()
        if seed_demo:
            self.seed_if_empty()

    @contextmanager
    def conn(self) -> Iterator[sqlite3.Connection]:
        if self._mem_conn is not None:
            c = self._mem_conn
            try:
                yield c
                c.commit()
            except Exception:
                c.rollback()
                raise
            return

        c = sqlite3.connect(self.db_path, check_same_thread=False)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys = ON;")
        c.execute("PRAGMA journal_mode = WAL;")
        try:
            yield c
            c.commit()
        except Exception:
            c.rollback()
            raise
        finally:
            c.close()

    def init_schema(self) -> None:
        with self.conn() as c:
            c.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL CHECK (role IN ('freelancer', 'client')),
                    preferred_lang TEXT NOT NULL DEFAULT 'en',
                    company TEXT DEFAULT '',
                    headline TEXT DEFAULT '',
                    bio TEXT DEFAULT '',
                    skills TEXT NOT NULL DEFAULT '[]',
                    hourly_rate TEXT DEFAULT '',
                    portfolio_url TEXT DEFAULT '',
                    totp_secret TEXT DEFAULT '',
                    totp_enabled INTEGER NOT NULL DEFAULT 0,
                    backup_codes TEXT NOT NULL DEFAULT '[]',
                    email_verified INTEGER NOT NULL DEFAULT 1,
                    availability TEXT NOT NULL DEFAULT 'available'
                        CHECK (availability IN ('available', 'limited', 'booked')),
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS saved_freelancers (
                    client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    freelancer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (client_id, freelancer_id)
                );

                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL,
                    client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    freelancer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
                    status TEXT NOT NULL DEFAULT 'requested'
                        CHECK (status IN ('requested', 'clarification', 'brief_review', 'active', 'completed', 'declined')),
                    expected_deadline TEXT DEFAULT '',
                    budget TEXT DEFAULT '',
                    reference_links TEXT NOT NULL DEFAULT '[]',
                    attachments TEXT NOT NULL DEFAULT '[]',
                    client_lang TEXT NOT NULL DEFAULT 'en',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS analyses (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    source TEXT NOT NULL,
                    analyzed_text TEXT NOT NULL,
                    confirmed TEXT NOT NULL DEFAULT '[]',
                    unclear TEXT NOT NULL DEFAULT '[]',
                    missing TEXT NOT NULL DEFAULT '[]',
                    questions TEXT NOT NULL DEFAULT '[]',
                    dimensions TEXT NOT NULL DEFAULT '[]',
                    clarity TEXT NOT NULL DEFAULT '{}',
                    risks TEXT NOT NULL DEFAULT '[]',
                    meta TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS clarification_qa (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    question TEXT NOT NULL,
                    priority TEXT NOT NULL DEFAULT 'medium',
                    answer TEXT DEFAULT '',
                    answered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
                    answered_at TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS project_briefs (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    version INTEGER NOT NULL,
                    sections TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'fallback',
                    freelancer_approved INTEGER NOT NULL DEFAULT 0,
                    client_approved INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    approved_at TEXT
                );

                CREATE TABLE IF NOT EXISTS milestones (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    description TEXT DEFAULT '',
                    order_index INTEGER NOT NULL DEFAULT 0,
                    due_date TEXT DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    milestone_id TEXT REFERENCES milestones(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
                    weight INTEGER NOT NULL DEFAULT 1,
                    notes TEXT DEFAULT '',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS progress_updates (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    summary TEXT NOT NULL,
                    task_snapshot TEXT NOT NULL DEFAULT '{}',
                    computed_progress INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS preview_versions (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    version_number INTEGER NOT NULL,
                    title TEXT NOT NULL,
                    preview_url TEXT NOT NULL,
                    screenshot_url TEXT DEFAULT '',
                    notes TEXT DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'pending_review'
                        CHECK (status IN ('pending_review', 'changes_requested', 'approved')),
                    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS preview_feedback (
                    id TEXT PRIMARY KEY,
                    preview_id TEXT NOT NULL REFERENCES preview_versions(id) ON DELETE CASCADE,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    section_label TEXT NOT NULL DEFAULT 'General',
                    viewport TEXT NOT NULL DEFAULT 'desktop',
                    comment TEXT NOT NULL,
                    decision TEXT NOT NULL DEFAULT 'comment'
                        CHECK (decision IN ('comment', 'request_changes', 'approve')),
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    original_text TEXT NOT NULL,
                    sender_lang TEXT NOT NULL DEFAULT 'en',
                    translations TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS change_requests (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    request_text TEXT NOT NULL,
                    original_requirement TEXT NOT NULL,
                    new_requirement TEXT NOT NULL,
                    what_changed TEXT NOT NULL,
                    additional_work TEXT NOT NULL,
                    timeline_impact TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'freelancer_accepted', 'freelancer_rejected', 'approved')),
                    created_at TEXT NOT NULL,
                    resolved_at TEXT
                );

                CREATE TABLE IF NOT EXISTS deliverables (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    description TEXT DEFAULT '',
                    file_url TEXT NOT NULL,
                    version_label TEXT NOT NULL DEFAULT 'v1.0',
                    status TEXT NOT NULL DEFAULT 'submitted'
                        CHECK (status IN ('submitted', 'revision_requested', 'approved')),
                    submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    feedback_note TEXT DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS notifications (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    body TEXT NOT NULL,
                    read INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS reviews (
                    id TEXT PRIMARY KEY,
                    freelancer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
                    review_type TEXT NOT NULL CHECK (review_type IN ('freelancer', 'project')),
                    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
                    comment TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            # Safe additive migrations if upgrading an existing local SQLite DB
            user_cols = {r["name"] for r in c.execute("PRAGMA table_info(users)").fetchall()}
            migrations = [
                ("headline", "TEXT DEFAULT ''"),
                ("bio", "TEXT DEFAULT ''"),
                ("skills", "TEXT NOT NULL DEFAULT '[]'"),
                ("hourly_rate", "TEXT DEFAULT ''"),
                ("portfolio_url", "TEXT DEFAULT ''"),
                ("totp_secret", "TEXT DEFAULT ''"),
                ("totp_enabled", "INTEGER NOT NULL DEFAULT 0"),
                ("backup_codes", "TEXT NOT NULL DEFAULT '[]'"),
                ("email_verified", "INTEGER NOT NULL DEFAULT 1"),
                ("availability", "TEXT NOT NULL DEFAULT 'available'"),
            ]
            for col, spec in migrations:
                if col not in user_cols:
                    c.execute(f"ALTER TABLE users ADD COLUMN {col} {spec}")
            ana_cols = {r["name"] for r in c.execute("PRAGMA table_info(analyses)").fetchall()}
            if "risks" not in ana_cols:
                c.execute("ALTER TABLE analyses ADD COLUMN risks TEXT NOT NULL DEFAULT '[]'")

    # ------------------------------------------------------------------ users
    @staticmethod
    def _user_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
        if row is None:
            return None
        keys = set(row.keys())
        return {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "role": row["role"],
            "preferred_lang": row["preferred_lang"],
            "company": row["company"] or "",
            "headline": row["headline"] if "headline" in keys else "",
            "bio": row["bio"] if "bio" in keys else "",
            "skills": _jload(row["skills"], []) if "skills" in keys else [],
            "hourly_rate": row["hourly_rate"] if "hourly_rate" in keys else "",
            "portfolio_url": row["portfolio_url"] if "portfolio_url" in keys else "",
            "availability": row["availability"] if "availability" in keys else "available",
            "totp_enabled": bool(row["totp_enabled"]) if "totp_enabled" in keys else False,
            "email_verified": bool(row["email_verified"]) if "email_verified" in keys else True,
            "availability": row["availability"] if "availability" in keys and row["availability"] else "available",
            "created_at": row["created_at"],
        }

    def create_user(
        self,
        *,
        name: str,
        email: str,
        password: str,
        role: str,
        preferred_lang: str = "en",
        company: str = "",
        headline: str = "",
        bio: str = "",
        skills: list[str] | None = None,
        hourly_rate: str = "",
        portfolio_url: str = "",
    ) -> dict[str, Any]:
        uid = _uid("usr")
        now = _now()
        pw_hash = hash_password(password)
        with self.conn() as c:
            c.execute(
                """
                INSERT INTO users (id, name, email, password_hash, role, preferred_lang, company,
                    headline, bio, skills, hourly_rate, portfolio_url, email_verified, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    uid,
                    name.strip(),
                    email.strip().lower(),
                    pw_hash,
                    role,
                    preferred_lang,
                    company.strip(),
                    headline.strip(),
                    bio.strip(),
                    _jdumps(skills or []),
                    hourly_rate.strip(),
                    portfolio_url.strip(),
                    now,
                ),
            )
            row = c.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        return self._user_dict(row)  # type: ignore[return-value]

    def get_user_by_email(self, email: str) -> sqlite3.Row | None:
        with self.conn() as c:
            return c.execute("SELECT * FROM users WHERE email = ?", (email.strip().lower(),)).fetchone()

    def get_user(self, user_id: str) -> dict[str, Any] | None:
        with self.conn() as c:
            row = c.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return self._user_dict(row)

    def update_user_preferences(
        self,
        user_id: str,
        *,
        preferred_lang: str | None = None,
        name: str | None = None,
        company: str | None = None,
        headline: str | None = None,
        bio: str | None = None,
        skills: list[str] | None = None,
        hourly_rate: str | None = None,
        portfolio_url: str | None = None,
        availability: str | None = None,
    ) -> dict[str, Any] | None:
        with self.conn() as c:
            if preferred_lang:
                c.execute("UPDATE users SET preferred_lang = ? WHERE id = ?", (preferred_lang, user_id))
            if name is not None and name.strip():
                c.execute("UPDATE users SET name = ? WHERE id = ?", (name.strip(), user_id))
            if company is not None:
                c.execute("UPDATE users SET company = ? WHERE id = ?", (company.strip(), user_id))
            if headline is not None:
                c.execute("UPDATE users SET headline = ? WHERE id = ?", (headline.strip(), user_id))
            if bio is not None:
                c.execute("UPDATE users SET bio = ? WHERE id = ?", (bio.strip(), user_id))
            if skills is not None:
                cleaned_skills = [s.strip() for s in skills if isinstance(s, str) and s.strip()][:15]
                c.execute("UPDATE users SET skills = ? WHERE id = ?", (_jdumps(cleaned_skills), user_id))
            if hourly_rate is not None:
                c.execute("UPDATE users SET hourly_rate = ? WHERE id = ?", (hourly_rate.strip(), user_id))
            if portfolio_url is not None:
                c.execute("UPDATE users SET portfolio_url = ? WHERE id = ?", (portfolio_url.strip(), user_id))
            if availability in ("available", "limited", "booked"):
                c.execute("UPDATE users SET availability = ? WHERE id = ?", (availability, user_id))
            row = c.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return self._user_dict(row)

    # ------------------------------------------------- Google Authenticator 2FA
    def begin_totp_setup(self, user_id: str) -> dict[str, Any]:
        secret = generate_totp_secret()
        with self.conn() as c:
            row = c.execute("SELECT email FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                raise KeyError("User not found")
            c.execute("UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?", (secret, user_id))
        return {"secret": secret, "email": row["email"]}

    def enable_totp(self, user_id: str, code: str) -> dict[str, Any]:
        with self.conn() as c:
            row = c.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                raise KeyError("User not found")
            secret = row["totp_secret"] or ""
            if not secret or not verify_totp(secret, code):
                raise ValueError("Invalid 6-digit authenticator code. Make sure your device clock is synced and try again.")
            codes = generate_backup_codes(6)
            c.execute(
                "UPDATE users SET totp_enabled = 1, backup_codes = ? WHERE id = ?",
                (_jdumps(codes), user_id),
            )
            updated = c.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return {"user": self._user_dict(updated), "backup_codes": codes}

    def disable_totp(self, user_id: str, code: str) -> dict[str, Any]:
        with self.conn() as c:
            row = c.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                raise KeyError("User not found")
            if row["totp_enabled"] and not self._check_totp_or_backup(c, row, code):
                raise ValueError("Invalid authenticator or backup code.")
            c.execute("UPDATE users SET totp_enabled = 0, totp_secret = '', backup_codes = '[]' WHERE id = ?", (user_id,))
            updated = c.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return self._user_dict(updated)  # type: ignore[return-value]

    def _check_totp_or_backup(self, c: sqlite3.Connection, row: sqlite3.Row, code: str) -> bool:
        secret = row["totp_secret"] or ""
        if secret and verify_totp(secret, code):
            return True
        clean = (code or "").strip().upper()
        codes: list[str] = _jload(row["backup_codes"], [])
        if clean and clean in codes:
            codes.remove(clean)
            c.execute("UPDATE users SET backup_codes = ? WHERE id = ?", (_jdumps(codes), row["id"]))
            return True
        return False

    def verify_user_totp(self, user_id: str, code: str) -> dict[str, Any] | None:
        with self.conn() as c:
            row = c.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                return None
            if not self._check_totp_or_backup(c, row, code):
                return None
            return self._user_dict(row)

    # --------------------------------------- Freelancer Profiles & 5-Star Reviews
    def _compute_rating_summary(self, reviews: list[dict[str, Any]]) -> dict[str, Any]:
        total = len(reviews)
        breakdown = {str(s): 0 for s in range(1, 6)}
        for r in reviews:
            k = str(int(r["rating"]))
            if k in breakdown:
                breakdown[k] += 1
        avg = round(sum(r["rating"] for r in reviews) / total, 2) if total else 0.0
        fl_revs = [r for r in reviews if r["review_type"] == "freelancer"]
        pr_revs = [r for r in reviews if r["review_type"] == "project"]
        return {
            "average": avg,
            "total_count": total,
            "freelancer_avg": round(sum(r["rating"] for r in fl_revs) / len(fl_revs), 2) if fl_revs else 0.0,
            "freelancer_count": len(fl_revs),
            "project_avg": round(sum(r["rating"] for r in pr_revs) / len(pr_revs), 2) if pr_revs else 0.0,
            "project_count": len(pr_revs),
            "breakdown": breakdown,
        }

    def list_reviews_for_freelancer(self, freelancer_id: str) -> list[dict[str, Any]]:
        with self.conn() as c:
            rows = c.execute(
                """
                SELECT r.*, cu.name AS client_name, cu.company AS client_company, p.title AS project_title
                FROM reviews r
                JOIN users cu ON cu.id = r.client_id
                LEFT JOIN projects p ON p.id = r.project_id
                WHERE r.freelancer_id = ?
                ORDER BY r.created_at DESC
                """,
                (freelancer_id,),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "freelancer_id": r["freelancer_id"],
                "client_id": r["client_id"],
                "client_name": r["client_name"],
                "client_company": r["client_company"] or "",
                "project_id": r["project_id"],
                "project_title": r["project_title"] or "",
                "review_type": r["review_type"],
                "rating": int(r["rating"]),
                "comment": r["comment"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def get_freelancer_profile(self, freelancer_id: str, viewer_id: str | None = None) -> dict[str, Any] | None:
        with self.conn() as c:
            row = c.execute("SELECT * FROM users WHERE id = ? AND role = 'freelancer'", (freelancer_id,)).fetchone()
            if not row:
                return None
            completed = c.execute(
                "SELECT COUNT(*) FROM projects WHERE freelancer_id = ? AND status = 'completed'",
                (freelancer_id,),
            ).fetchone()[0]
            active = c.execute(
                "SELECT COUNT(*) FROM projects WHERE freelancer_id = ? AND status = 'active'",
                (freelancer_id,),
            ).fetchone()[0]
            recent_projects = [
                {"id": p["id"], "title": p["title"], "status": p["status"]}
                for p in c.execute(
                    "SELECT id, title, status FROM projects WHERE freelancer_id = ? ORDER BY updated_at DESC LIMIT 8",
                    (freelancer_id,),
                ).fetchall()
            ]
        user = self._user_dict(row)
        reviews = self.list_reviews_for_freelancer(freelancer_id)
        return {
            "freelancer": user,
            "stats": {
                "completed_projects": completed,
                "active_projects": active,
            },
            "rating_summary": self._compute_rating_summary(reviews),
            "reviews": reviews,
            "projects": recent_projects,
            "viewer": self._viewer_review_context(freelancer_id, viewer_id, reviews),
        }

    def _viewer_review_context(self, freelancer_id: str, viewer_id: str | None, reviews: list[dict[str, Any]]) -> dict[str, Any]:
        empty = {
            "is_self": False,
            "saved": False,
            "can_review_freelancer": False,
            "already_reviewed_freelancer": False,
            "reviewable_projects": [],
        }
        if not viewer_id:
            return empty
        if viewer_id == freelancer_id:
            return {**empty, "is_self": True}
        with self.conn() as c:
            viewer = c.execute("SELECT id, role FROM users WHERE id = ?", (viewer_id,)).fetchone()
            saved = c.execute(
                "SELECT 1 FROM saved_freelancers WHERE client_id = ? AND freelancer_id = ?",
                (viewer_id, freelancer_id),
            ).fetchone()
            shared = c.execute(
                """
                SELECT id, title, status FROM projects
                WHERE client_id = ? AND freelancer_id = ? AND status != 'declined'
                ORDER BY updated_at DESC
                """,
                (viewer_id, freelancer_id),
            ).fetchall()
        if not viewer or viewer["role"] != "client":
            return {**empty, "saved": bool(saved)}
        reviewed_projects = {
            (r["review_type"], r["project_id"] or "")
            for r in reviews
            if r["client_id"] == viewer_id
        }
        reviewable = []
        for p in shared:
            if p["status"] not in ("active", "completed"):
                continue
            if ("project", p["id"]) in reviewed_projects:
                continue
            reviewable.append({"id": p["id"], "title": p["title"], "status": p["status"]})
        return {
            "is_self": False,
            "saved": bool(saved),
            "can_review_freelancer": bool(shared) and ("freelancer", "") not in reviewed_projects,
            "already_reviewed_freelancer": ("freelancer", "") in reviewed_projects,
            "reviewable_projects": reviewable,
        }

    def save_freelancer(self, client_id: str, freelancer_id: str) -> None:
        with self.conn() as c:
            fl = c.execute("SELECT id FROM users WHERE id = ? AND role = 'freelancer'", (freelancer_id,)).fetchone()
            if not fl:
                raise KeyError("Freelancer not found.")
            c.execute(
                """
                INSERT INTO saved_freelancers (client_id, freelancer_id, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(client_id, freelancer_id) DO NOTHING
                """,
                (client_id, freelancer_id, _now()),
            )

    def unsave_freelancer(self, client_id: str, freelancer_id: str) -> None:
        with self.conn() as c:
            c.execute(
                "DELETE FROM saved_freelancers WHERE client_id = ? AND freelancer_id = ?",
                (client_id, freelancer_id),
            )

    def list_saved_freelancers(self, client_id: str) -> list[dict[str, Any]]:
        with self.conn() as c:
            rows = c.execute(
                """
                SELECT u.* FROM saved_freelancers s
                JOIN users u ON u.id = s.freelancer_id
                WHERE s.client_id = ?
                ORDER BY s.created_at DESC
                """,
                (client_id,),
            ).fetchall()
        out = []
        for r in rows:
            u = self._user_dict(r)
            if not u:
                continue
            reviews = self.list_reviews_for_freelancer(u["id"])
            u["rating_summary"] = self._compute_rating_summary(reviews)
            u["saved"] = True
            out.append(u)
        return out

    def create_review(
        self,
        *,
        freelancer_id: str,
        client_id: str,
        review_type: str,
        rating: int,
        comment: str,
        project_id: str | None = None,
    ) -> dict[str, Any]:
        if rating < 1 or rating > 5:
            raise ValueError("Rating must be between 1 and 5 stars.")
        if review_type not in ("freelancer", "project"):
            raise ValueError("Review type must be 'freelancer' or 'project'.")
        if review_type == "project" and not project_id:
            raise ValueError("Please select a project for a project-based review.")
        clean_comment = comment.strip()
        if len(clean_comment) < 5:
            raise ValueError("Write at least a short note with your star rating.")

        with self.conn() as c:
            fl = c.execute("SELECT id, name FROM users WHERE id = ? AND role = 'freelancer'", (freelancer_id,)).fetchone()
            if not fl:
                raise KeyError("Freelancer not found.")
            if client_id == freelancer_id:
                raise ValueError("You cannot review your own profile.")
            shared = c.execute(
                """
                SELECT id, title, status, client_id, freelancer_id FROM projects
                WHERE client_id = ? AND freelancer_id = ? AND status != 'declined'
                """,
                (client_id, freelancer_id),
            ).fetchall()
            if not shared:
                raise ValueError("Reviews are limited to freelancers you have a project with.")
            if review_type == "project":
                prj = next((p for p in shared if p["id"] == project_id), None)
                if not prj:
                    raise KeyError("Project not found.")
                if prj["status"] not in ("active", "completed"):
                    raise ValueError("Project reviews unlock once work on that project has started.")
            else:
                project_id = None
            existing = c.execute(
                """
                SELECT id FROM reviews
                WHERE client_id = ? AND freelancer_id = ? AND review_type = ?
                  AND IFNULL(project_id, '') = IFNULL(?, '')
                """,
                (client_id, freelancer_id, review_type, project_id),
            ).fetchone()
            if existing:
                raise ValueError("You already reviewed this. Each freelancer and each project can be reviewed once.")
            rid = _uid("rev")
            now = _now()
            c.execute(
                """
                INSERT INTO reviews (id, freelancer_id, client_id, project_id, review_type, rating, comment, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rid, freelancer_id, client_id, project_id or None, review_type, int(rating), clean_comment, now),
            )
        client = self.get_user(client_id)
        cname = client["name"] if client else "A client"
        scope_label = "project review" if review_type == "project" else "freelancer review"
        self.add_notification(
            freelancer_id,
            project_id,
            "new_review",
            f"New {rating}★ {scope_label} from {cname}",
            clean_comment[:120],
        )
        return self.get_freelancer_profile(freelancer_id, viewer_id=client_id)  # type: ignore[return-value]

    def list_freelancers(self, viewer_id: str | None = None) -> list[dict[str, Any]]:
        saved_ids: set[str] = set()
        if viewer_id:
            with self.conn() as c:
                saved_ids = {
                    r["freelancer_id"]
                    for r in c.execute(
                        "SELECT freelancer_id FROM saved_freelancers WHERE client_id = ?",
                        (viewer_id,),
                    ).fetchall()
                }
        with self.conn() as c:
            rows = c.execute("SELECT * FROM users WHERE role = 'freelancer' ORDER BY created_at ASC").fetchall()
        out = []
        for r in rows:
            u = self._user_dict(r)
            if not u:
                continue
            reviews = self.list_reviews_for_freelancer(u["id"])
            u["rating_summary"] = self._compute_rating_summary(reviews)
            u["saved"] = u["id"] in saved_ids
            out.append(u)
        return out

    def list_demo_users(self) -> list[dict[str, Any]]:
        with self.conn() as c:
            rows = c.execute("SELECT * FROM users ORDER BY role DESC, created_at ASC LIMIT 4").fetchall()
        return [self._user_dict(r) for r in rows if r]  # type: ignore[misc]

    # --------------------------------------------------------- notifications
    def add_notification(self, user_id: str, project_id: str | None, kind: str, title: str, body: str) -> dict[str, Any]:
        nid = _uid("ntf")
        now = _now()
        with self.conn() as c:
            c.execute(
                """
                INSERT INTO notifications (id, user_id, project_id, kind, title, body, read, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (nid, user_id, project_id, kind, title, body, now),
            )
        return {"id": nid, "user_id": user_id, "project_id": project_id, "kind": kind, "title": title, "body": body, "read": False, "created_at": now}

    def list_notifications(self, user_id: str) -> list[dict[str, Any]]:
        with self.conn() as c:
            rows = c.execute(
                "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40",
                (user_id,),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "project_id": r["project_id"],
                "kind": r["kind"],
                "title": r["title"],
                "body": r["body"],
                "read": bool(r["read"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def mark_notifications_read(self, user_id: str) -> None:
        with self.conn() as c:
            c.execute("UPDATE notifications SET read = 1 WHERE user_id = ?", (user_id,))

    # -------------------------------------------------------------- projects
    def create_project_request(
        self,
        *,
        title: str,
        description: str,
        client_id: str,
        freelancer_id: str | None = None,
        expected_deadline: str = "",
        budget: str = "",
        reference_links: list[str] | None = None,
        attachments: list[dict[str, Any]] | None = None,
        client_lang: str = "en",
        llm: Any = None,
    ) -> dict[str, Any]:
        if not freelancer_id:
            freelancers = self.list_freelancers()
            freelancer_id = freelancers[0]["id"] if freelancers else None

        pid = _uid("prj")
        now = _now()
        with self.conn() as c:
            c.execute(
                """
                INSERT INTO projects (id, title, description, client_id, freelancer_id, status,
                    expected_deadline, budget, reference_links, attachments, client_lang, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pid,
                    title.strip(),
                    description.strip(),
                    client_id,
                    freelancer_id,
                    expected_deadline.strip(),
                    budget.strip(),
                    _jdumps(reference_links or []),
                    _jdumps(attachments or []),
                    client_lang,
                    now,
                    now,
                ),
            )
        # Immediately run Phase 3 AI Requirement Analyzer on the new request so it's ready for review
        self.run_project_analysis(pid, llm=llm)
        if freelancer_id:
            client = self.get_user(client_id)
            cname = client["name"] if client else "A client"
            self.add_notification(
                freelancer_id,
                pid,
                "new_request",
                "New project request received",
                f"{cname} submitted \"{title.strip()}\". Review AI analysis and accept to begin.",
            )
        return self.get_project_detail(pid, viewer_lang=client_lang)  # type: ignore[return-value]

    def update_client_project(
        self,
        project_id: str,
        client_id: str,
        *,
        title: str | None = None,
        description: str | None = None,
        expected_deadline: str | None = None,
        budget: str | None = None,
        reference_links: list[str] | None = None,
        attachments: list[dict[str, Any]] | None = None,
        client_lang: str | None = None,
        llm: Any = None,
    ) -> dict[str, Any]:
        """Let the owning client revise the details they originally submitted."""
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")
            if proj["client_id"] != client_id:
                raise PermissionError("Only the client who created this project can edit it.")
            if proj["status"] in ("completed", "declined"):
                raise ValueError("This project is closed, so its request details can no longer be edited.")

            new_title = title.strip() if title is not None else proj["title"]
            new_desc = description.strip() if description is not None else proj["description"]
            new_deadline = expected_deadline.strip() if expected_deadline is not None else proj["expected_deadline"]
            new_budget = budget.strip() if budget is not None else proj["budget"]
            new_links = [link.strip() for link in reference_links if link and link.strip()] if reference_links is not None else _jload(proj["reference_links"], [])
            new_attachments = attachments if attachments is not None else _jload(proj["attachments"], [])
            new_lang = (client_lang or proj["client_lang"] or "en").strip()
            if len(new_title) < 3:
                raise ValueError("Project name needs at least 3 characters.")
            if len(new_desc) < 8:
                raise ValueError("Description needs at least 8 characters.")

            changed_scope = (
                new_title != proj["title"]
                or new_desc != proj["description"]
                or new_deadline != (proj["expected_deadline"] or "")
                or new_budget != (proj["budget"] or "")
            )
            now = _now()
            c.execute(
                """
                UPDATE projects
                SET title = ?, description = ?, expected_deadline = ?, budget = ?,
                    reference_links = ?, attachments = ?, client_lang = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_title, new_desc, new_deadline, new_budget, _jdumps(new_links), _jdumps(new_attachments), new_lang, now, project_id),
            )
            freelancer_id = proj["freelancer_id"]
            status = proj["status"]

        if changed_scope and status in ("requested", "clarification", "brief_review"):
            self.run_project_analysis(project_id, llm=llm)
        if freelancer_id:
            bits = []
            if title is not None:
                bits.append(f"name → {new_title}")
            if expected_deadline is not None:
                bits.append(f"deadline → {new_deadline or 'cleared'}")
            if budget is not None:
                bits.append(f"budget → {new_budget or 'cleared'}")
            if description is not None:
                bits.append("description updated")
            self.add_notification(
                freelancer_id,
                project_id,
                "request_updated",
                "Client updated the project request",
                ", ".join(bits) or "Request details were edited.",
            )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def run_project_analysis(self, project_id: str, llm: Any = None) -> dict[str, Any]:
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")

        analysis = analyze_project_requirements(
            title=proj["title"],
            description=proj["description"],
            budget=proj["budget"],
            expected_deadline=proj["expected_deadline"],
            settings=self.settings,
            llm=llm,
        )
        aid = _uid("ana")
        now = _now()
        with self.conn() as c:
            c.execute(
                """
                INSERT INTO analyses (id, project_id, source, analyzed_text, confirmed, unclear, missing,
                    questions, dimensions, clarity, risks, meta, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    aid,
                    project_id,
                    analysis["meta"]["source"],
                    analysis["analyzed_text"],
                    _jdumps(analysis["confirmed"]),
                    _jdumps(analysis["unclear"]),
                    _jdumps(analysis["missing"]),
                    _jdumps(analysis["questions"]),
                    _jdumps(analysis["dimensions"]),
                    _jdumps(analysis["clarity"]),
                    _jdumps(analysis.get("risks", [])),
                    _jdumps(analysis["meta"]),
                    now,
                ),
            )
            # Sync clarification questions if none exist yet or replace unanswered ones
            existing_q = c.execute("SELECT id, question, answer FROM clarification_qa WHERE project_id = ?", (project_id,)).fetchall()
            existing_by_q = {r["question"].strip().lower(): r for r in existing_q}
            for q in analysis["questions"]:
                key = q["question"].strip().lower()
                if key not in existing_by_q:
                    c.execute(
                        """
                        INSERT INTO clarification_qa (id, project_id, question, priority, answer, created_at)
                        VALUES (?, ?, ?, ?, '', ?)
                        """,
                        (_uid("qa"), project_id, q["question"], q["priority"], now),
                    )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        return analysis

    def accept_project(self, project_id: str, freelancer_id: str) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")
            c.execute(
                "UPDATE projects SET status = 'clarification', freelancer_id = ?, updated_at = ? WHERE id = ?",
                (freelancer_id, now, project_id),
            )
        self.add_notification(
            proj["client_id"],
            project_id,
            "request_accepted",
            "Project request accepted",
            f"Your freelancer accepted \"{proj['title']}\" and moved it to requirement clarification.",
        )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def decline_project(self, project_id: str) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")
            c.execute("UPDATE projects SET status = 'declined', updated_at = ? WHERE id = ?", (now, project_id))
        self.add_notification(
            proj["client_id"],
            project_id,
            "request_declined",
            "Project request declined",
            f"The request \"{proj['title']}\" was declined by the freelancer.",
        )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def answer_clarifications(self, project_id: str, user_id: str, answers: dict[str, str], llm: Any = None) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")
            for qa_id, ans in answers.items():
                clean = (ans or "").strip()
                c.execute(
                    "UPDATE clarification_qa SET answer = ?, answered_by = ?, answered_at = ? WHERE id = ? AND project_id = ?",
                    (clean, user_id, now if clean else None, qa_id, project_id),
                )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))

        # Automatically refresh/generate the next brief draft when answers arrive
        self.generate_brief_version(project_id, llm=llm)
        if proj["freelancer_id"]:
            self.add_notification(
                proj["freelancer_id"],
                project_id,
                "clarification_answered",
                "Client answered clarification questions",
                f"New answers submitted for \"{proj['title']}\". Review the updated Project Brief.",
            )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def generate_brief_version(self, project_id: str, llm: Any = None) -> dict[str, Any]:
        detail = self.get_project_detail(project_id)
        if not detail:
            raise KeyError("Project not found")
        latest_analysis = detail["analysis"] or {}
        qa_list = detail["clarifications"]
        generated = generate_structured_brief(
            title=detail["title"],
            description=detail["description"],
            analysis=latest_analysis,
            qa_list=qa_list,
            budget=detail["budget"],
            deadline=detail["expected_deadline"],
            client_lang=detail["client_lang"],
            llm=llm,
        )
        now = _now()
        with self.conn() as c:
            row = c.execute("SELECT COALESCE(MAX(version), 0) AS max_v FROM project_briefs WHERE project_id = ?", (project_id,)).fetchone()
            next_v = int(row["max_v"]) + 1
            bid = _uid("brf")
            c.execute(
                """
                INSERT INTO project_briefs (id, project_id, version, sections, source, freelancer_approved, client_approved, created_at)
                VALUES (?, ?, ?, ?, ?, 0, 0, ?)
                """,
                (bid, project_id, next_v, _jdumps(generated["sections"]), generated["source"], now),
            )
            if detail["status"] in ("requested", "clarification"):
                c.execute("UPDATE projects SET status = 'brief_review', updated_at = ? WHERE id = ?", (now, project_id))
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def update_brief_sections(self, project_id: str, brief_id: str, sections: dict[str, str]) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            row = c.execute("SELECT * FROM project_briefs WHERE id = ? AND project_id = ?", (brief_id, project_id)).fetchone()
            if not row:
                raise KeyError("Brief not found")
            current = _jload(row["sections"], {})
            for k, v in sections.items():
                if isinstance(v, str):
                    current[k] = v.strip()
            # Editing resets approvals so both sides review the latest edits
            c.execute(
                """
                UPDATE project_briefs
                SET sections = ?, freelancer_approved = 0, client_approved = 0, approved_at = NULL
                WHERE id = ?
                """,
                (_jdumps(current), brief_id),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def approve_brief(self, project_id: str, brief_id: str, role: str) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            row = c.execute("SELECT * FROM project_briefs WHERE id = ? AND project_id = ?", (brief_id, project_id)).fetchone()
            if not proj or not row:
                raise KeyError("Brief not found")
            col = "freelancer_approved" if role == "freelancer" else "client_approved"
            c.execute(f"UPDATE project_briefs SET {col} = 1 WHERE id = ?", (brief_id,))
            updated = c.execute("SELECT * FROM project_briefs WHERE id = ?", (brief_id,)).fetchone()
            both = bool(updated["freelancer_approved"]) and bool(updated["client_approved"])
            if both:
                c.execute("UPDATE project_briefs SET approved_at = ? WHERE id = ?", (now, brief_id))
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))

        other_id = proj["client_id"] if role == "freelancer" else proj["freelancer_id"]
        if other_id:
            if both:
                self.add_notification(
                    other_id,
                    project_id,
                    "brief_approved",
                    "Project brief approved by both parties",
                    f"Brief v{updated['version']} for \"{proj['title']}\" is approved. Execution can now start!",
                )
            else:
                self.add_notification(
                    other_id,
                    project_id,
                    "brief_sent",
                    "Brief approval requested",
                    f"The {role} approved Brief v{updated['version']} for \"{proj['title']}\". Your approval is needed.",
                )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    # ------------------------------------------------- Phase 4: Start Project
    def start_project(self, project_id: str, freelancer_id: str, llm: Any = None) -> dict[str, Any]:
        detail = self.get_project_detail(project_id)
        if not detail:
            raise KeyError("Project not found")

        now = _now()
        with self.conn() as c:
            existing_ms = c.execute("SELECT COUNT(*) AS cnt FROM milestones WHERE project_id = ?", (project_id,)).fetchone()["cnt"]
            if existing_ms == 0:
                latest_brief = detail["briefs"][0] if detail["briefs"] else None
                sections = latest_brief["sections"] if latest_brief else {}
                suggested = suggest_milestones(
                    title=detail["title"],
                    brief_sections=sections,
                    analysis=detail["analysis"],
                    llm=llm,
                )
                for idx, m in enumerate(suggested):
                    mid = _uid("ms")
                    c.execute(
                        """
                        INSERT INTO milestones (id, project_id, title, description, order_index, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (mid, project_id, m["title"], m.get("description", ""), idx, now),
                    )
                    for t in m["tasks"]:
                        c.execute(
                            """
                            INSERT INTO tasks (id, project_id, milestone_id, title, status, weight, updated_at)
                            VALUES (?, ?, ?, ?, 'pending', ?, ?)
                            """,
                            (_uid("tsk"), project_id, mid, t["title"], int(t.get("weight", 1)), now),
                        )
            c.execute("UPDATE projects SET status = 'active', freelancer_id = ?, updated_at = ? WHERE id = ?", (freelancer_id, now, project_id))

        self.add_notification(
            detail["client_id"],
            project_id,
            "project_started",
            "Project execution started",
            f"Your freelancer has started working on your project \"{detail['title']}\".",
        )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    # --------------------------------------- Phase 4 & 5: Milestones & Tasks
    def create_milestone(self, project_id: str, title: str, description: str = "", due_date: str = "") -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            idx = int(c.execute("SELECT COALESCE(MAX(order_index), -1) + 1 FROM milestones WHERE project_id = ?", (project_id,)).fetchone()[0])
            mid = _uid("ms")
            c.execute(
                "INSERT INTO milestones (id, project_id, title, description, order_index, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (mid, project_id, title.strip(), description.strip(), idx, due_date.strip(), now),
            )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def update_milestone(self, project_id: str, milestone_id: str, *, title: str | None = None, description: str | None = None, due_date: str | None = None) -> dict[str, Any]:
        with self.conn() as c:
            row = c.execute("SELECT * FROM milestones WHERE id = ? AND project_id = ?", (milestone_id, project_id)).fetchone()
            if not row:
                raise KeyError("Milestone not found")
            c.execute(
                "UPDATE milestones SET title = ?, description = ?, due_date = ? WHERE id = ?",
                (
                    title.strip() if title is not None else row["title"],
                    description.strip() if description is not None else row["description"],
                    due_date.strip() if due_date is not None else row["due_date"],
                    milestone_id,
                ),
            )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def delete_milestone(self, project_id: str, milestone_id: str) -> dict[str, Any]:
        with self.conn() as c:
            c.execute("DELETE FROM milestones WHERE id = ? AND project_id = ?", (milestone_id, project_id))
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def create_task(self, project_id: str, milestone_id: str, title: str, weight: int = 1) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            c.execute(
                "INSERT INTO tasks (id, project_id, milestone_id, title, status, weight, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)",
                (_uid("tsk"), project_id, milestone_id, title.strip(), max(1, min(5, int(weight))), now),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def update_task(self, project_id: str, task_id: str, *, status: str | None = None, title: str | None = None, weight: int | None = None, notes: str | None = None) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            row = c.execute("SELECT * FROM tasks WHERE id = ? AND project_id = ?", (task_id, project_id)).fetchone()
            if not row:
                raise KeyError("Task not found")
            c.execute(
                "UPDATE tasks SET status = ?, title = ?, weight = ?, notes = ?, updated_at = ? WHERE id = ?",
                (
                    status if status in ("pending", "in_progress", "completed") else row["status"],
                    title.strip() if title is not None else row["title"],
                    max(1, min(5, int(weight))) if weight is not None else row["weight"],
                    notes.strip() if notes is not None else row["notes"],
                    now,
                    task_id,
                ),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def delete_task(self, project_id: str, task_id: str) -> dict[str, Any]:
        with self.conn() as c:
            c.execute("DELETE FROM tasks WHERE id = ? AND project_id = ?", (task_id, project_id))
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def publish_progress_update(self, project_id: str, author_id: str, summary: str) -> dict[str, Any]:
        detail = self.get_project_detail(project_id)
        if not detail:
            raise KeyError("Project not found")
        prog = detail["progress"]
        tasks = [t for m in detail["milestones"] for t in m["tasks"]]
        snapshot = {
            "completed": [t["title"] for t in tasks if t["status"] == "completed"],
            "in_progress": [t["title"] for t in tasks if t["status"] == "in_progress"],
            "pending": [t["title"] for t in tasks if t["status"] == "pending"],
            "percent": prog["percent"],
        }
        now = _now()
        with self.conn() as c:
            c.execute(
                """
                INSERT INTO progress_updates (id, project_id, author_id, summary, task_snapshot, computed_progress, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (_uid("upd"), project_id, author_id, summary.strip(), _jdumps(snapshot), prog["percent"], now),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))

        self.add_notification(
            detail["client_id"],
            project_id,
            "progress_update",
            f"Progress update ({prog['percent']}% complete)",
            summary.strip()[:140],
        )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    # ---------------------------------------------- Phase 6: Live Previews
    def publish_preview(
        self,
        *,
        project_id: str,
        created_by: str,
        title: str,
        preview_url: str,
        screenshot_url: str = "",
        notes: str = "",
    ) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")
            max_v = int(c.execute("SELECT COALESCE(MAX(version_number), 0) FROM preview_versions WHERE project_id = ?", (project_id,)).fetchone()[0])
            ver = max_v + 1
            pid = _uid("prv")
            c.execute(
                """
                INSERT INTO preview_versions (id, project_id, version_number, title, preview_url, screenshot_url, notes, status, created_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, ?)
                """,
                (pid, project_id, ver, title.strip(), preview_url.strip(), screenshot_url.strip(), notes.strip(), created_by, now),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        self.add_notification(
            proj["client_id"],
            project_id,
            "preview_published",
            f"Live Preview v{ver} ready for review",
            f"{title.strip()} was published for \"{proj['title']}\". Open Live Preview to test & leave feedback.",
        )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def add_preview_feedback(
        self,
        *,
        project_id: str,
        preview_id: str,
        author_id: str,
        section_label: str,
        viewport: str,
        comment: str,
        decision: str,
    ) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            prv = c.execute("SELECT * FROM preview_versions WHERE id = ? AND project_id = ?", (preview_id, project_id)).fetchone()
            if not proj or not prv:
                raise KeyError("Preview not found")
            c.execute(
                """
                INSERT INTO preview_feedback (id, preview_id, project_id, author_id, section_label, viewport, comment, decision, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (_uid("pfb"), preview_id, project_id, author_id, section_label.strip() or "General", viewport, comment.strip(), decision, now),
            )
            if decision == "approve":
                c.execute("UPDATE preview_versions SET status = 'approved' WHERE id = ?", (preview_id,))
            elif decision == "request_changes":
                c.execute("UPDATE preview_versions SET status = 'changes_requested' WHERE id = ?", (preview_id,))
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))

        target_uid = proj["freelancer_id"] if author_id == proj["client_id"] else proj["client_id"]
        if target_uid:
            label = "Preview approved" if decision == "approve" else ("Changes requested on preview" if decision == "request_changes" else "New preview feedback")
            self.add_notification(target_uid, project_id, "preview_feedback", label, f"v{prv['version_number']} ({section_label}): {comment.strip()[:120]}")
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    # --------------------------------------- Phase 7: Multilingual Messages
    def send_message(
        self,
        *,
        project_id: str,
        sender_id: str,
        text: str,
        sender_lang: str,
        llm: Any = None,
    ) -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")
            client = c.execute("SELECT preferred_lang FROM users WHERE id = ?", (proj["client_id"],)).fetchone()
            freelancer = c.execute("SELECT preferred_lang FROM users WHERE id = ?", (proj["freelancer_id"],)).fetchone() if proj["freelancer_id"] else None

        target_langs = {sender_lang, proj["client_lang"] or "en"}
        if client:
            target_langs.add(client["preferred_lang"])
        if freelancer:
            target_langs.add(freelancer["preferred_lang"])

        translations: dict[str, str] = {sender_lang: text.strip()}
        for lang in target_langs:
            if lang != sender_lang:
                translations[lang] = translate_message(text, sender_lang, lang, llm=llm)["translated_text"]

        mid = _uid("msg")
        with self.conn() as c:
            c.execute(
                """
                INSERT INTO messages (id, project_id, sender_id, original_text, sender_lang, translations, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (mid, project_id, sender_id, text.strip(), sender_lang, _jdumps(translations), now),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))

        recipient_id = proj["freelancer_id"] if sender_id == proj["client_id"] else proj["client_id"]
        if recipient_id:
            recipient = self.get_user(recipient_id)
            rec_lang = recipient["preferred_lang"] if recipient else "en"
            preview_txt = translations.get(rec_lang, text.strip())
            self.add_notification(recipient_id, project_id, "new_message", f"New message in {proj['title']}", preview_txt[:120])
        return self.get_project_detail(project_id, viewer_lang=sender_lang)  # type: ignore[return-value]

    def list_messages(self, project_id: str, viewer_lang: str = "en", llm: Any = None) -> list[dict[str, Any]]:
        with self.conn() as c:
            rows = c.execute(
                """
                SELECT m.*, u.name AS sender_name, u.role AS sender_role
                FROM messages m
                JOIN users u ON u.id = m.sender_id
                WHERE m.project_id = ?
                ORDER BY m.created_at ASC
                """,
                (project_id,),
            ).fetchall()
            out = []
            for r in rows:
                trans = _jload(r["translations"], {})
                if viewer_lang not in trans:
                    t_res = translate_message(r["original_text"], r["sender_lang"], viewer_lang, llm=llm)
                    trans[viewer_lang] = t_res["translated_text"]
                    c.execute("UPDATE messages SET translations = ? WHERE id = ?", (_jdumps(trans), r["id"]))
                out.append({
                    "id": r["id"],
                    "sender_id": r["sender_id"],
                    "sender_name": r["sender_name"],
                    "sender_role": r["sender_role"],
                    "original_text": r["original_text"],
                    "sender_lang": r["sender_lang"],
                    "target_lang": viewer_lang,
                    "translated_text": trans.get(viewer_lang, r["original_text"]),
                    "translations": trans,
                    "created_at": r["created_at"],
                })
        return out

    # ----------------------------------- Phase 8: Change Requests & Versioning
    def submit_change_request(self, project_id: str, requested_by: str, request_text: str, llm: Any = None) -> dict[str, Any]:
        detail = self.get_project_detail(project_id)
        if not detail:
            raise KeyError("Project not found")
        latest_brief = detail["briefs"][0] if detail["briefs"] else None
        sections = latest_brief["sections"] if latest_brief else {}
        impact = analyze_change_request(
            request_text=request_text,
            brief_sections=sections,
            project_title=detail["title"],
            llm=llm,
        )
        now = _now()
        cid = _uid("chg")
        with self.conn() as c:
            c.execute(
                """
                INSERT INTO change_requests (id, project_id, requested_by, request_text, original_requirement,
                    new_requirement, what_changed, additional_work, timeline_impact, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
                """,
                (
                    cid,
                    project_id,
                    requested_by,
                    request_text.strip(),
                    impact["original_requirement"],
                    impact["new_requirement"],
                    impact["what_changed"],
                    impact["additional_work"],
                    impact["timeline_impact"],
                    now,
                ),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))

        target_id = detail["freelancer_id"] if requested_by == detail["client_id"] else detail["client_id"]
        if target_id:
            self.add_notification(
                target_id,
                project_id,
                "change_request",
                "Scope change impact detected",
                f"{impact['what_changed']} ({impact['timeline_impact']})",
            )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def respond_change_request(self, project_id: str, change_id: str, decision: str) -> dict[str, Any]:
        # decision: 'freelancer_accepted' | 'freelancer_rejected' | 'approved'
        now = _now()
        with self.conn() as c:
            chg = c.execute("SELECT * FROM change_requests WHERE id = ? AND project_id = ?", (change_id, project_id)).fetchone()
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not chg or not proj:
                raise KeyError("Change request not found")
            c.execute(
                "UPDATE change_requests SET status = ?, resolved_at = ? WHERE id = ?",
                (decision, now if decision in ("approved", "freelancer_rejected") else None, change_id),
            )
            if decision == "approved":
                latest = c.execute(
                    "SELECT * FROM project_briefs WHERE project_id = ? ORDER BY version DESC LIMIT 1",
                    (project_id,),
                ).fetchone()
                if latest:
                    sections = _jload(latest["sections"], {})
                    existing_func = sections.get("functional_requirements", "")
                    sections["functional_requirements"] = (
                        existing_func + f"\n- [Approved Change] {chg['new_requirement']}"
                    ).strip()
                    sections["constraints"] = (
                        sections.get("constraints", "") + f"\n- Change Impact: {chg['timeline_impact']}"
                    ).strip()
                    next_v = int(latest["version"]) + 1
                    c.execute(
                        """
                        INSERT INTO project_briefs (id, project_id, version, sections, source, freelancer_approved, client_approved, created_at, approved_at)
                        VALUES (?, ?, ?, ?, 'change_order', 1, 1, ?, ?)
                        """,
                        (_uid("brf"), project_id, next_v, _jdumps(sections), now, now),
                    )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))

        return self.get_project_detail(project_id)  # type: ignore[return-value]

    # --------------------------------------- Phase 9: Deliverables & Complete
    def submit_deliverable(self, project_id: str, submitted_by: str, title: str, file_url: str, description: str = "", version_label: str = "v1.0") -> dict[str, Any]:
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if not proj:
                raise KeyError("Project not found")
            c.execute(
                """
                INSERT INTO deliverables (id, project_id, title, description, file_url, version_label, status, submitted_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'submitted', ?, ?)
                """,
                (_uid("dlv"), project_id, title.strip(), description.strip(), file_url.strip(), version_label.strip(), submitted_by, now),
            )
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        self.add_notification(
            proj["client_id"],
            project_id,
            "deliverable_submitted",
            f"Final deliverable submitted: {title.strip()}",
            "Review the deliverable and approve to mark the project complete.",
        )
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    def review_deliverable(self, project_id: str, deliverable_id: str, decision: str, feedback_note: str = "") -> dict[str, Any]:
        # decision: 'approved' | 'revision_requested'
        now = _now()
        with self.conn() as c:
            proj = c.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            dlv = c.execute("SELECT * FROM deliverables WHERE id = ? AND project_id = ?", (deliverable_id, project_id)).fetchone()
            if not proj or not dlv:
                raise KeyError("Deliverable not found")
            c.execute(
                "UPDATE deliverables SET status = ?, feedback_note = ? WHERE id = ?",
                (decision, feedback_note.strip(), deliverable_id),
            )
            if decision == "approved":
                c.execute("UPDATE projects SET status = 'completed', updated_at = ? WHERE id = ?", (now, project_id))
            c.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        if proj["freelancer_id"]:
            title_msg = "Project marked Completed!" if decision == "approved" else "Final deliverable revision requested"
            self.add_notification(proj["freelancer_id"], project_id, "deliverable_reviewed", title_msg, feedback_note.strip() or dlv["title"])
        return self.get_project_detail(project_id)  # type: ignore[return-value]

    # --------------------------------------------------------- read/list views
    def list_projects_for_user(self, user: dict[str, Any]) -> list[dict[str, Any]]:
        with self.conn() as c:
            if user["role"] == "client":
                rows = c.execute(
                    """
                    SELECT p.*, cu.name AS client_name, fu.name AS freelancer_name
                    FROM projects p
                    JOIN users cu ON cu.id = p.client_id
                    LEFT JOIN users fu ON fu.id = p.freelancer_id
                    WHERE p.client_id = ?
                    ORDER BY p.updated_at DESC
                    """,
                    (user["id"],),
                ).fetchall()
            else:
                rows = c.execute(
                    """
                    SELECT p.*, cu.name AS client_name, fu.name AS freelancer_name
                    FROM projects p
                    JOIN users cu ON cu.id = p.client_id
                    LEFT JOIN users fu ON fu.id = p.freelancer_id
                    WHERE p.freelancer_id = ? OR (p.freelancer_id IS NULL AND p.status = 'requested')
                    ORDER BY p.updated_at DESC
                    """,
                    (user["id"],),
                ).fetchall()

            summaries = []
            for p in rows:
                pid = p["id"]
                tasks = [dict(t) for t in c.execute("SELECT * FROM tasks WHERE project_id = ?", (pid,)).fetchall()]
                prog = calculate_progress(tasks)
                latest_upd = c.execute("SELECT summary, computed_progress, created_at FROM progress_updates WHERE project_id = ? ORDER BY created_at DESC LIMIT 1", (pid,)).fetchone()
                latest_prv = c.execute("SELECT id, version_number, title, preview_url, status FROM preview_versions WHERE project_id = ? ORDER BY version_number DESC LIMIT 1", (pid,)).fetchone()
                open_qa = c.execute("SELECT COUNT(*) FROM clarification_qa WHERE project_id = ? AND TRIM(COALESCE(answer, '')) = ''", (pid,)).fetchone()[0]
                latest_brf = c.execute("SELECT version, freelancer_approved, client_approved FROM project_briefs WHERE project_id = ? ORDER BY version DESC LIMIT 1", (pid,)).fetchone()
                latest_ana = c.execute("SELECT clarity FROM analyses WHERE project_id = ? ORDER BY created_at DESC LIMIT 1", (pid,)).fetchone()

                summaries.append({
                    "id": pid,
                    "title": p["title"],
                    "description": p["description"],
                    "status": p["status"],
                    "client_id": p["client_id"],
                    "client_name": p["client_name"],
                    "freelancer_id": p["freelancer_id"],
                    "freelancer_name": p["freelancer_name"],
                    "expected_deadline": p["expected_deadline"],
                    "budget": p["budget"],
                    "client_lang": p["client_lang"],
                    "progress": prog,
                    "open_questions_count": open_qa,
                    "clarity": _jload(latest_ana["clarity"], {}) if latest_ana else {},
                    "latest_update": dict(latest_upd) if latest_upd else None,
                    "latest_preview": dict(latest_prv) if latest_prv else None,
                    "latest_brief": {
                        "version": latest_brf["version"],
                        "freelancer_approved": bool(latest_brf["freelancer_approved"]),
                        "client_approved": bool(latest_brf["client_approved"]),
                    } if latest_brf else None,
                    "created_at": p["created_at"],
                    "updated_at": p["updated_at"],
                })
        return summaries

    def user_can_access_project(self, user: dict[str, Any], project_id: str) -> bool:
        with self.conn() as c:
            row = c.execute("SELECT client_id, freelancer_id, status FROM projects WHERE id = ?", (project_id,)).fetchone()
        if not row:
            return False
        if user["role"] == "client":
            return row["client_id"] == user["id"]
        return row["freelancer_id"] == user["id"] or (row["freelancer_id"] is None and row["status"] == "requested")

    def get_project_detail(self, project_id: str, viewer_lang: str = "en", llm: Any = None) -> dict[str, Any] | None:
        with self.conn() as c:
            p = c.execute(
                """
                SELECT p.*, cu.name AS client_name, cu.email AS client_email, cu.preferred_lang AS client_user_lang,
                       fu.name AS freelancer_name, fu.email AS freelancer_email, fu.preferred_lang AS freelancer_lang
                FROM projects p
                JOIN users cu ON cu.id = p.client_id
                LEFT JOIN users fu ON fu.id = p.freelancer_id
                WHERE p.id = ?
                """,
                (project_id,),
            ).fetchone()
            if not p:
                return None

            ana_row = c.execute("SELECT * FROM analyses WHERE project_id = ? ORDER BY created_at DESC LIMIT 1", (project_id,)).fetchone()
            analysis = None
            if ana_row:
                analysis = {
                    "id": ana_row["id"],
                    "source": ana_row["source"],
                    "analyzed_text": ana_row["analyzed_text"],
                    "confirmed": _jload(ana_row["confirmed"], []),
                    "unclear": _jload(ana_row["unclear"], []),
                    "missing": _jload(ana_row["missing"], []),
                    "questions": _jload(ana_row["questions"], []),
                    "dimensions": _jload(ana_row["dimensions"], []),
                    "clarity": _jload(ana_row["clarity"], {}),
                    "risks": _jload(ana_row["risks"], []) if "risks" in ana_row.keys() else [],
                    "meta": _jload(ana_row["meta"], {}),
                    "created_at": ana_row["created_at"],
                }

            qa_rows = c.execute("SELECT * FROM clarification_qa WHERE project_id = ? ORDER BY created_at ASC", (project_id,)).fetchall()
            clarifications = [dict(r) for r in qa_rows]

            brief_rows = c.execute("SELECT * FROM project_briefs WHERE project_id = ? ORDER BY version DESC", (project_id,)).fetchall()
            briefs = [
                {
                    "id": r["id"],
                    "version": r["version"],
                    "sections": _jload(r["sections"], {}),
                    "source": r["source"],
                    "freelancer_approved": bool(r["freelancer_approved"]),
                    "client_approved": bool(r["client_approved"]),
                    "both_approved": bool(r["freelancer_approved"]) and bool(r["client_approved"]),
                    "created_at": r["created_at"],
                    "approved_at": r["approved_at"],
                }
                for r in brief_rows
            ]

            ms_rows = c.execute("SELECT * FROM milestones WHERE project_id = ? ORDER BY order_index ASC, created_at ASC", (project_id,)).fetchall()
            task_rows = c.execute("SELECT * FROM tasks WHERE project_id = ? ORDER BY updated_at ASC", (project_id,)).fetchall()
            tasks_list = [dict(t) for t in task_rows]
            progress = calculate_progress(tasks_list)

            milestones = []
            for m in ms_rows:
                m_tasks = [t for t in tasks_list if t["milestone_id"] == m["id"]]
                m_prog = progress["milestone_progress"].get(m["id"], {"total": 0, "completed": 0, "percent": 0})
                milestones.append({
                    "id": m["id"],
                    "title": m["title"],
                    "description": m["description"],
                    "order_index": m["order_index"],
                    "due_date": m["due_date"],
                    "progress": m_prog,
                    "tasks": m_tasks,
                })

            upd_rows = c.execute(
                """
                SELECT pu.*, u.name AS author_name
                FROM progress_updates pu
                JOIN users u ON u.id = pu.author_id
                WHERE pu.project_id = ?
                ORDER BY pu.created_at DESC
                """,
                (project_id,),
            ).fetchall()
            updates = [
                {
                    "id": r["id"],
                    "author_id": r["author_id"],
                    "author_name": r["author_name"],
                    "summary": r["summary"],
                    "task_snapshot": _jload(r["task_snapshot"], {}),
                    "computed_progress": r["computed_progress"],
                    "created_at": r["created_at"],
                }
                for r in upd_rows
            ]

            prv_rows = c.execute("SELECT * FROM preview_versions WHERE project_id = ? ORDER BY version_number DESC", (project_id,)).fetchall()
            fb_rows = c.execute(
                """
                SELECT pf.*, u.name AS author_name, u.role AS author_role
                FROM preview_feedback pf
                JOIN users u ON u.id = pf.author_id
                WHERE pf.project_id = ?
                ORDER BY pf.created_at DESC
                """,
                (project_id,),
            ).fetchall()
            previews = []
            for prv in prv_rows:
                previews.append({
                    "id": prv["id"],
                    "version_number": prv["version_number"],
                    "title": prv["title"],
                    "preview_url": prv["preview_url"],
                    "screenshot_url": prv["screenshot_url"],
                    "notes": prv["notes"],
                    "status": prv["status"],
                    "created_at": prv["created_at"],
                    "feedback": [dict(f) for f in fb_rows if f["preview_id"] == prv["id"]],
                })

            chg_rows = c.execute(
                """
                SELECT cr.*, u.name AS requester_name
                FROM change_requests cr
                JOIN users u ON u.id = cr.requested_by
                WHERE cr.project_id = ?
                ORDER BY cr.created_at DESC
                """,
                (project_id,),
            ).fetchall()
            changes = [dict(r) for r in chg_rows]

            dlv_rows = c.execute(
                """
                SELECT d.*, u.name AS submitted_by_name
                FROM deliverables d
                JOIN users u ON u.id = d.submitted_by
                WHERE d.project_id = ?
                ORDER BY d.created_at DESC
                """,
                (project_id,),
            ).fetchall()
            deliverables = [dict(r) for r in dlv_rows]

        messages = self.list_messages(project_id, viewer_lang=viewer_lang, llm=llm)

        return {
            "id": p["id"],
            "title": p["title"],
            "description": p["description"],
            "status": p["status"],
            "client_id": p["client_id"],
            "client_name": p["client_name"],
            "client_email": p["client_email"],
            "freelancer_id": p["freelancer_id"],
            "freelancer_name": p["freelancer_name"],
            "freelancer_email": p["freelancer_email"],
            "freelancer_lang": p["freelancer_lang"] or "en",
            "expected_deadline": p["expected_deadline"],
            "budget": p["budget"],
            "reference_links": _jload(p["reference_links"], []),
            "attachments": _jload(p["attachments"], []),
            "client_lang": p["client_lang"],
            "analysis": analysis,
            "clarifications": clarifications,
            "briefs": briefs,
            "milestones": milestones,
            "progress": progress,
            "progress_updates": updates,
            "previews": previews,
            "messages": messages,
            "change_requests": changes,
            "deliverables": deliverables,
            "created_at": p["created_at"],
            "updated_at": p["updated_at"],
        }

    # ----------------------------------------------------------- demo seeding
    def seed_if_empty(self) -> None:
        with self.conn() as c:
            count = c.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if count > 0:
            return

        freelancer = self.create_user(
            name="Aarav Mehta",
            email="aarav@briefready.dev",
            password="demo1234",
            role="freelancer",
            preferred_lang="hi",
            company="Mehta Studio",
            headline="Full-Stack Web & E-Commerce Product Engineer",
            bio="6+ years turning unclear startup ideas into transparent, on-time React, Next.js, and FastAPI web applications with Stripe/Razorpay integrations.",
            skills=["React", "Next.js", "FastAPI", "PostgreSQL", "Stripe", "UI/UX Design", "E-Commerce"],
            hourly_rate="$45/hr",
            portfolio_url="https://mehtastudio.dev",
        )
        client1 = self.create_user(
            name="Sarah Jenkins",
            email="sarah@acmeretail.com",
            password="demo1234",
            role="client",
            preferred_lang="en",
            company="Acme Retail",
        )
        client2 = self.create_user(
            name="Marcus Chen",
            email="marcus@fitpulse.io",
            password="demo1234",
            role="client",
            preferred_lang="en",
            company="FitPulse Coaching",
        )

        # 1. Active Project: NovaShop E-Commerce Platform (all 8 phases populated!)
        p1 = self.create_project_request(
            title="NovaShop E-Commerce Platform",
            description=(
                "I want an e-commerce website where users can register, browse products, "
                "add products to cart, make payments and track their orders. "
                "Must work on mobile and support 5 main pages: Home, Shop, Product Detail, Cart, and Orders."
            ),
            client_id=client1["id"],
            freelancer_id=freelancer["id"],
            expected_deadline="28 December 2026",
            budget="$3,500",
            reference_links=["https://novashop-inspiration.example.com"],
            attachments=[{"name": "brand_palette_v1.pdf", "size": "1.2 MB", "type": "application/pdf"}],
            client_lang="en",
        )
        p1_id = p1["id"]
        self.accept_project(p1_id, freelancer["id"])
        # Answer clarification questions
        qa_answers = {}
        for q in p1["clarifications"]:
            qt = q["question"].lower()
            if "payment" in qt:
                qa_answers[q["id"]] = "Use Stripe for card payments and Apple Pay."
            elif "admin" in qt:
                qa_answers[q["id"]] = "Yes, include a lightweight admin dashboard to add products and update order status."
            elif "filter" in qt or "search" in qt:
                qa_answers[q["id"]] = "Filter by category, price range, and in-stock status."
            elif "revision" in qt:
                qa_answers[q["id"]] = "2 rounds of design and functional revisions."
            elif "content" in qt:
                qa_answers[q["id"]] = "Client will provide product photos and descriptions; freelancer handles layout copy."
            else:
                qa_answers[q["id"]] = "Done when checkout, Stripe test payments, and order tracking work smoothly on mobile and desktop."
        p1 = self.answer_clarifications(p1_id, client1["id"], qa_answers)
        brief1_id = p1["briefs"][0]["id"]
        self.approve_brief(p1_id, brief1_id, "freelancer")
        self.approve_brief(p1_id, brief1_id, "client")
        p1 = self.start_project(p1_id, freelancer["id"])

        # Mark realistic progress on tasks
        all_tasks = [t for m in p1["milestones"] for t in m["tasks"]]
        for idx, t in enumerate(all_tasks):
            if idx < 5:
                self.update_task(p1_id, t["id"], status="completed")
            elif idx < 7:
                self.update_task(p1_id, t["id"], status="in_progress")

        self.publish_progress_update(
            p1_id,
            freelancer["id"],
            "Day 1-3: Design system, Homepage, Product Catalogue, and User Registration completed. Shopping Cart and Stripe Checkout integration are in progress.",
        )
        # Publish 2 live preview versions + feedback
        p1 = self.publish_preview(
            project_id=p1_id,
            created_by=freelancer["id"],
            title="Storefront & Catalogue Foundation",
            preview_url="demo://novashop-v1",
            notes="Initial responsive storefront with Home, Product Catalogue, and Cart drawer.",
        )
        prv1_id = p1["previews"][0]["id"]
        self.add_preview_feedback(
            project_id=p1_id,
            preview_id=prv1_id,
            author_id=client1["id"],
            section_label="Product Grid & Filters",
            viewport="mobile",
            comment="Love the typography! On mobile, please make the price filter pills easier to tap.",
            decision="request_changes",
        )
        p1 = self.publish_preview(
            project_id=p1_id,
            created_by=freelancer["id"],
            title="Mobile Filter Polish & Order Tracker",
            preview_url="demo://novashop-v2",
            notes="Enlarged mobile filter pills, added live Order Tracking stepper and Stripe test checkout.",
        )
        prv2_id = p1["previews"][0]["id"]
        self.add_preview_feedback(
            project_id=p1_id,
            preview_id=prv2_id,
            author_id=client1["id"],
            section_label="Checkout & Order Stepper",
            viewport="desktop",
            comment="Checkout stepper is super clean and clear. Approving v2!",
            decision="approve",
        )

        # Multilingual messages (Sarah in EN <-> Aarav in HI)
        self.send_message(
            project_id=p1_id,
            sender_id=client1["id"],
            text="Hello Aarav, please review the mobile checkout and let me know when the latest preview is ready.",
            sender_lang="en",
        )
        self.send_message(
            project_id=p1_id,
            sender_id=freelancer["id"],
            text="नमस्ते Sarah, मैंने मोबाइल चेकआउट और कार्ट प्रीव्यू अपडेट कर दिया है। कृपया देखें और बताएं।",
            sender_lang="hi",
        )

        # Scope Change Request (Phase 8)
        self.submit_change_request(
            p1_id,
            client1["id"],
            "Can we also add 2 extra pages for Customer Wishlist and Loyalty Points rewards?",
        )

        # 2. Brief Review Project: FitPulse Coaching Portal
        p2 = self.create_project_request(
            title="FitPulse Coaching Portal",
            description="Hey, looking for a clean modern coaching website with booking and online payments asap, price flexible.",
            client_id=client2["id"],
            freelancer_id=freelancer["id"],
            expected_deadline="",
            budget="",
            client_lang="en",
        )
        self.accept_project(p2["id"], freelancer["id"])
        p2 = self.generate_brief_version(p2["id"])
        self.approve_brief(p2["id"], p2["briefs"][0]["id"], "freelancer")

        # 3. New Request (Not accepted yet!): GreenLeaf Cafe
        self.create_project_request(
            title="GreenLeaf Café Menu & Table Booking",
            description="We need a responsive website for our cafe with an interactive menu, table reservation booking form, and Google Maps location. Home, Menu, Reserve, and Contact pages. Budget $1,200, launch by 15 January 2027.",
            client_id=client1["id"],
            freelancer_id=freelancer["id"],
            expected_deadline="15 January 2027",
            budget="$1,200",
            reference_links=["https://greenleaf-sample.example.com"],
            client_lang="en",
        )

        # 4. Completed Project + Freelancer & Project Reviews
        p4 = self.create_project_request(
            title="PulsePay SaaS Landing & Pricing",
            description="5 page marketing site (Home, Features, Pricing, About, Contact) with Stripe subscription checkout and responsive mobile layout. Budget $2,000, deadline 15 November 2026.",
            client_id=client1["id"],
            freelancer_id=freelancer["id"],
            expected_deadline="15 November 2026",
            budget="$2,000",
            client_lang="en",
        )
        self.accept_project(p4["id"], freelancer["id"])
        p4 = self.generate_brief_version(p4["id"])
        b4 = p4["briefs"][0]["id"]
        self.approve_brief(p4["id"], b4, "freelancer")
        self.approve_brief(p4["id"], b4, "client")
        p4 = self.start_project(p4["id"], freelancer["id"])
        for t in [t for m in p4["milestones"] for t in m["tasks"]]:
            self.update_task(p4["id"], t["id"], status="completed")
        p4 = self.submit_deliverable(
            p4["id"],
            freelancer["id"],
            "PulsePay Production Site & Handover Docs",
            "https://github.com/mehtastudio/pulsepay-handover",
            "Complete Next.js + Stripe pricing pages deployed and verified.",
            "v1.0",
        )
        self.review_deliverable(
            p4["id"],
            p4["deliverables"][0]["id"],
            "approved",
            "Shipped ahead of deadline with zero bugs.",
        )

        # Seed Project-Based Reviews & Overall Freelancer Reviews
        self.create_review(
            freelancer_id=freelancer["id"],
            client_id=client1["id"],
            project_id=p4["id"],
            review_type="project",
            rating=5,
            comment="Aarav clarified every ambiguity in our pricing flow upfront and delivered PulsePay 3 days early. The live preview rounds saved us hours of back-and-forth.",
        )
        self.create_review(
            freelancer_id=freelancer["id"],
            client_id=client1["id"],
            project_id=p1_id,
            review_type="project",
            rating=5,
            comment="Super transparent milestone updates on NovaShop! The mobile filter fixes in Preview v2 were spot on.",
        )
        self.create_review(
            freelancer_id=freelancer["id"],
            client_id=client2["id"],
            project_id=None,
            review_type="freelancer",
            rating=4,
            comment="Very thorough requirement analysis and responsive multilingual communication. Great partner for structured scoping.",
        )

        
