"""Modular FastAPI routes for BriefReady's Freelancer-Client Platform (/api/*)."""
from __future__ import annotations

import sqlite3
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query

from .ai_service import SUPPORTED_LANGUAGES, translate_message
from .auth import EmailValidationError, build_otpauth_uri, create_token, decode_token, validate_email, verify_password
from .config import Settings
from .database import Database
from .llm import LLMClient
from .qr import generate_qr_svg
from .platform_schemas import (
    AnswerClarificationsRequest,
    ChangeRequestCreate,
    ChangeRespondRequest,
    CreateProjectRequest,
    UpdateProjectRequest,
    CreateReviewRequest,
    DeliverableCreateRequest,
    DeliverableReviewRequest,
    DemoLoginRequest,
    LoginRequest,
    MessageCreateRequest,
    MilestoneCreateRequest,
    MilestoneUpdateRequest,
    PreviewCreateRequest,
    PreviewFeedbackRequest,
    ProgressUpdateRequest,
    RegisterRequest,
    TaskCreateRequest,
    TaskUpdateRequest,
    TotpLoginVerifyRequest,
    TotpVerifyRequest,
    TranslatePreviewRequest,
    UpdateBriefRequest,
    UpdateUserRequest,
)


def build_platform_router(db: Database, settings: Settings, llm: LLMClient | None) -> APIRouter:
    router = APIRouter(prefix="/api")

    def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="Authentication required.")
        token = authorization.split(" ", 1)[1].strip()
        claims = decode_token(token, settings.jwt_secret)
        if not claims or not claims.get("sub"):
            raise HTTPException(status_code=401, detail="Invalid or expired session token.")
        user = db.get_user(str(claims["sub"]))
        if not user:
            raise HTTPException(status_code=401, detail="User account no longer exists.")
        return user

    def require_project(project_id: str, user: dict[str, Any]) -> dict[str, Any]:
        if not db.user_can_access_project(user, project_id):
            raise HTTPException(status_code=403, detail="You do not have access to this project.")
        detail = db.get_project_detail(project_id, viewer_lang=user["preferred_lang"], llm=llm)
        if not detail:
            raise HTTPException(status_code=404, detail="Project not found.")
        return detail

    def require_freelancer(user: dict[str, Any]) -> None:
        if user["role"] != "freelancer":
            raise HTTPException(status_code=403, detail="Only freelancers can perform this action.")

    def require_client(user: dict[str, Any]) -> None:
        if user["role"] != "client":
            raise HTTPException(status_code=403, detail="Only clients can perform this action.")

    # ------------------------------------------------------------------ auth
    @router.get("/languages")
    def list_languages() -> dict[str, Any]:
        return {"languages": [{"code": k, "name": v} for k, v in SUPPORTED_LANGUAGES.items()]}

    @router.get("/auth/demo-users")
    def demo_users() -> dict[str, Any]:
        return {"users": db.list_demo_users()}

    @router.post("/auth/register")
    def register(body: RegisterRequest) -> dict[str, Any]:
        try:
            valid_email = validate_email(body.email, check_dns=settings.strict_email_dns)
        except EmailValidationError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        try:
            user = db.create_user(
                name=body.name,
                email=valid_email,
                password=body.password,
                role=body.role,
                preferred_lang=body.preferred_lang,
                company=body.company,
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="An account with this email already exists.") from None
        token = create_token({"sub": user["id"], "role": user["role"]}, settings.jwt_secret)
        return {"token": token, "user": user}

    @router.post("/auth/login")
    def login(body: LoginRequest) -> dict[str, Any]:
        try:
            clean_email = validate_email(body.email, check_dns=False)
        except EmailValidationError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        row = db.get_user_by_email(clean_email)
        if not row or not verify_password(body.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        user = db._user_dict(row)
        if user and user.get("totp_enabled"):
            challenge = create_token({"sub": user["id"], "purpose": "2fa"}, settings.jwt_secret, ttl_seconds=300)
            return {"requires_2fa": True, "challenge_token": challenge, "email": user["email"]}
        token = create_token({"sub": user["id"], "role": user["role"]}, settings.jwt_secret)
        return {"requires_2fa": False, "token": token, "user": user}

    @router.post("/auth/2fa/verify-login")
    def verify_2fa_login(body: TotpLoginVerifyRequest) -> dict[str, Any]:
        claims = decode_token(body.challenge_token, settings.jwt_secret)
        if not claims or claims.get("purpose") != "2fa" or not claims.get("sub"):
            raise HTTPException(status_code=401, detail="2FA challenge expired. Please sign in again.")
        user = db.verify_user_totp(str(claims["sub"]), body.code)
        if not user:
            raise HTTPException(status_code=401, detail="Invalid Google Authenticator code or backup code.")
        token = create_token({"sub": user["id"], "role": user["role"]}, settings.jwt_secret)
        return {"token": token, "user": user}

    @router.post("/auth/2fa/setup")
    def setup_2fa(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        res = db.begin_totp_setup(user["id"])
        uri = build_otpauth_uri(res["secret"], res["email"], issuer="BriefReady")
        qr_svg = generate_qr_svg(uri)
        return {"secret": res["secret"], "otpauth_uri": uri, "qr_svg": qr_svg}

    @router.post("/auth/2fa/enable")
    def enable_2fa(body: TotpVerifyRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        try:
            return db.enable_totp(user["id"], body.code)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from None

    @router.post("/auth/2fa/disable")
    def disable_2fa(body: TotpVerifyRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        try:
            updated = db.disable_totp(user["id"], body.code)
            return {"user": updated}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from None

    @router.post("/auth/demo-login")
    def demo_login(body: DemoLoginRequest) -> dict[str, Any]:
        if not settings.seed_demo_data:
            raise HTTPException(status_code=403, detail="Demo login is disabled.")
        row = db.get_user_by_email(body.email)
        if not row:
            raise HTTPException(status_code=404, detail="Demo user not found.")
        user = db._user_dict(row)
        token = create_token({"sub": user["id"], "role": user["role"]}, settings.jwt_secret)
        return {"token": token, "user": user}

    @router.get("/auth/me")
    def me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        return {"user": user}

    @router.patch("/auth/me")
    def update_me(body: UpdateUserRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        updated = db.update_user_preferences(
            user["id"],
            preferred_lang=body.preferred_lang,
            name=body.name,
            company=body.company,
            headline=body.headline,
            bio=body.bio,
            skills=body.skills,
            hourly_rate=body.hourly_rate,
            portfolio_url=body.portfolio_url,
            availability=body.availability,
        )
        return {"user": updated}

    @router.get("/freelancers")
    def list_freelancers(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        return {"freelancers": db.list_freelancers(viewer_id=user["id"])}

    @router.get("/saved-freelancers")
    def saved_freelancers(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_client(user)
        return {"freelancers": db.list_saved_freelancers(user["id"])}

    @router.post("/freelancers/{freelancer_id}/save")
    def save_freelancer(freelancer_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_client(user)
        try:
            db.save_freelancer(user["id"], freelancer_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None
        profile = db.get_freelancer_profile(freelancer_id, viewer_id=user["id"])
        return profile or {"ok": True}

    @router.delete("/freelancers/{freelancer_id}/save")
    def unsave_freelancer(freelancer_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_client(user)
        db.unsave_freelancer(user["id"], freelancer_id)
        profile = db.get_freelancer_profile(freelancer_id, viewer_id=user["id"])
        return profile or {"ok": True}

    @router.get("/freelancers/{freelancer_id}/profile")
    def freelancer_profile(freelancer_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        profile = db.get_freelancer_profile(freelancer_id, viewer_id=user["id"])
        if not profile:
            raise HTTPException(status_code=404, detail="Freelancer not found.")
        return profile

    @router.post("/reviews")
    def post_review(body: CreateReviewRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_client(user)
        try:
            profile = db.create_review(
                freelancer_id=body.freelancer_id,
                client_id=user["id"],
                review_type=body.review_type,
                rating=body.rating,
                comment=body.comment,
                project_id=body.project_id,
            )
            return profile
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from None

    # --------------------------------------------------------- notifications
    @router.get("/notifications")
    def notifications(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        items = db.list_notifications(user["id"])
        return {"notifications": items, "unread_count": sum(1 for n in items if not n["read"])}

    @router.post("/notifications/read-all")
    def mark_all_read(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        db.mark_notifications_read(user["id"])
        return {"ok": True}

    # -------------------------------------------------------------- projects
    @router.get("/projects")
    def list_projects(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        return {"projects": db.list_projects_for_user(user)}

    @router.post("/projects")
    def create_project(body: CreateProjectRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_client(user)
        proj = db.create_project_request(
            title=body.title,
            description=body.description,
            client_id=user["id"],
            freelancer_id=body.freelancer_id,
            expected_deadline=body.expected_deadline,
            budget=body.budget,
            reference_links=body.reference_links,
            attachments=[a.model_dump() for a in body.attachments],
            client_lang=body.client_lang or user["preferred_lang"],
            llm=llm,
        )
        return {"project": proj}

    @router.patch("/projects/{project_id}")
    def update_project(
        project_id: str,
        body: UpdateProjectRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_client(user)
        if not db.user_can_access_project(user, project_id):
            raise HTTPException(status_code=403, detail="You do not have access to this project.")
        try:
            proj = db.update_client_project(
                project_id,
                user["id"],
                title=body.title,
                description=body.description,
                expected_deadline=body.expected_deadline,
                budget=body.budget,
                reference_links=body.reference_links,
                attachments=[a.model_dump() for a in body.attachments] if body.attachments is not None else None,
                client_lang=body.client_lang,
                llm=llm,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from None
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from None
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None
        return {"project": proj}

    @router.get("/projects/{project_id}")
    def get_project(
        project_id: str,
        lang: str | None = Query(default=None),
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        if not db.user_can_access_project(user, project_id):
            raise HTTPException(status_code=403, detail="You do not have access to this project.")
        viewer_lang = lang or user["preferred_lang"]
        detail = db.get_project_detail(project_id, viewer_lang=viewer_lang, llm=llm)
        if not detail:
            raise HTTPException(status_code=404, detail="Project not found.")
        return {"project": detail}

    @router.post("/projects/{project_id}/accept")
    def accept_project(project_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.accept_project(project_id, user["id"])}

    @router.post("/projects/{project_id}/decline")
    def decline_project(project_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.decline_project(project_id)}

    @router.post("/projects/{project_id}/analyze")
    def reanalyze_project(project_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_project(project_id, user)
        db.run_project_analysis(project_id, llm=llm)
        return {"project": db.get_project_detail(project_id, viewer_lang=user["preferred_lang"], llm=llm)}

    @router.post("/projects/{project_id}/clarifications/answer")
    def answer_clarifications(
        project_id: str,
        body: AnswerClarificationsRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_project(project_id, user)
        return {"project": db.answer_clarifications(project_id, user["id"], body.answers, llm=llm)}

    @router.post("/projects/{project_id}/brief/generate")
    def generate_brief(project_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_project(project_id, user)
        return {"project": db.generate_brief_version(project_id, llm=llm)}

    @router.patch("/projects/{project_id}/briefs/{brief_id}")
    def update_brief(
        project_id: str,
        brief_id: str,
        body: UpdateBriefRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.update_brief_sections(project_id, brief_id, body.sections)}

    @router.post("/projects/{project_id}/briefs/{brief_id}/approve")
    def approve_brief(project_id: str, brief_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_project(project_id, user)
        return {"project": db.approve_brief(project_id, brief_id, user["role"])}

    # ------------------------------------------------- Phase 4 & 5: Plan/Track
    @router.post("/projects/{project_id}/start")
    def start_project(project_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_freelancer(user)
        detail = require_project(project_id, user)
        latest_brief = detail["briefs"][0] if detail["briefs"] else None
        if latest_brief and not latest_brief["both_approved"]:
            raise HTTPException(status_code=400, detail="Both freelancer and client must approve the brief before starting.")
        return {"project": db.start_project(project_id, user["id"], llm=llm)}

    @router.post("/projects/{project_id}/milestones")
    def create_milestone(
        project_id: str,
        body: MilestoneCreateRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.create_milestone(project_id, body.title, body.description, body.due_date)}

    @router.patch("/projects/{project_id}/milestones/{milestone_id}")
    def update_milestone(
        project_id: str,
        milestone_id: str,
        body: MilestoneUpdateRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {
            "project": db.update_milestone(
                project_id, milestone_id, title=body.title, description=body.description, due_date=body.due_date
            )
        }

    @router.delete("/projects/{project_id}/milestones/{milestone_id}")
    def delete_milestone(project_id: str, milestone_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.delete_milestone(project_id, milestone_id)}

    @router.post("/projects/{project_id}/tasks")
    def create_task(project_id: str, body: TaskCreateRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.create_task(project_id, body.milestone_id, body.title, body.weight)}

    @router.patch("/projects/{project_id}/tasks/{task_id}")
    def update_task(
        project_id: str,
        task_id: str,
        body: TaskUpdateRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {
            "project": db.update_task(
                project_id, task_id, status=body.status, title=body.title, weight=body.weight, notes=body.notes
            )
        }

    @router.delete("/projects/{project_id}/tasks/{task_id}")
    def delete_task(project_id: str, task_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.delete_task(project_id, task_id)}

    @router.post("/projects/{project_id}/updates")
    def publish_update(
        project_id: str,
        body: ProgressUpdateRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {"project": db.publish_progress_update(project_id, user["id"], body.summary)}

    # ---------------------------------------------- Phase 6: Live Previews
    @router.post("/projects/{project_id}/previews")
    def publish_preview(
        project_id: str,
        body: PreviewCreateRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {
            "project": db.publish_preview(
                project_id=project_id,
                created_by=user["id"],
                title=body.title,
                preview_url=body.preview_url,
                screenshot_url=body.screenshot_url,
                notes=body.notes,
            )
        }

    @router.post("/projects/{project_id}/previews/{preview_id}/feedback")
    def preview_feedback(
        project_id: str,
        preview_id: str,
        body: PreviewFeedbackRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_project(project_id, user)
        return {
            "project": db.add_preview_feedback(
                project_id=project_id,
                preview_id=preview_id,
                author_id=user["id"],
                section_label=body.section_label,
                viewport=body.viewport,
                comment=body.comment,
                decision=body.decision,
            )
        }

    # --------------------------------------- Phase 7: Multilingual Messages
    @router.get("/projects/{project_id}/messages")
    def get_messages(
        project_id: str,
        lang: str | None = Query(default=None),
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_project(project_id, user)
        return {"messages": db.list_messages(project_id, viewer_lang=lang or user["preferred_lang"], llm=llm)}

    @router.post("/projects/{project_id}/messages")
    def post_message(
        project_id: str,
        body: MessageCreateRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_project(project_id, user)
        sender_lang = body.sender_lang or user["preferred_lang"]
        return {
            "project": db.send_message(
                project_id=project_id,
                sender_id=user["id"],
                text=body.text,
                sender_lang=sender_lang,
                llm=llm,
            )
        }

    @router.post("/translate")
    def translate_preview(body: TranslatePreviewRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        return translate_message(body.text, body.source_lang, body.target_lang, llm=llm)

    # ----------------------------------- Phase 8: Scope Change Requests
    @router.post("/projects/{project_id}/changes")
    def create_change_request(
        project_id: str,
        body: ChangeRequestCreate,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_project(project_id, user)
        return {"project": db.submit_change_request(project_id, user["id"], body.request_text, llm=llm)}

    @router.post("/projects/{project_id}/changes/{change_id}/respond")
    def respond_change(
        project_id: str,
        change_id: str,
        body: ChangeRespondRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_project(project_id, user)
        if body.decision in ("freelancer_accepted", "freelancer_rejected"):
            require_freelancer(user)
        return {"project": db.respond_change_request(project_id, change_id, body.decision)}

    # --------------------------------------- Phase 9: Deliverables & Complete
    @router.post("/projects/{project_id}/deliverables")
    def submit_deliverable(
        project_id: str,
        body: DeliverableCreateRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_freelancer(user)
        require_project(project_id, user)
        return {
            "project": db.submit_deliverable(
                project_id, user["id"], body.title, body.file_url, body.description, body.version_label
            )
        }

    @router.post("/projects/{project_id}/deliverables/{deliverable_id}/review")
    def review_deliverable(
        project_id: str,
        deliverable_id: str,
        body: DeliverableReviewRequest,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_client(user)
        require_project(project_id, user)
        return {"project": db.review_deliverable(project_id, deliverable_id, body.decision, body.feedback_note)}

    return router


