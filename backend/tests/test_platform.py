"""End-to-end platform workflow tests (Phases 1-9, stdlib unittest, zero external deps)."""
import unittest

from app import ai_service, auth
from app.config import Settings
from app.database import Database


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
        self.db = Database(":memory:", seed_demo=False, settings=Settings(gemini_api_key="", database_path=":memory:", seed_demo_data=False))
        self.freelancer = self.db.create_user(name="Dev", email="dev@example.com", password="pw1", role="freelancer", preferred_lang="hi")
        self.client1 = self.db.create_user(name="Alice", email="alice@example.com", password="pw2", role="client", preferred_lang="en")
        self.client2 = self.db.create_user(name="Bob", email="bob@example.com", password="pw3", role="client", preferred_lang="es")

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
        proj = self.db.submit_change_request(proj["id"], self.client1["id"], "Add 2 extra pages for Loyalty and Blog")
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


if __name__ == "__main__":
    unittest.main()
