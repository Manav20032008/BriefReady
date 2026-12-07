"""Modular AI service layer for BriefReady's full project lifecycle.

Supports Gemini structured JSON outputs when an LLM client is configured, and
deterministic, evidence-grounded fallbacks when running offline or when the LLM
is unavailable. Never fabricates unconfirmed requirements as facts.
"""
from __future__ import annotations

import json
import re
from typing import Any

from .config import Settings
from .llm import LLMError
from .pipeline import analyze_text

SUPPORTED_LANGUAGES: dict[str, str] = {
    "en": "English",
    "hi": "Hindi",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "gu": "Gujarati",
    "pt": "Portuguese",
    "ar": "Arabic",
    "ja": "Japanese",
}

BRIEF_SECTION_LABELS: tuple[tuple[str, str], ...] = (
    ("project_overview", "Project Overview"),
    ("objectives", "Objectives"),
    ("functional_requirements", "Functional Requirements"),
    ("technical_requirements", "Technical Requirements"),
    ("ui_ux_requirements", "UI/UX Requirements"),
    ("deliverables", "Deliverables"),
    ("constraints", "Constraints"),
    ("pending_decisions", "Pending Decisions"),
)


# ---------------------------------------------------------------------------
# Phase 3: Clarity Score & Project Requirement Analysis
# ---------------------------------------------------------------------------
def compute_clarity_score(analysis: dict[str, Any]) -> dict[str, Any]:
    """Compute a deterministic 0-100 requirement clarity score from audit data."""
    dims = analysis.get("dimensions") or []
    confirmed = analysis.get("confirmed") or []
    unclear = analysis.get("unclear") or []
    missing = analysis.get("missing") or []

    total_dims = max(1, len(dims))
    covered_dims = sum(1 for d in dims if d.get("status") == "covered")
    unclear_dims = sum(1 for d in dims if d.get("status") == "unclear")

    dim_score = ((covered_dims + 0.35 * unclear_dims) / total_dims) * 65.0
    conf_bonus = min(25.0, len(confirmed) * 6.0)
    vague_penalty = min(22.0, len(unclear) * 4.5)
    raw = round(max(10.0, min(100.0, dim_score + conf_bonus + 10.0 - vague_penalty)))

    if raw >= 78:
        grade = "Ready for Brief"
    elif raw >= 48:
        grade = "Needs Clarification"
    else:
        grade = "High Ambiguity"

    return {
        "score": raw,
        "grade": grade,
        "counts": {
            "confirmed": len(confirmed),
            "unclear": len(unclear),
            "missing": len(missing),
            "covered_dimensions": covered_dims,
            "total_dimensions": len(dims),
        },
    }


def _domain_missing_considerations(text: str, existing_missing: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Suggest domain-specific optional considerations without asserting them as mandatory."""
    low = text.lower()
    out = list(existing_missing)
    existing_items = {m["item"].lower() for m in out}

    def add_optional(item: str, why: str) -> None:
        if item.lower() not in existing_items:
            existing_items.add(item.lower())
            out.append({"item": item, "why_it_matters": why, "dimension": "other"})

    if any(k in low for k in ("e-commerce", "ecommerce", "online store", "shop", "cart", "products")):
        if not any(k in low for k in ("stripe", "razorpay", "paypal", "upi")):
            add_optional("Payment gateway choice", "Payment provider (e.g. Stripe, Razorpay, PayPal) affects integration effort and fees.")
        if not any(k in low for k in ("admin", "cms", "dashboard")):
            add_optional("Admin dashboard (optional)", "Clarify whether the client needs an admin panel to manage products and orders.")
        if not any(k in low for k in ("refund", "return", "cancel")):
            add_optional("Refund & cancellation policy", "Order cancellation and refund rules impact checkout and order-tracking flows.")
        if not any(k in low for k in ("shipping", "courier", "delivery")):
            add_optional("Shipping & delivery integration", "Clarify flat-rate shipping vs live courier API calculation.")

    if any(k in low for k in ("app", "platform", "saas", "portal", "e-commerce", "ecommerce")):
        if not re.search(r"\b\d+\s*(?:users?|customers?|visitors?|concurrent)\b", low):
            add_optional("Expected user scale", "Expected traffic or user volume informs hosting, database, and caching choices.")

    return out


def compute_scope_risks(text: str, analysis: dict[str, Any], budget: str | None = None, deadline: str | None = None) -> list[dict[str, str]]:
    """Detect realism / scope-to-timeline mismatches beyond presence checks."""
    risks: list[dict[str, str]] = []
    confirmed = analysis.get("confirmed") or []
    features = [c for c in confirmed if c.get("category") == "feature"]
    unclear = analysis.get("unclear") or []
    low = (text or "").lower()

    if len(features) >= 4 and any(k in low for k in ("asap", "urgent", "tomorrow", "2 days", "3 days", "this week")):
        risks.append({
            "severity": "high",
            "title": "Timeline vs. Feature Density Mismatch",
            "detail": f"{len(features)} distinct features were requested alongside urgent timing wording. Confirm phased MVP delivery vs. full scope.",
        })
    if any(k in low for k in ("payment", "stripe", "razorpay", "checkout")) and not any(k in low for k in ("revision", "refund", "cancel")):
        risks.append({
            "severity": "medium",
            "title": "Financial Flow Edge Cases Unspecified",
            "detail": "Payments are requested without specifying refund, cancellation, or failed-payment handling.",
        })
    if len(unclear) >= 3:
        risks.append({
            "severity": "medium",
            "title": "High Subjective Language Count",
            "detail": f"{len(unclear)} subjective/elastic terms detected. Lock objective acceptance criteria before quoting.",
        })
    if not (budget or "").strip() and any(d.get("id") == "budget" and d.get("status") == "missing" for d in (analysis.get("dimensions") or [])):
        risks.append({
            "severity": "high",
            "title": "Unbounded Budget Risk",
            "detail": "No budget range is defined yet; clarify target budget before detailed design or architecture work.",
        })
    return risks


def analyze_project_requirements(
    *,
    title: str,
    description: str,
    budget: str | None,
    expected_deadline: str | None,
    settings: Settings,
    llm: Any = None,
) -> dict[str, Any]:
    """Run Phase 3 extraction, 3-way classification, clarity scoring, and questions."""
    parts = [description.strip()]
    if budget and budget.strip():
        parts.append(f"Budget: {budget.strip()}")
    if expected_deadline and expected_deadline.strip():
        parts.append(f"Deadline: {expected_deadline.strip()}")
    combined_text = "\n".join(p for p in parts if p)
    if len(combined_text) > settings.max_input_chars:
        combined_text = combined_text[: settings.max_input_chars]

    result = analyze_text(combined_text, settings, llm)
    result["missing"] = _domain_missing_considerations(combined_text, result["missing"])
    result["clarity"] = compute_clarity_score(result)
    result["risks"] = compute_scope_risks(combined_text, result, budget, expected_deadline)
    result["analyzed_text"] = combined_text
    return result


# ---------------------------------------------------------------------------
# Phase 3 Step D: Structured 8-Section Project Brief Generator
# ---------------------------------------------------------------------------
BRIEF_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "project_overview": {"type": "STRING"},
        "objectives": {"type": "STRING"},
        "functional_requirements": {"type": "STRING"},
        "technical_requirements": {"type": "STRING"},
        "ui_ux_requirements": {"type": "STRING"},
        "deliverables": {"type": "STRING"},
        "constraints": {"type": "STRING"},
        "pending_decisions": {"type": "STRING"},
    },
    "required": [k for k, _ in BRIEF_SECTION_LABELS],
}

BRIEF_SYSTEM_PROMPT = (
    "You are BriefReady's Senior Solutions Architect. Convert the client's raw request, "
    "verified audit items, and clarification Q&A into a clear, professional 8-section Project Brief. "
    "STRICT RULE: Only state facts explicitly confirmed in the request or answered in Q&A. "
    "Do NOT invent budgets, timelines, tech stacks, or unconfirmed features. "
    "Put any unresolved questions or ambiguous terms into 'pending_decisions', and mark unset areas "
    "as 'To be confirmed'. Return ONLY JSON matching the schema."
)


def _deterministic_brief(
    title: str,
    description: str,
    analysis: dict[str, Any],
    qa_list: list[dict[str, Any]],
    budget: str | None,
    deadline: str | None,
    client_lang: str,
) -> dict[str, str]:
    confirmed = analysis.get("confirmed") or []
    unclear = analysis.get("unclear") or []
    missing = analysis.get("missing") or []
    dims = {d["id"]: d for d in (analysis.get("dimensions") or [])}

    answered_qa = [q for q in qa_list if (q.get("answer") or "").strip()]
    unanswered_qa = [q for q in qa_list if not (q.get("answer") or "").strip()]

    deliverables_list = [c["item"] for c in confirmed if c.get("category") == "deliverable"]
    features_list = [c["item"] for c in confirmed if c.get("category") == "feature"]
    tech_list = [c["item"] for c in confirmed if c.get("category") == "constraint" and "technology:" in c.get("item", "").lower()]
    ui_list = [c["item"] for c in confirmed if c.get("category") == "constraint" and "mobile" in c.get("item", "").lower()]
    resp_list = [c["item"] for c in confirmed if c.get("category") == "responsibility"]

    qa_notes = [f"- {q['question']} -> {q['answer'].strip()}" for q in answered_qa]

    overview = (
        f"{title.strip()}: {description.strip()}"
        if description.strip()
        else f"Project brief for {title.strip()}."
    )

    obj_lines = []
    if deliverables_list:
        obj_lines.append(f"Deliver {', '.join(deliverables_list)} aligned with confirmed scope.")
    if answered_qa:
        obj_lines.append(f"Incorporate {len(answered_qa)} client-confirmed clarification decision(s) before execution.")
    if not obj_lines:
        obj_lines.append("Establish verified scope and deliver the requested solution without unconfirmed assumptions.")

    func_lines = [f"- {f}" for f in features_list]
    if dims.get("pages_screens", {}).get("evidence"):
        func_lines.append(f"- Pages / Screens: {dims['pages_screens']['evidence']}")
    for q in answered_qa:
        if not any(w in q["question"].lower() for w in ("budget", "deadline", "date", "revision")):
            func_lines.append(f"- Clarified ({q['question']}): {q['answer'].strip()}")
    functional = "\n".join(func_lines) if func_lines else "To be confirmed from functional clarification."

    tech_lines = [f"- {t.replace('Technology: ', '')}" for t in tech_list]
    for q in answered_qa:
        if any(w in q["question"].lower() for w in ("payment", "gateway", "tech", "stack", "hosting", "database", "api", "integration", "shipping")):
            tech_lines.append(f"- {q['answer'].strip()}")
    technical = "\n".join(dict.fromkeys(tech_lines)) if tech_lines else "To be confirmed (no specific stack or integration mandated yet)."

    ui_lines = [f"- {u}" for u in ui_list]
    for q in answered_qa:
        if any(w in q["question"].lower() for w in ("look", "style", "design", "reference", "brand", "ui", "ux", "filter")):
            ui_lines.append(f"- {q['answer'].strip()}")
    ui_ux = "\n".join(ui_lines) if ui_lines else "To be confirmed (awaiting style references and visual bar)."

    deliv_lines = [f"- {d}" for d in deliverables_list] + [f"- Client/Team Responsibility: {r}" for r in resp_list]
    if dims.get("definition_of_done", {}).get("evidence"):
        deliv_lines.append(f"- Acceptance / Definition of Done: {dims['definition_of_done']['evidence']}")
    deliverables = "\n".join(deliv_lines) if deliv_lines else "To be confirmed."

    constraint_lines = [
        f"- Expected Deadline: {deadline.strip() if deadline and deadline.strip() else (dims.get('deadline', {}).get('evidence') or 'To be confirmed')}",
        f"- Budget: {budget.strip() if budget and budget.strip() else (dims.get('budget', {}).get('evidence') or 'To be confirmed')}",
        f"- Preferred Language: {SUPPORTED_LANGUAGES.get(client_lang, client_lang)}",
        f"- Revision Policy: {dims.get('revisions', {}).get('evidence') or 'To be confirmed'}",
    ]
    if dims.get("content_source", {}).get("evidence"):
        constraint_lines.append(f"- Content Ownership: {dims['content_source']['evidence']}")
    constraints = "\n".join(constraint_lines)

    pending_lines = []
    for q in unanswered_qa:
        pending_lines.append(f"- [Open Question] {q['question']}")
    if not unanswered_qa and qa_notes:
        # Check remaining unclear terms not addressed
        for u in unclear[:3]:
            pending_lines.append(f"- [Clarify term \"{u['term']}\"] {u['issue']}")
    elif unclear:
        for u in unclear[:4]:
            pending_lines.append(f"- [Vague term \"{u['term']}\"] {u['issue']}")
    if not unanswered_qa:
        for m in missing:
            if m.get("dimension") == "other":
                pending_lines.append(f"- [Optional Consideration] {m['item']}: {m['why_it_matters']}")
    pending = "\n".join(pending_lines) if pending_lines else "None — all identified requirements and questions are settled."

    return {
        "project_overview": overview,
        "objectives": "\n".join(f"- {x}" if not x.startswith("-") else x for x in obj_lines),
        "functional_requirements": functional,
        "technical_requirements": technical,
        "ui_ux_requirements": ui_ux,
        "deliverables": deliverables,
        "constraints": constraints,
        "pending_decisions": pending,
    }


def generate_structured_brief(
    *,
    title: str,
    description: str,
    analysis: dict[str, Any],
    qa_list: list[dict[str, Any]],
    budget: str | None = None,
    deadline: str | None = None,
    client_lang: str = "en",
    llm: Any = None,
) -> dict[str, Any]:
    """Generate the 8-section Project Brief via Gemini if available, else deterministic builder."""
    if llm is not None and hasattr(llm, "generate_structured"):
        prompt = json.dumps(
            {
                "title": title,
                "client_description": description,
                "budget": budget or "Not specified",
                "expected_deadline": deadline or "Not specified",
                "preferred_language": SUPPORTED_LANGUAGES.get(client_lang, client_lang),
                "confirmed_items": analysis.get("confirmed", []),
                "unclear_items": analysis.get("unclear", []),
                "missing_items": analysis.get("missing", []),
                "clarification_qa": [
                    {"question": q.get("question"), "answer": q.get("answer") or "(Unanswered)"}
                    for q in qa_list
                ],
            },
            ensure_ascii=False,
            indent=2,
        )
        try:
            res = llm.generate_structured(BRIEF_SYSTEM_PROMPT, prompt, BRIEF_SCHEMA, max_tokens=2048)
            if isinstance(res, dict) and all(isinstance(res.get(k), str) for k, _ in BRIEF_SECTION_LABELS):
                return {"sections": {k: res[k].strip() for k, _ in BRIEF_SECTION_LABELS}, "source": "ai"}
        except (LLMError, Exception):
            pass

    sections = _deterministic_brief(title, description, analysis, qa_list, budget, deadline, client_lang)
    return {"sections": sections, "source": "fallback"}


# ---------------------------------------------------------------------------
# Phase 4: AI Milestone & Task Planner
# ---------------------------------------------------------------------------
MILESTONE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "milestones": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "description": {"type": "STRING"},
                    "tasks": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "title": {"type": "STRING"},
                                "weight": {"type": "INTEGER"},
                            },
                            "required": ["title", "weight"],
                        },
                    },
                },
                "required": ["title", "description", "tasks"],
            },
        }
    },
    "required": ["milestones"],
}

MILESTONE_SYSTEM_PROMPT = (
    "You are a Technical Project Manager. Given an approved project brief, generate 4 to 5 "
    "logical delivery milestones (such as Design, Development, Integration, Testing, Delivery), "
    "each containing 2 to 4 concrete, actionable tasks with integer weight (1=small, 2=medium, 3=large). "
    "Return ONLY JSON matching the schema."
)


def _deterministic_milestones(title: str, brief_sections: dict[str, str], analysis: dict[str, Any] | None) -> list[dict[str, Any]]:
    func_text = (brief_sections.get("functional_requirements") or "").lower()
    tech_text = (brief_sections.get("technical_requirements") or "").lower()
    confirmed = (analysis or {}).get("confirmed") or []
    feat_names = [c["item"] for c in confirmed if c.get("category") == "feature"]

    design_tasks = [
        {"title": "Wireframes & information architecture", "weight": 2},
        {"title": "Homepage & core UI design system", "weight": 2},
    ]
    if any(k in func_text for k in ("product", "catalog", "shop", "cart", "page")):
        design_tasks.append({"title": "Product & detail screen mockups", "weight": 2})

    dev_tasks = []
    for f in feat_names[:5]:
        dev_tasks.append({"title": f"Implement {f}", "weight": 2})
    if not dev_tasks:
        dev_tasks = [
            {"title": "Core layout & responsive frontend pages", "weight": 3},
            {"title": "Backend API & data models", "weight": 3},
        ]

    integration_tasks = [{"title": "Database schema & API integration", "weight": 2}]
    if any(k in func_text + tech_text for k in ("payment", "stripe", "razorpay", "checkout")):
        integration_tasks.append({"title": "Payment gateway & checkout webhooks", "weight": 3})
    if any(k in func_text + tech_text for k in ("track", "shipping", "notification", "email")):
        integration_tasks.append({"title": "Notifications & tracking integration", "weight": 2})

    testing_tasks = [
        {"title": "End-to-end functional & mobile responsiveness QA", "weight": 2},
        {"title": "Client staging preview & feedback fixes", "weight": 2},
    ]

    delivery_tasks = [
        {"title": f"Production deployment for {title[:32]}", "weight": 2},
        {"title": "Final handover, documentation & client sign-off", "weight": 1},
    ]

    return [
        {"title": "Design", "description": "UX structure, visual system, and key screen mockups", "tasks": design_tasks},
        {"title": "Development", "description": "Core user-facing features and business logic", "tasks": dev_tasks},
        {"title": "Integration", "description": "Database, third-party APIs, and payment flows", "tasks": integration_tasks},
        {"title": "Testing", "description": "Functional QA, staging preview, and polish", "tasks": testing_tasks},
        {"title": "Delivery", "description": "Production launch and final deliverable handover", "tasks": delivery_tasks},
    ]


def suggest_milestones(
    *,
    title: str,
    brief_sections: dict[str, str],
    analysis: dict[str, Any] | None = None,
    llm: Any = None,
) -> list[dict[str, Any]]:
    """Suggest editable milestones and weighted tasks from an approved project brief."""
    if llm is not None and hasattr(llm, "generate_structured"):
        prompt = json.dumps({"project_title": title, "approved_brief": brief_sections}, ensure_ascii=False, indent=2)
        try:
            res = llm.generate_structured(MILESTONE_SYSTEM_PROMPT, prompt, MILESTONE_SCHEMA, max_tokens=2048)
            ms = res.get("milestones") if isinstance(res, dict) else None
            if isinstance(ms, list) and len(ms) >= 2:
                cleaned = []
                for m in ms[:6]:
                    tasks = [
                        {"title": str(t["title"]).strip()[:160], "weight": max(1, min(5, int(t.get("weight", 1))))}
                        for t in (m.get("tasks") or [])
                        if isinstance(t, dict) and str(t.get("title", "")).strip()
                    ]
                    if str(m.get("title", "")).strip() and tasks:
                        cleaned.append({
                            "title": str(m["title"]).strip()[:100],
                            "description": str(m.get("description", "")).strip()[:240],
                            "tasks": tasks,
                        })
                if cleaned:
                    return cleaned
        except (LLMError, Exception):
            pass

    return _deterministic_milestones(title, brief_sections, analysis)


# ---------------------------------------------------------------------------
# Phase 5: Deterministic Weighted Progress Calculation
# ---------------------------------------------------------------------------
def calculate_progress(tasks: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute progress strictly from task statuses and weights (never arbitrary %)."""
    total = len(tasks)
    completed = sum(1 for t in tasks if t.get("status") == "completed")
    in_progress = sum(1 for t in tasks if t.get("status") == "in_progress")
    pending = total - completed - in_progress

    total_weight = sum(max(1, int(t.get("weight") or 1)) for t in tasks)
    completed_weight = sum(max(1, int(t.get("weight") or 1)) for t in tasks if t.get("status") == "completed")
    percent = round((completed_weight / total_weight) * 100) if total_weight > 0 else 0

    by_milestone: dict[str, dict[str, int]] = {}
    for t in tasks:
        mid = t.get("milestone_id") or "unassigned"
        bucket = by_milestone.setdefault(mid, {"total": 0, "completed": 0, "total_weight": 0, "completed_weight": 0})
        w = max(1, int(t.get("weight") or 1))
        bucket["total"] += 1
        bucket["total_weight"] += w
        if t.get("status") == "completed":
            bucket["completed"] += 1
            bucket["completed_weight"] += w

    milestone_progress = {
        mid: {
            "total": b["total"],
            "completed": b["completed"],
            "percent": round((b["completed_weight"] / b["total_weight"]) * 100) if b["total_weight"] > 0 else 0,
        }
        for mid, b in by_milestone.items()
    }

    return {
        "total_tasks": total,
        "completed_tasks": completed,
        "in_progress_tasks": in_progress,
        "pending_tasks": pending,
        "total_weight": total_weight,
        "completed_weight": completed_weight,
        "percent": percent,
        "milestone_progress": milestone_progress,
    }


# ---------------------------------------------------------------------------
# Phase 7: Multilingual Translation Engine
# ---------------------------------------------------------------------------
TRANSLATE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "translated_text": {"type": "STRING"},
    },
    "required": ["translated_text"],
}

_OFFLINE_PHRASES: dict[tuple[str, str], list[tuple[str, str]]] = {
    ("en", "hi"): [
        ("hello aarav, please review the mobile checkout and let me know when the latest preview is ready.", "नमस्ते आरव, कृपया मोबाइल चेकआउट की समीक्षा करें और जब नया प्रीव्यू तैयार हो तो मुझे बताएं।"),
        ("hello", "नमस्ते"),
        ("hi ", "नमस्ते "),
        ("good morning", "सुप्रभात"),
        ("thank you", "धन्यवाद"),
        ("thanks", "धन्यवाद"),
        ("let me know", "मुझे बताएं"),
        ("when it is ready", "जब यह तैयार हो"),
        ("is ready", "तैयार है"),
        ("please check", "कृपया देखें"),
        ("please review", "कृपया समीक्षा करें"),
        ("i have updated", "मैंने अपडेट कर दिया है"),
        ("we have updated", "हमने अपडेट कर दिया है"),
        ("latest preview", "नया प्रीव्यू"),
        ("live preview", "लाइव प्रीव्यू"),
        ("mobile checkout", "मोबाइल चेकआउट"),
        ("homepage", "होमपेज"),
        ("shopping cart", "शॉपिंग कार्ट"),
        ("payment gateway", "पेमेंट गेटवे"),
        ("order tracking", "ऑर्डर ट्रैकिंग"),
        ("admin dashboard", "एडमिन डैशबोर्ड"),
        ("project brief", "प्रोजेक्ट ब्रीफ"),
        ("deadline", "अंतिम तिथि"),
        ("budget", "बजट"),
        ("approved", "स्वीकृत"),
        ("looks great", "बहुत अच्छा लग रहा है"),
        ("need changes", "बदलाव की ज़रूरत है"),
        ("can you share", "क्या आप साझा कर सकते हैं"),
        ("when will it be ready", "यह कब तक तैयार होगा"),
        ("completed", "पूरा हो गया"),
        ("in progress", "प्रगति पर है"),
        ("started working", "काम शुरू कर दिया है"),
    ],
    ("hi", "en"): [
        ("नमस्ते sarah, मैंने मोबाइल चेकआउट और कार्ट प्रीव्यू अपडेट कर दिया है। कृपया देखें और बताएं।", "Hello Sarah, I have updated the mobile checkout and cart preview. Please review and let me know."),
        ("नमस्ते", "Hello"),
        ("धन्यवाद", "Thank you"),
        ("कृपया देखें और बताएं", "Please review and let me know"),
        ("कृपया देखें", "Please take a look"),
        ("मैंने", "I have"),
        ("अपडेट कर दिया है", "updated it"),
        ("मोबाइल चेकआउट", "mobile checkout"),
        ("और कार्ट प्रीव्यू", "and cart preview"),
        ("होमपेज", "homepage"),
        ("पूरा हो गया है", "is completed"),
        ("शुरू कर दिया है", "have started"),
        ("प्रोजेक्ट", "project"),
        ("ब्रीफ", "brief"),
        ("प्रीव्यू", "preview"),
        ("बदलाव", "changes"),
        ("स्वीकृत", "approved"),
        ("बजट", "budget"),
    ],
    ("en", "es"): [
        ("hello", "Hola"),
        ("thank you", "Gracias"),
        ("please review", "Por favor revisa"),
        ("latest preview", "la vista previa más reciente"),
        ("project brief", "resumen del proyecto"),
        ("approved", "aprobado"),
        ("completed", "completado"),
        ("homepage", "página de inicio"),
        ("deadline", "fecha límite"),
        ("budget", "presupuesto"),
    ],
    ("es", "en"): [
        ("hola", "Hello"),
        ("gracias", "Thank you"),
        ("por favor revisa", "Please review"),
        ("aprobado", "approved"),
        ("completado", "completed"),
        ("presupuesto", "budget"),
    ],
    ("en", "fr"): [
        ("hello", "Bonjour"),
        ("thank you", "Merci"),
        ("please review", "Veuillez vérifier"),
        ("latest preview", "le dernier aperçu"),
        ("project brief", "brief du projet"),
        ("approved", "approuvé"),
        ("completed", "terminé"),
    ],
    ("fr", "en"): [
        ("bonjour", "Hello"),
        ("merci", "Thank you"),
        ("approuvé", "approved"),
        ("terminé", "completed"),
    ],
    ("en", "gu"): [
        ("hello", "નમસ્તે"),
        ("thank you", "આભાર"),
        ("please review", "કૃપા કરીને તપાસો"),
        ("approved", "મંજૂર"),
        ("completed", "પૂર્ણ"),
        ("project brief", "પ્રોજેક્ટ બ્રીફ"),
    ],
    ("gu", "en"): [
        ("નમસ્તે", "Hello"),
        ("આભાર", "Thank you"),
        ("મંજૂર", "approved"),
        ("પૂર્ણ", "completed"),
    ],
}


def translate_message(
    text: str,
    source_lang: str,
    target_lang: str,
    llm: Any = None,
) -> dict[str, str]:
    """Translate a message from source_lang to target_lang, preserving technical meaning."""
    src = (source_lang or "en").lower()
    tgt = (target_lang or "en").lower()
    clean = text.strip()
    if not clean or src == tgt:
        return {"translated_text": clean, "source": "identity"}

    if llm is not None and hasattr(llm, "generate_structured"):
        src_name = SUPPORTED_LANGUAGES.get(src, src)
        tgt_name = SUPPORTED_LANGUAGES.get(tgt, tgt)
        sys_p = (
            f"You are a precise freelance-client communication translator. Translate the message from "
            f"{src_name} to {tgt_name}. Keep names, URLs, numbers, and technical terms accurate. "
            "Return ONLY JSON with key translated_text."
        )
        try:
            res = llm.generate_structured(sys_p, clean, TRANSLATE_SCHEMA, max_tokens=1024)
            t_text = (res or {}).get("translated_text") if isinstance(res, dict) else None
            if isinstance(t_text, str) and t_text.strip():
                return {"translated_text": t_text.strip(), "source": "ai"}
        except (LLMError, Exception):
            pass

    # Deterministic offline fallback translator (phrase replacement + language label if partial)
    pairs = _OFFLINE_PHRASES.get((src, tgt), [])
    out = clean
    replaced = 0
    for needle, replacement in sorted(pairs, key=lambda p: len(p[0]), reverse=True):
        if src == "en" or src in ("es", "fr"):
            pattern = re.compile(re.escape(needle), re.IGNORECASE)
        else:
            pattern = re.compile(re.escape(needle))
        new_out, n = pattern.subn(replacement, out)
        if n > 0:
            out = new_out
            replaced += n

    tgt_name = SUPPORTED_LANGUAGES.get(tgt, tgt.upper())
    if replaced == 0:
        out = f"[{tgt_name} translation] {clean}"
    return {"translated_text": out, "source": "fallback"}


# ---------------------------------------------------------------------------
# Phase 8: Requirement Change Impact Detector
# ---------------------------------------------------------------------------
CHANGE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "original_requirement": {"type": "STRING"},
        "new_requirement": {"type": "STRING"},
        "what_changed": {"type": "STRING"},
        "additional_work": {"type": "STRING"},
        "timeline_impact": {"type": "STRING"},
    },
    "required": [
        "original_requirement",
        "new_requirement",
        "what_changed",
        "additional_work",
        "timeline_impact",
    ],
}

CHANGE_SYSTEM_PROMPT = (
    "You are a Software Scope Auditor. Compare a newly requested change against the currently approved "
    "project brief. Identify the original requirement (or note that it was not in original scope), "
    "the new requirement, what changed, concrete additional work involved, and realistic timeline impact. "
    "Return ONLY JSON matching the schema."
)


def _deterministic_change_analysis(request_text: str, brief_sections: dict[str, str], project_title: str) -> dict[str, str]:
    req_low = request_text.lower()
    func = brief_sections.get("functional_requirements") or "Original functional scope in approved brief."
    deliv = brief_sections.get("deliverables") or "Original deliverables in approved brief."

    # Find relevant lines in original brief
    keywords = [w for w in re.findall(r"[a-zA-Z]{4,}", req_low) if w not in {"want", "need", "also", "more", "with", "that", "this", "please", "could", "would", "pages", "page"}]
    matched_lines = [
        line.strip("- ").strip()
        for line in (func + "\n" + deliv).splitlines()
        if any(k in line.lower() for k in keywords)
    ]
    original_req = "; ".join(matched_lines[:3]) if matched_lines else f"Not included in approved scope for {project_title}."

    # Estimate scope delta
    pages_m = re.search(r"(\d+)\s*(?:extra|more|additional|new)?\s*(?:pages?|screens?|views?)", req_low)
    extra_pages = int(pages_m.group(1)) if pages_m else 0
    has_payment = any(k in req_low for k in ("payment", "stripe", "razorpay", "subscription", "billing", "wallet"))
    has_admin = any(k in req_low for k in ("admin", "dashboard", "analytics", "cms", "report"))
    has_auth = any(k in req_low for k in ("login", "oauth", "role", "permission", "sso"))

    work_items = []
    days = 2
    if extra_pages:
        work_items.append(f"Design, build, and QA {extra_pages} additional responsive screen(s)")
        days += extra_pages * 1
    if has_payment:
        work_items.append("Payment / billing integration, webhook handling, and test transactions")
        days += 3
    if has_admin:
        work_items.append("Admin/dashboard UI, data aggregation endpoints, and access controls")
        days += 3
    if has_auth:
        work_items.append("Authentication / role permission updates and security testing")
        days += 2
    if not work_items:
        work_items.append(f"Scope analysis, UI/API implementation, and regression QA for: {request_text.strip()[:120]}")
        days += 2

    change_kind = "Scope expansion (modified existing requirement)" if matched_lines else "New out-of-scope addition"
    return {
        "original_requirement": original_req,
        "new_requirement": request_text.strip(),
        "what_changed": f"{change_kind}: adds \"{request_text.strip()[:140]}\" beyond the signed-off brief.",
        "additional_work": "; ".join(work_items),
        "timeline_impact": f"+{days} to {days + 2} business days (requires milestone & deadline review)",
        "source": "fallback",
    }


def analyze_change_request(
    *,
    request_text: str,
    brief_sections: dict[str, str],
    project_title: str,
    llm: Any = None,
) -> dict[str, str]:
    """Compare a scope change request against the approved brief."""
    if llm is not None and hasattr(llm, "generate_structured"):
        prompt = json.dumps(
            {"project_title": project_title, "approved_brief": brief_sections, "change_request": request_text},
            ensure_ascii=False,
            indent=2,
        )
        try:
            res = llm.generate_structured(CHANGE_SYSTEM_PROMPT, prompt, CHANGE_SCHEMA, max_tokens=1024)
            if isinstance(res, dict) and all(isinstance(res.get(k), str) and res[k].strip() for k in CHANGE_SCHEMA["required"]):
                out = {k: res[k].strip() for k in CHANGE_SCHEMA["required"]}
                out["source"] = "ai"
                return out
        except (LLMError, Exception):
            pass

    return _deterministic_change_analysis(request_text, brief_sections, project_title)
