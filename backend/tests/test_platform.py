"""End-to-end platform workflow tests (Phases 1-9, stdlib unittest, zero external deps)."""
import unittest

from app import ai_service, auth
from app.config import Settings
from app.database import Database
from app.llm import LLMError


class _StubGroqStructuredLLM:
    def __init__(self, *, fail: bool = False):
        self.fail = fail

    def generate_structured(self, system_prompt: str, user_prompt: str, response_schema: dict, max_tokens: int = 2048):
        if self.fail:
            raise LLMError("rate_limited", "Groq rate limit reached")
        if "pending_decisions" in response_schema.get("properties", {}):
            return {
                "project_overview": "Acme Shop e-commerce storefront.",
                "objectives": "- Deliver storefront with cart, checkout, and order tracking.",
                "functional_requirements": "- User registration, product catalog, cart, checkout, order tracking.",
                "technical_requirements": "- Stripe payment gateway and admin panel.",
                "ui_ux_requirements": "- Responsive web layout.",
                "deliverables": "- Web storefront and admin dashboard.",
                "constraints": "- Budget: $2,500; Deadline: 30 March 2027.",
                "pending_decisions": "None.",
            }
        return {
            "original_requirement": "Core storefront pages.",
            "new_requirement": "Add 2 extra pages for Loyalty and Blog.",
            "what_changed": "Adds Loyalty and Blog pages.",
            "additional_work": "Build Loyalty and Blog screens and QA.",
            "timeline_impact": "+3 business days.",
        }


class AuthUnitTests(unittest.TestCase):
    def test_password_hash_and_verify(self):
        h = auth.hash_password("secret123")
        self.assertTrue(auth.verify_password("secret123", h))
        self.assertFalse(auth.verify_password("wrong", h))

    def test_jwt_roundtrip_and_tamper_rejection(self):
        tok = auth.create_token({"sub": "usr_1", "role": "freelancer"}, "test-secret", ttl_seconds=60)
        claims = auth.decode_token(tok, "test-secret")
        self.assertEqual(claims["sub"], "usr_1")
        self.assertIsNone(auth.decode_token(tok + "x", "test-secret"))
        self.assertIsNone(auth.decode_token(tok, "wrong-secret"))


class PlatformLifecycleTests(unittest.TestCase):
    def setUp(self):
        self.db = Database(
            ":memory:",
            seed_demo=False,
            settings=Settings(groq_api_key="", database_path=":memory:", seed_demo_data=False),
        )
        self.freelancer = self.db.create_user(
            name="Dev", email="dev@example.com", password="pw1", role="freelancer", preferred_lang="hi"
        )
        self.client1 = self.db.create_user(
            name="Alice", email="alice@example.com", password="pw2", role="client", preferred_lang="en"
        )
        self.client2 = self.db.create_user(
            name="Bob", email="bob@example.com", password="pw3", role="client", preferred_lang="es"
        )

    def test_full_nine_phase_workflow(self):
        # Phase 2: Client submits e-commerce project request -> must NOT auto-activate
        proj = self.db.create_project_request(
            title="Acme Shop",
            description="I want an e-commerce website where users can register, browse products, add products to cart, make payments and track their orders.",
            client_id=self.client1["id"],
            freelancer_id=self.freelancer["id"],
            expected_deadline="30 March 2027",
            budget="$2,500",
            client_lang="en",
        )
        self.assertEqual(proj["status"], "requested")
        self.assertTrue(proj["analysis"]["clarity"]["score"] >= 10)
        missing_names = {m["item"].lower() for m in proj["analysis"]["missing"]}
        self.assertTrue(any("admin" in x for x in missing_names))

        # Project-level authorization: client2 cannot access client1's project
        self.assertTrue(self.db.user_can_access_project(self.client1, proj["id"]))
        self.assertTrue(self.db.user_can_access_project(self.freelancer, proj["id"]))
        self.assertFalse(self.db.user_can_access_project(self.client2, proj["id"]))

        # Phase 3: Freelancer accepts, client answers questions, 8-section brief generated & dual-approved
        proj = self.db.accept_project(proj["id"], self.freelancer["id"])
        self.assertEqual(proj["status"], "clarification")
        answers = {q["id"]: "Use Stripe and include a simple admin dashboard." for q in proj["clarifications"][:2]}
        proj = self.db.answer_clarifications(proj["id"], self.client1["id"], answers)
        self.assertEqual(proj["status"], "brief_review")
        brief = proj["briefs"][0]
        self.assertEqual(len(brief["sections"]), 8)
        self.assertIn("project_overview", brief["sections"])
        self.assertIn("pending_decisions", brief["sections"])

        proj = self.db.approve_brief(proj["id"], brief["id"], "freelancer")
        self.assertFalse(proj["briefs"][0]["both_approved"])
        proj = self.db.approve_brief(proj["id"], brief["id"], "client")
        self.assertTrue(proj["briefs"][0]["both_approved"])

        # Phase 4: Start project -> generates editable milestones & notifies client
        proj = self.db.start_project(proj["id"], self.freelancer["id"])
        self.assertEqual(proj["status"], "active")
        self.assertGreaterEqual(len(proj["milestones"]), 4)
        client_notifs = self.db.list_notifications(self.client1["id"])
        self.assertTrue(any("started working" in n["body"].lower() for n in client_notifs))

        # Phase 5: Progress tracking is strictly calculated from task statuses & weights
        tasks = [t for m in proj["milestones"] for t in m["tasks"]]
        self.db.update_task(proj["id"], tasks[0]["id"], status="completed")
        proj = self.db.publish_progress_update(proj["id"], self.freelancer["id"], "Day 1: Design wireframes completed.")
        expected = ai_service.calculate_progress([t for m in proj["milestones"] for t in m["tasks"]])
        self.assertEqual(proj["progress"]["percent"], expected["percent"])
        self.assertGreater(proj["progress"]["percent"], 0)
        self.assertEqual(proj["progress_updates"][0]["computed_progress"], expected["percent"])

        # Phase 6: Live Previews & Client Section Feedback
        proj = self.db.publish_preview(
            project_id=proj["id"],
            created_by=self.freelancer["id"],
            title="Initial Storefront",
            preview_url="demo://novashop-v1",
            notes="Homepage and product grid ready.",
        )
        self.assertEqual(proj["previews"][0]["version_number"], 1)
        proj = self.db.add_preview_feedback(
            project_id=proj["id"],
            preview_id=proj["previews"][0]["id"],
            author_id=self.client1["id"],
            section_label="Hero & Navigation",
            viewport="mobile",
            comment="Looks great, approved!",
            decision="approve",
        )
        self.assertEqual(proj["previews"][0]["status"], "approved")

        # Phase 7: Multilingual communication preserves original + translates to recipient language
        self.db.send_message(
            project_id=proj["id"],
            sender_id=self.client1["id"],
            text="Hello, please review the mobile checkout.",
            sender_lang="en",
        )
        msgs_for_freelancer = self.db.list_messages(proj["id"], viewer_lang="hi")
        self.assertEqual(msgs_for_freelancer[0]["original_text"], "Hello, please review the mobile checkout.")
        self.assertEqual(msgs_for_freelancer[0]["sender_lang"], "en")
        self.assertIn("नमस्ते", msgs_for_freelancer[0]["translated_text"])

        # Phase 8: Scope Change Impact Detector & Brief Versioning
        proj = self.db.submit_change_request(
            proj["id"], self.client1["id"], "Add 2 extra pages for Loyalty and Blog"
        )
        chg = proj["change_requests"][0]
        self.assertIn("business days", chg["timeline_impact"])
        proj = self.db.respond_change_request(proj["id"], chg["id"], "freelancer_accepted")
        proj = self.db.respond_change_request(proj["id"], chg["id"], "approved")
        self.assertEqual(proj["briefs"][0]["version"], 2)

        # Phase 9: Final Deliverable & Completion
        proj = self.db.submit_deliverable(
            proj["id"], self.freelancer["id"], "Final Storefront Repo", "https://github.com/example/acme-shop"
        )
        dlv = proj["deliverables"][0]
        proj = self.db.review_deliverable(proj["id"], dlv["id"], "approved", "Everything verified!")
        self.assertEqual(proj["status"], "completed")

    def test_weighted_progress_math(self):
        tasks = [
            {"id": "1", "milestone_id": "m1", "status": "completed", "weight": 1},
            {"id": "2", "milestone_id": "m1", "status": "completed", "weight": 1},
            {"id": "3", "milestone_id": "m1", "status": "completed", "weight": 1},
            {"id": "4", "milestone_id": "m1", "status": "in_progress", "weight": 1},
            {"id": "5", "milestone_id": "m1", "status": "pending", "weight": 1},
        ]
        res = ai_service.calculate_progress(tasks)
        self.assertEqual(res["percent"], 60)

        weighted = [
            {"id": "1", "milestone_id": "m1", "status": "completed", "weight": 3},
            {"id": "2", "milestone_id": "m1", "status": "pending", "weight": 1},
        ]
        self.assertEqual(ai_service.calculate_progress(weighted)["percent"], 75)

    def test_ai_brief_and_scope_change_with_groq_mock(self):
        proj = self.db.create_project_request(
            title="Acme Shop",
            description="E-commerce storefront with cart and checkout.",
            client_id=self.client1["id"],
            freelancer_id=self.freelancer["id"],
            expected_deadline="30 March 2027",
            budget="$2,500",
            client_lang="en",
        )
        stub = _StubGroqStructuredLLM()
        brief_res = ai_service.generate_structured_brief(
            title=proj["title"],
            description=proj["description"],
            analysis=proj["analysis"],
            qa_list=[],
            budget=proj["budget"],
            deadline=proj["expected_deadline"],
            client_lang="en",
            llm=stub,
        )
        self.assertEqual(brief_res["source"], "ai")
        self.assertEqual(len(brief_res["sections"]), 8)

        chg_res = ai_service.analyze_change_request(
            request_text="Add 2 extra pages for Loyalty and Blog",
            brief_sections=brief_res["sections"],
            project_title=proj["title"],
            llm=stub,
        )
        self.assertEqual(chg_res["source"], "ai")

        fallback_chg = ai_service.analyze_change_request(
            request_text="Add 2 extra pages for Loyalty and Blog",
            brief_sections=brief_res["sections"],
            project_title=proj["title"],
            llm=_StubGroqStructuredLLM(fail=True),
        )
        self.assertEqual(fallback_chg["source"], "fallback")


class SecurityProfileReviewTests(unittest.TestCase):
    def setUp(self):
        self.db = Database(
            ":memory:",
            seed_demo=False,
            settings=Settings(groq_api_key="", database_path=":memory:", seed_demo_data=False),
        )
        self.freelancer = self.db.create_user(name="Dev", email="dev@example.com", password="pw1", role="freelancer")
        self.client = self.db.create_user(name="Ada", email="ada@example.com", password="pw2", role="client")
        self.stranger = self.db.create_user(name="Eve", email="eve@example.com", password="pw3", role="client")

    def test_scope_risk_detector_flags_urgent_unbounded_work(self):
        risks = ai_service.compute_scope_risks(
            "Need stripe checkout, cart, accounts, and admin asap this week.",
            {
                "confirmed": [{"category": "feature"} for _ in range(4)],
                "unclear": [{}, {}, {}],
                "dimensions": [{"id": "budget", "status": "missing"}],
            },
            budget="",
            deadline="this week",
        )
        titles = {r["title"] for r in risks}
        self.assertIn("Timeline vs. Feature Density Mismatch", titles)
        self.assertIn("Unbounded Budget Risk", titles)
        self.assertIn("Financial Flow Edge Cases Unspecified", titles)

    def test_client_can_edit_their_own_request_details(self):
        proj = self.db.create_project_request(
            title="Review Gate",
            description="Build a five page marketing site with contact form and mobile layout.",
            client_id=self.client["id"],
            freelancer_id=self.freelancer["id"],
            budget="$900",
            expected_deadline="1 April 2027",
        )
        updated = self.db.update_client_project(
            proj["id"],
            self.client["id"],
            title="Review Gate Reloaded",
            expected_deadline="2 June 2027",
            budget="$1,400",
            description="Build a five page marketing site with contact form, blog, and mobile layout.",
            reference_links=["https://example.com/brand"],
        )
        self.assertEqual(updated["title"], "Review Gate Reloaded")
        self.assertEqual(updated["expected_deadline"], "2 June 2027")
        self.assertEqual(updated["budget"], "$1,400")
        self.assertIn("blog", updated["description"])
        self.assertEqual(updated["reference_links"], ["https://example.com/brand"])
        with self.assertRaises(PermissionError):
            self.db.update_client_project(proj["id"], self.stranger["id"], title="Taken Over")

    def test_email_rejects_disposable_and_keeps_real_addresses(self):
        with self.assertRaises(auth.EmailValidationError):
            auth.validate_email("person@mailinator.com")
        with self.assertRaises(auth.EmailValidationError):
            auth.validate_email("not-an-email")
        self.assertEqual(auth.validate_email("Ada@Company.com"), "ada@company.com")

    def test_google_authenticator_setup_and_login_code(self):
        secret = auth.generate_totp_secret()
        self.assertTrue(auth.verify_totp(secret, auth.compute_totp(secret)))
        self.assertFalse(auth.verify_totp(secret, "000000"))

        setup = self.db.begin_totp_setup(self.freelancer["id"])
        enabled = self.db.enable_totp(self.freelancer["id"], auth.compute_totp(setup["secret"]))
        self.assertTrue(enabled["user"]["totp_enabled"])
        self.assertEqual(len(enabled["backup_codes"]), 6)
        self.assertIsNotNone(self.db.verify_user_totp(self.freelancer["id"], auth.compute_totp(setup["secret"])))
        self.assertIsNotNone(self.db.verify_user_totp(self.freelancer["id"], enabled["backup_codes"][0]))
        self.assertIsNone(self.db.verify_user_totp(self.freelancer["id"], enabled["backup_codes"][0]))

    def test_reviews_shortlist_and_scope_rules(self):
        with self.assertRaises(ValueError):
            self.db.create_review(
                freelancer_id=self.freelancer["id"],
                client_id=self.stranger["id"],
                review_type="freelancer",
                rating=5,
                comment="Never worked together on a project.",
            )

        proj = self.db.create_project_request(
            title="Review Gate",
            description="Build a five page marketing site with contact form and mobile layout.",
            client_id=self.client["id"],
            freelancer_id=self.freelancer["id"],
            budget="$900",
            expected_deadline="1 April 2027",
        )
        with self.assertRaises(ValueError):
            self.db.create_review(
                freelancer_id=self.freelancer["id"],
                client_id=self.client["id"],
                review_type="project",
                project_id=proj["id"],
                rating=4,
                comment="Too early, work has not started.",
            )

        self.db.accept_project(proj["id"], self.freelancer["id"])
        proj = self.db.start_project(proj["id"], self.freelancer["id"])
        profile = self.db.create_review(
            freelancer_id=self.freelancer["id"],
            client_id=self.client["id"],
            review_type="project",
            project_id=proj["id"],
            rating=5,
            comment="Clear milestones and a clean handoff.",
        )
        self.assertEqual(profile["rating_summary"]["project_count"], 1)
        self.assertEqual(profile["rating_summary"]["average"], 5)
        with self.assertRaises(ValueError):
            self.db.create_review(
                freelancer_id=self.freelancer["id"],
                client_id=self.client["id"],
                review_type="project",
                project_id=proj["id"],
                rating=3,
                comment="Trying to review the same project again.",
            )

        profile = self.db.create_review(
            freelancer_id=self.freelancer["id"],
            client_id=self.client["id"],
            review_type="freelancer",
            rating=4,
            comment="Reliable communicator across the whole engagement.",
        )
        self.assertEqual(profile["rating_summary"]["freelancer_count"], 1)
        self.assertEqual(profile["viewer"]["already_reviewed_freelancer"], True)

        self.db.save_freelancer(self.client["id"], self.freelancer["id"])
        saved = self.db.list_saved_freelancers(self.client["id"])
        self.assertEqual(saved[0]["id"], self.freelancer["id"])
        self.assertTrue(saved[0]["saved"])
        self.db.unsave_freelancer(self.client["id"], self.freelancer["id"])
        self.assertEqual(self.db.list_saved_freelancers(self.client["id"]), [])


if __name__ == "__main__":
    unittest.main()