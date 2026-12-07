"""Pydantic schemas for BriefReady's full Freelancer-Client platform API."""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

Role = Literal["freelancer", "client"]
TaskStatus = Literal["pending", "in_progress", "completed"]
Viewport = Literal["desktop", "tablet", "mobile"]
FeedbackDecision = Literal["comment", "request_changes", "approve"]
ChangeDecision = Literal["freelancer_accepted", "freelancer_rejected", "approved"]
DeliverableDecision = Literal["approved", "revision_requested"]


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=4, max_length=128)
    role: Role
    preferred_lang: str = Field("en", min_length=2, max_length=10)
    company: str = Field("", max_length=120)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=160)
    password: str = Field(..., min_length=1, max_length=128)


class DemoLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=160)


class UpdateUserRequest(BaseModel):
    preferred_lang: Optional[str] = Field(None, min_length=2, max_length=10)
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    company: Optional[str] = Field(None, max_length=120)
    headline: Optional[str] = Field(None, max_length=160)
    bio: Optional[str] = Field(None, max_length=1500)
    skills: Optional[list[str]] = None
    hourly_rate: Optional[str] = Field(None, max_length=60)
    portfolio_url: Optional[str] = Field(None, max_length=300)
    availability: Optional[Literal["available", "limited", "booked"]] = None
    availability: Optional[Literal["available", "limited", "booked"]] = None


class TotpVerifyRequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=16)


class TotpLoginVerifyRequest(BaseModel):
    challenge_token: str = Field(..., min_length=10)
    code: str = Field(..., min_length=6, max_length=16)


class CreateReviewRequest(BaseModel):
    freelancer_id: str = Field(..., min_length=3)
    review_type: Literal["freelancer", "project"]
    project_id: Optional[str] = None
    rating: int = Field(..., ge=1, le=5)
    comment: str = Field(..., min_length=5, max_length=1500)


class AttachmentItem(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    size: str = Field("", max_length=40)
    type: str = Field("", max_length=80)
    data_url: Optional[str] = Field(None, max_length=1_500_000)


class UpdateProjectRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=3, max_length=140)
    description: Optional[str] = Field(None, min_length=8, max_length=6000)
    expected_deadline: Optional[str] = Field(None, max_length=100)
    budget: Optional[str] = Field(None, max_length=100)
    reference_links: Optional[list[str]] = None
    attachments: Optional[list[AttachmentItem]] = None
    client_lang: Optional[str] = Field(None, min_length=2, max_length=10)


class CreateProjectRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=140)
    description: str = Field(..., min_length=8, max_length=6000)
    freelancer_id: Optional[str] = None
    expected_deadline: str = Field("", max_length=100)
    budget: str = Field("", max_length=100)
    reference_links: list[str] = Field(default_factory=list)
    attachments: list[AttachmentItem] = Field(default_factory=list)
    client_lang: str = Field("en", min_length=2, max_length=10)


class AnswerClarificationsRequest(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)


class UpdateBriefRequest(BaseModel):
    sections: dict[str, str] = Field(default_factory=dict)


class MilestoneCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    description: str = Field("", max_length=400)
    due_date: str = Field("", max_length=60)


class MilestoneUpdateRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=2, max_length=120)
    description: Optional[str] = Field(None, max_length=400)
    due_date: Optional[str] = Field(None, max_length=60)


class TaskCreateRequest(BaseModel):
    milestone_id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=2, max_length=200)
    weight: int = Field(1, ge=1, le=5)


class TaskUpdateRequest(BaseModel):
    status: Optional[TaskStatus] = None
    title: Optional[str] = Field(None, min_length=2, max_length=200)
    weight: Optional[int] = Field(None, ge=1, le=5)
    notes: Optional[str] = Field(None, max_length=500)


class ProgressUpdateRequest(BaseModel):
    summary: str = Field(..., min_length=3, max_length=2000)


class PreviewCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    preview_url: str = Field(..., min_length=3, max_length=500)
    screenshot_url: str = Field("", max_length=1_500_000)
    notes: str = Field("", max_length=1000)


class PreviewFeedbackRequest(BaseModel):
    section_label: str = Field("General", max_length=100)
    viewport: Viewport = "desktop"
    comment: str = Field(..., min_length=2, max_length=1500)
    decision: FeedbackDecision = "comment"


class MessageCreateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    sender_lang: Optional[str] = Field(None, min_length=2, max_length=10)


class ChangeRequestCreate(BaseModel):
    request_text: str = Field(..., min_length=5, max_length=2000)


class ChangeRespondRequest(BaseModel):
    decision: ChangeDecision


class DeliverableCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    description: str = Field("", max_length=1000)
    file_url: str = Field(..., min_length=3, max_length=500)
    version_label: str = Field("v1.0", max_length=40)


class DeliverableReviewRequest(BaseModel):
    decision: DeliverableDecision
    feedback_note: str = Field("", max_length=1000)


class TranslatePreviewRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    source_lang: str = Field("en", min_length=2, max_length=10)
    target_lang: str = Field("hi", min_length=2, max_length=10)

    
