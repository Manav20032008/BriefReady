"""Vague-term lexicon and the 7 project dimensions audited by BriefReady.

This module is data only (plus compiled regexes). It is shared by the offline
fallback analyzer, the verifier (which rejects LLM "confirmed" quotes that
contain vague terms) and the question builder.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

# --------------------------------------------------------------------------
# Vague terms
# --------------------------------------------------------------------------
# category -> (issue text, follow-up question template, priority)
# "{term}" in templates is replaced with the exact term the client used.
VAGUE_CATEGORIES: dict[str, dict[str, str]] = {
    "STYLE": {
        "issue": "Subjective style word; two people will picture different results.",
        "question": 'You described it as "{term}" - could you share 2-3 websites, apps or brands whose look you like (and one you dislike)?',
        "priority": "low",
    },
    "SCALE": {
        "issue": "Size/complexity is undefined, so effort cannot be estimated.",
        "question": 'You mentioned "{term}" - which 3 things must it do on day one, and what can wait for later?',
        "priority": "medium",
    },
    "TIME": {
        "issue": "No concrete date; urgency words mean different things to different people.",
        "question": 'You said "{term}" - what is the exact date you need this live, and is that date flexible?',
        "priority": "high",
    },
    "MONEY": {
        "issue": "No number given; the price expectation is open-ended.",
        "question": 'You mentioned the price is "{term}" - what budget range do you have in mind?',
        "priority": "high",
    },
    "QUALITY": {
        "issue": "Quality word with no acceptance criteria attached.",
        "question": 'What does "{term}" mean for you here - what would you check to decide it meets that bar?',
        "priority": "low",
    },
    "FILLER": {
        "issue": "Open-ended list; unstated items may be assumed to be included.",
        "question": 'You wrote "{term}" - could you list everything it covers so nothing is left to assumption?',
        "priority": "medium",
    },
}

VAGUE_TERMS: dict[str, tuple[str, ...]] = {
    "STYLE": (
        "clean", "cleaner", "modern", "minimal", "minimalist", "sleek", "stylish", "attractive",
        "beautiful", "pretty", "catchy", "eye-catching", "creative", "unique", "fresh",
        "trendy", "elegant", "aesthetic", "cool", "fancy", "vibrant", "bold",
    ),
    "SCALE": (
        "simple", "simpler", "basic", "small", "nothing too crazy", "nothing fancy", "not too complex",
        "lightweight", "quick", "easy", "easier", "faster", "user-friendly", "user friendly", "intuitive",
        "seamless", "scalable", "robust", "a few", "some pages", "few pages",
    ),
    "TIME": (
        "asap", "urgent", "urgently", "soon", "sometime", "whenever", "quickly",
        "immediately", "right away", "as soon as possible", "fast turnaround",
        "no rush", "eventually", "in a bit", "jaldi", "jldi",
    ),
    "MONEY": (
        "flexible", "negotiable", "reasonable", "affordable", "cheap", "low cost",
        "low-cost", "competitive", "depending on scope", "not too expensive",
        "within budget",
    ),
    "QUALITY": (
        "professional", "high quality", "high-quality", "premium", "top-notch", "best",
        "good", "nice", "great", "awesome", "amazing", "perfect", "better", "polished",
        "engaging", "impressive", "badiya", "achha", "acha",
    ),
    "FILLER": (
        "etc", "and so on", "and stuff", "stuff", "things like that", "something like",
        "kind of", "sort of", "anything else", "and more", "similar to", "like that",
    ),
}

# Flat structures built once.
_TERM_TO_CATEGORY: dict[str, str] = {
    term: cat for cat, terms in VAGUE_TERMS.items() for term in terms
}


def _term_regex() -> re.Pattern[str]:
    # Longest first so "nothing too crazy" wins over "nothing", "high quality" over "high".
    terms = sorted(_TERM_TO_CATEGORY, key=len, reverse=True)
    alternation = "|".join(re.escape(t).replace(r"\ ", r"\s+") for t in terms)
    return re.compile(rf"(?<![\w-])(?:{alternation})(?![\w-])", re.IGNORECASE)


VAGUE_RE = _term_regex()


def vague_category(term: str) -> str | None:
    """Category of a (case/space-insensitive) vague term, or None."""
    key = re.sub(r"\s+", " ", term.strip().lower())
    return _TERM_TO_CATEGORY.get(key)


def contains_vague_term(text: str) -> str | None:
    """Return the first vague term found in ``text`` (as written), else None."""
    m = VAGUE_RE.search(text)
    return m.group(0) if m else None


# --------------------------------------------------------------------------
# The 7 dimensions
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class Dimension:
    id: str
    label: str
    why_it_matters: str
    question: str
    priority: str  # high | medium | low
    # Regexes that count as "the client addressed this dimension".
    evidence: tuple[re.Pattern[str], ...]
    # Regex used to decide whether an existing (LLM) question already covers it.
    question_hint: re.Pattern[str]


def _c(p: str) -> re.Pattern[str]:
    return re.compile(p, re.IGNORECASE)


_PAGE_NAMES = r"(?:home|about|contact|services?|pricing|faq|blog|gallery|portfolio|testimonials?|shop|checkout|login|team)"

DIMENSIONS: tuple[Dimension, ...] = (
    Dimension(
        id="pages_screens",
        label="Pages / screens",
        why_it_matters="Page or screen count is the biggest driver of design and build effort.",
        question="How many pages or screens do you need, and what should each one contain?",
        priority="high",
        evidence=(
            _c(r"\b\d+\s*(?:-|to)?\s*\d*\s*(?:pages?|screens?|sections?|views?|slides?|posters?|logos?|concepts?|artboards?)\b"),
            _c(r"\b(?:one|two|three|four|five|six|seven|eight|nine|ten|single)[\s-]+(?:pages?|screens?|sections?)\b"),
            _c(r"\bone[\s-]?pager\b"),
            _c(rf"\b{_PAGE_NAMES}\b[^.\n]{{0,40}}\b{_PAGE_NAMES}\b"),
        ),
        question_hint=_c(r"\b(pages?|screens?|sections?)\b"),
    ),
    Dimension(
        id="features",
        label="Features / functionality",
        why_it_matters="Unlisted features (login, payments, admin, exports) are the usual source of scope creep.",
        question="Which features are must-haves for the first version (for example login, payments, booking, admin panel, exports)?",
        priority="medium",
        evidence=(),  # handled specially: needs >= 2 distinct feature matches
        question_hint=_c(r"\b(features?|functionality|login|payments?|must[- ]haves?|admin)\b"),
    ),
    Dimension(
        id="content_source",
        label="Content & asset ownership",
        why_it_matters="Waiting on text, photos and logos is the most common cause of delays.",
        question="Who will provide the content (text, images, logo, brand assets), and in what form will it arrive?",
        priority="medium",
        evidence=(
            _c(r"\b(?:i|we|you|client|they|designer|developer)\b[^.\n]{0,30}\b(?:provide|supply|send|share|write|have|handle|prepare)\b[^.\n]{0,40}\b(?:content|copy|text|images?|photos?|videos?|logo|assets?|branding)\b"),
            _c(r"\bmy own (?:content|copy|photos?|images?|logo|text)\b"),
            _c(r"\b(?:copywriting|copywriter|stock (?:photos?|images?)|content (?:is|will be) (?:ready|provided))\b"),
            _c(r"\b(?:already|existing)\s+(?:have|has)\b[^.\n]{0,30}\b(?:logo|content|brand|photos?|assets?)\b"),
        ),
        question_hint=_c(r"\b(content|copy|text|images?|photos?|assets?|logo)\b"),
    ),
    Dimension(
        id="deadline",
        label="Deadline",
        why_it_matters="Without a date you cannot plan capacity or price rush work.",
        question="What is the exact date you need this delivered or live, and is it flexible?",
        priority="high",
        evidence=(
            _c(r"\b(?:by|before|until|due(?:\s+on)?|on)\s+(?:the\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?(?!\d))?(?:,?\s*\d{4})?"),
            _c(r"\b(?:by|before|until|on)\s+(?:next\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day\b"),
            _c(r"\b(?:within|in)\s+\d+\s*(?:business\s+|working\s+)?(?:days?|weeks?|months?|hours?)\b"),
            _c(r"\b(?:by\s+(?:the\s+)?)?end\s+of\s+(?:the\s+)?(?:day|week|month|quarter|year)\b"),
            _c(r"\b(?:next|this)\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b"),
            _c(r"\b(?:tomorrow|tonight|today)\b"),
            _c(r"\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b"),
            _c(r"\bdeadline\s*(?:is|:)\s*[^.\n]{3,40}"),
        ),
        question_hint=_c(r"\b(date|deadline|when|timeline|live by|delivered)\b"),
    ),
    Dimension(
        id="budget",
        label="Budget",
        why_it_matters="A budget range decides what is realistic before any time is spent quoting.",
        question="What budget range do you have in mind for this project?",
        priority="high",
        evidence=(
            _c(r"[$€£₹]\s?\d[\d,\.]*\s?(?:k|K|lakh|lakhs|lac)?"),
            _c(r"\b(?:rs\.?|inr|usd|eur|gbp|aed)\s?\d[\d,\.]*\s?(?:k|lakh|lakhs)?\b"),
            _c(r"\b\d[\d,\.]*\s?(?:k\s)?(?:rs|inr|usd|eur|gbp|dollars?|rupees?|euros?|bucks)\b"),
            _c(r"\bbudget\s*(?:is|of|around|about|:)\s*\d[\d,\.]*\s?k?\b"),
        ),
        question_hint=_c(r"\b(budget|price|cost|spend|pay)\b"),
    ),
    Dimension(
        id="revisions",
        label="Revision rounds",
        why_it_matters="Unlimited revisions are the most common cause of unpaid rework.",
        question="How many rounds of revisions should the quote include?",
        priority="medium",
        evidence=(
            _c(r"\brevisions?\b"),
            _c(r"\b\d+\s+(?:rounds?|iterations?)\b"),
            _c(r"\brounds?\s+of\s+(?:changes|edits|feedback|revisions?)\b"),
            _c(r"\bunlimited\s+(?:changes|edits|revisions?)\b"),
        ),
        question_hint=_c(r"\b(revisions?|rounds?|changes|edits)\b"),
    ),
    Dimension(
        id="definition_of_done",
        label="Definition of done",
        why_it_matters="Without acceptance criteria, 'finished' becomes a matter of opinion.",
        question="How will we both know the project is finished - what must work or be delivered for you to approve it?",
        priority="medium",
        evidence=(
            _c(r"\bacceptance\s+criteria\b"),
            _c(r"\bdefinition\s+of\s+done\b"),
            _c(r"\b(?:done|complete|finished|approved)\s+when\b"),
            _c(r"\bsuccess\s+(?:is|means|will be|criteria|metric)\b"),
            _c(r"\bsign[\s-]?off\b"),
            _c(r"\bkpis?\b"),
            _c(r"\b(?:goal|target)\s+is\s+(?:to\s+)?\d"),
            _c(r"\b(?:final|client)\s+approval\b"),
        ),
        question_hint=_c(r"\b(finished|done|approve|approval|acceptance|success)\b"),
    ),
)

DIMENSION_IDS: tuple[str, ...] = tuple(d.id for d in DIMENSIONS)
DIMENSION_BY_ID: dict[str, Dimension] = {d.id: d for d in DIMENSIONS}

PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}

# --------------------------------------------------------------------------
# Feature / constraint / deliverable vocab (used by the fallback extractor)
# --------------------------------------------------------------------------
FEATURE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("User login / accounts", _c(r"\b(?:log[\s-]?in|sign[\s-]?up|sign[\s-]?in|authentication|user accounts?|registration)\b")),
    ("Payments / checkout", _c(r"\b(?:payments?|checkout|stripe|razorpay|paypal|pay online|online payments?|subscriptions?)\b")),
    ("Booking / scheduling", _c(r"\b(?:booking|bookings|appointments?|scheduling|reservations?)\b")),
    ("Admin panel / CMS", _c(r"\b(?:admin(?:istrator)? (?:panel|dashboard|area)|cms|content management)\b")),
    ("Search", _c(r"\b(?:search(?: bar| function(?:ality)?)?|filters?)\b")),
    ("Chat / messaging", _c(r"\b(?:live chat|chat ?bot|chat feature|messaging|in-app chat)\b")),
    ("Notifications", _c(r"\b(?:notifications?|email alerts?|reminders?|push alerts?)\b")),
    ("Analytics / reports", _c(r"\b(?:analytics|reports?|reporting|dashboards?)\b")),
    ("Export / import", _c(r"\b(?:csv|excel|pdf export|exports?|imports?)\b")),
    ("Multi-language", _c(r"\b(?:multi[\s-]?language|multilingual|translations?|bilingual)\b")),
    ("Blog", _c(r"\bblog\b")),
    ("SEO", _c(r"\bseo\b")),
    ("Contact / lead form", _c(r"\b(?:contact form|lead form|newsletter|sign[\s-]?up form)\b")),
    ("Inventory / orders", _c(r"\b(?:inventory|stock management)\b")),
    ("Product catalogue", _c(r"\b(?:product catalog(?:ue)?|browse products?|product listings?)\b")),
    ("Shopping cart", _c(r"\b(?:shopping cart|add(?:ing)? (?:products? )?to cart|\bcart\b)\b")),
    ("Order tracking", _c(r"\b(?:track(?:ing)?\s+their\s+orders?|order tracking|order status)\b")),
)

DELIVERABLE_HEADS: tuple[str, ...] = (
    "landing page", "landing pages", "website redesign", "site redesign", "web site", "website",
    "web application", "web app", "mobile application", "mobile app", "android app", "ios app",
    "e-commerce store", "ecommerce store", "online store", "e-commerce site", "ecommerce site",
    "e-commerce website", "ecommerce website", "portfolio site", "portfolio website", "portfolio",
    "brand identity", "brand guidelines", "branding", "logo design", "logo", "redesign",
    "dashboard", "admin panel", "chatbot", "chat bot", "browser extension", "chrome extension",
    "plugin", "api", "backend", "crm", "saas", "pitch deck", "presentation", "poster", "flyer",
    "brochure", "business card", "packaging design", "social media kit", "explainer video",
    "video", "animation", "ui design", "ux design", "ui/ux design", "mockups", "prototype",
    "wireframes", "blog", "app", "site", "store", "shop",
)

# words allowed to the LEFT of a deliverable head (kept in the quote)
DELIVERABLE_MODIFIERS = frozenset(
    "landing home web mobile ecommerce e-commerce online personal portfolio company business "
    "brand corporate one-page single-page multi-page static dynamic custom new full responsive "
    "android ios wordpress shopify".split()
)

TECH_PATTERN = _c(
    r"\b(?:wordpress|shopify|wix|webflow|squarespace|react native|react|next\.?js|vue(?:\.js)?|angular|flutter|django|laravel|node(?:\.js)?|figma|python|php|firebase|supabase|mongodb|postgres(?:ql)?|mysql)\b"
)
CONSTRAINT_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Must work on mobile", _c(r"\b(?:mobile[\s-]?friendly|responsive|(?:on|for)\s+(?:mobile|phones?|tablets?)|mobile[\s-]?first)\b")),
    ("Language requirement", _c(r"\b(?:in|support(?:s|ing)?)\s+(?:english|hindi|gujarati|spanish|french|german|arabic|hinglish)\b")),
)
BUDGET_PATTERNS = DIMENSION_BY_ID["budget"].evidence
DATE_PATTERNS = DIMENSION_BY_ID["deadline"].evidence

RESPONSIBILITY_PATTERN = _c(
    r"\b(?:i|we)(?:'ll|\s+will|\s+can|\s+shall|\s+already)?\s+(?:provide|send|share|supply|give|write|handle|have|own|manage)\b[^,.;!?\n]{0,60}"
    r"|\bmy own (?:content|copy|photos?|images?|logo|text)\b"
    r"|\b(?:you|the freelancer|developer|designer)\s+(?:will|should|need to|must|can)\s+(?:handle|provide|take care of|manage|host|write)\b[^,.;!?\n]{0,60}"
)


