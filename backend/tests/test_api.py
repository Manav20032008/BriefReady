"""HTTP-level tests. Skipped automatically if FastAPI / httpx are not installed."""
import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")

from fastapi.testclient import TestClient  # noqa: E402

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

TEXT = "Need a simple web app for tracking orders and inventory, nothing too crazy, let's get on a call sometime"


def client(**kw):
    return TestClient(create_app(Settings(groq_api_key="", **kw), llm=None))


class _FakeGroqLLM:
    def generate(self, user_prompt: str) -> dict:
        return {
            "confirmed": [
                {
                    "item": "Web app for tracking orders and inventory",
                    "quote": "web app for tracking orders and inventory",
                    "category": "deliverable",
                }
            ],
            "unclear": [
                {
                    "term": "simple",
                    "quote": "simple",
                    "issue": "Size and complexity are undefined.",
                }
            ],
            "missing": [
                {
                    "item": "Budget",
                    "why_it_matters": "Needed before quoting.",
                    "dimension": "budget",
                }
            ],
            "questions": [
                {
                    "question": "What budget range do you have in mind?",
                    "priority": "high",
                }
            ],
        }


def test_health():
    r = client().get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert r.json()["ai_enabled"] is False


def test_analyze_contract():
    r = client().post("/analyze", json={"text": TEXT})
    assert r.status_code == 200
    body = r.json()
    assert set(body) >= {"confirmed", "unclear", "missing", "questions", "dimensions", "meta"}
    assert body["meta"]["source"] == "fallback"
    assert len(body["dimensions"]) == 7
    assert len(body["questions"]) <= 6
    for c in body["confirmed"]:
        assert c["quote"].lower() in TEXT.lower()


def test_analyze_ai_mode_with_groq_client():
    settings = Settings(groq_api_key="gsk_test_key", groq_model="llama-3.3-70b-versatile")
    c = TestClient(create_app(settings, llm=_FakeGroqLLM()))

    health_resp = c.get("/health")
    assert health_resp.status_code == 200
    assert health_resp.json()["ai_enabled"] is True
    assert health_resp.json()["model"] == "llama-3.3-70b-versatile"

    r = c.post("/analyze", json={"text": TEXT})
    assert r.status_code == 200
    body = r.json()
    assert body["meta"]["source"] == "ai"
    assert body["meta"]["model"] == "llama-3.3-70b-versatile"


def test_validation_errors():
    c = client()
    assert c.post("/analyze", json={}).status_code == 422
    assert c.post("/analyze", json={"text": "hi"}).status_code == 422
    assert c.post("/analyze", json={"text": "x" * 6500}).status_code == 422


def test_rate_limit():
    c = client(rate_limit_per_minute=2)
    assert c.post("/analyze", json={"text": TEXT}).status_code == 200
    assert c.post("/analyze", json={"text": TEXT}).status_code == 200
    r = c.post("/analyze", json={"text": TEXT})
    assert r.status_code == 429
    assert "retry-after" in r.headers


def test_no_store_header():
    assert client().post("/analyze", json={"text": TEXT}).headers["cache-control"] == "no-store"


def test_platform_api_workflow():
    from app.database import Database

    db = Database(
        ":memory:",
        seed_demo=False,
        settings=Settings(groq_api_key="", database_path=":memory:", seed_demo_data=False),
    )
    c = TestClient(
        create_app(
            Settings(groq_api_key="", database_path=":memory:", seed_demo_data=False),
            llm=None,
            db=db,
        )
    )

    r_fl = c.post(
        "/api/auth/register",
        json={
            "name": "Aarav",
            "email": "a@dev.com",
            "password": "pw123",
            "role": "freelancer",
            "preferred_lang": "hi",
        },
    )
    assert r_fl.status_code == 200
    fl_hdr = {"Authorization": f"Bearer {r_fl.json()['token']}"}

    r_cl = c.post(
        "/api/auth/register",
        json={
            "name": "Sarah",
            "email": "s@cli.com",
            "password": "pw123",
            "role": "client",
            "preferred_lang": "en",
        },
    )
    assert r_cl.status_code == 200
    cl_hdr = {"Authorization": f"Bearer {r_cl.json()['token']}"}

    r_prj = c.post(
        "/api/projects",
        headers=cl_hdr,
        json={
            "title": "Shop",
            "description": "Need an e-commerce website with cart, payments and order tracking.",
        },
    )
    assert r_prj.status_code == 200
    pid = r_prj.json()["project"]["id"]
    assert r_prj.json()["project"]["status"] == "requested"

    assert c.post(f"/api/projects/{pid}/accept", headers=fl_hdr).status_code == 200
    assert c.post(f"/api/projects/{pid}/brief/generate", headers=fl_hdr).status_code == 200
    bid = c.get(f"/api/projects/{pid}", headers=fl_hdr).json()["project"]["briefs"][0]["id"]
    c.post(f"/api/projects/{pid}/briefs/{bid}/approve", headers=fl_hdr)
    c.post(f"/api/projects/{pid}/briefs/{bid}/approve", headers=cl_hdr)
    assert c.post(f"/api/projects/{pid}/start", headers=fl_hdr).json()["project"]["status"] == "active"