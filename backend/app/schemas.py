"""Pydantic models for the HTTP contract (request + response)."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Category = Literal["deliverable", "feature", "constraint", "date", "responsibility"]
Priority = Literal["high", "medium", "low"]


class AnalyzeRequest(BaseModel):
    # Fine-grained length limits are enforced in the pipeline (configurable, friendlier messages).
    text: str = Field(..., min_length=1, max_length=50_000, description="Raw client message, plain text")


class ConfirmedItem(BaseModel):
    item: str
    quote: str
    category: Category
    span: Optional[list[int]] = Field(None, description="[start, end] offsets of quote in the input")


class UnclearItem(BaseModel):
    term: str
    quote: str
    issue: str
    span: Optional[list[int]] = None


class MissingItem(BaseModel):
    item: str
    why_it_matters: str
    dimension: Optional[str] = None


class Question(BaseModel):
    question: str
    priority: Priority


class DimensionStatus(BaseModel):
    id: str
    label: str
    status: Literal["covered", "missing", "unclear"]
    evidence: Optional[str] = None
    why_it_matters: str


class Meta(BaseModel):
    source: Literal["ai", "fallback"]
    model: Optional[str] = None
    retries: int = 0
    fallback_reason: Optional[str] = None
    warnings: list[str] = []
    latency_ms: int = 0
    chars: int = 0


class AnalyzeResponse(BaseModel):
    confirmed: list[ConfirmedItem]
    unclear: list[UnclearItem]
    missing: list[MissingItem]
    questions: list[Question]
    dimensions: list[DimensionStatus]
    meta: Meta

    
