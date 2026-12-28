"""Validate Pearl's repository configuration without a network or AI API."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]


def read_json(relative_path):
    return json.loads((ROOT / relative_path).read_text(encoding="utf-8"))


class FoundationTests(unittest.TestCase):
    def test_required_files_exist(self):
        required = [
            "README.md", "AGENTS.md", ".gitignore",
            "config/pearl.json", "config/personality.md",
            "config/permissions.md", "config/profile.template.md",
            "config/chatgpt-project-instructions.md", "modules/README.md",
            "memory/README.md", "courses/README.md", "templates/README.md",
            "templates/course.md", "templates/task.json", "templates/opportunity.json",
            "integrations/README.md", "integrations/registry.json",
            "automations/README.md", "automations/routines.json",
            "docs/architecture.md", "docs/roadmap.md", "docs/phase-1-checklist.md",
            "docs/phase-2-evaluations.md",
        ]
        for relative_path in required:
            with self.subTest(path=relative_path):
                self.assertTrue((ROOT / relative_path).is_file())
                self.assertGreater((ROOT / relative_path).stat().st_size, 0)

    def test_user_selected_defaults(self):
        config = read_json("config/pearl.json")
        self.assertEqual(config["schema_version"], 1)
        self.assertEqual(config["name"], "Pearl")
        self.assertEqual(config["platform"], "hybrid")
        self.assertEqual(config["autonomy"], "proactive")
        self.assertEqual(config["communication_style"], "adaptive")
        self.assertEqual(
            set(config["modules"]), {"studying", "coursework", "scheduling", "career"}
        )
        self.assertEqual(config["timezone"], "America/Los_Angeles")
        ZoneInfo(config["timezone"])
        self.assertEqual(config["phase"], 5)
        self.assertEqual(config["runtimes"]["standalone_app"], "local_preview_cloudflare_ready")
        self.assertEqual(config["runtimes"]["chatgpt_project"], "manual_setup_per_project")
        self.assertEqual(config["memory"]["backend"], "standalone_d1_with_local_sqlite_preview")
        self.assertFalse(config["memory"]["sync_across_runtimes"])
        self.assertFalse(config["memory"]["private_records_in_git"])
        self.assertEqual(config["permissions"]["coursework_submission"], "prohibited")
        self.assertEqual(config["permissions"]["scheduled_tasks"], "explicit_activation")

    def test_configured_modules_have_workflow_guides(self):
        index = (ROOT / "modules/README.md").read_text(encoding="utf-8")
        for module in read_json("config/pearl.json")["modules"]:
            with self.subTest(module=module):
                guide = ROOT / "modules" / f"{module}.md"
                self.assertIn(f"]({guide.name})", index)
                self.assertTrue(guide.read_text(encoding="utf-8").strip())

    def test_integration_registry_disabled_and_complete(self):
        config = read_json("config/pearl.json")
        registry = read_json(config["integrations_registry"])
        services = registry["services"]
        expected = {
            "google_calendar", "gmail", "google_drive", "google_sheets",
            "university_lms", "github", "handshake", "linkedin",
        }
        self.assertEqual(registry["schema_version"], 1)
        self.assertEqual(len(services), len(expected))
        self.assertEqual({service["id"] for service in services}, expected)
        for service in services:
            with self.subTest(service=service["id"]):
                self.assertIs(service["enabled"], False)
                self.assertEqual(service["connection_status"], "not_configured")
                self.assertIn(service["priority"], {1, 2, 3})
                self.assertTrue(service["initial_capabilities"])
                self.assertIsInstance(service["later_confirmed_capabilities"], list)

    def test_automations_disabled_and_valid(self):
        config = read_json("config/pearl.json")
        registry = read_json(config["automations_registry"])
        routines = registry["routines"]
        days = {"MO", "TU", "WE", "TH", "FR", "SA", "SU"}
        self.assertEqual(registry["schema_version"], 1)
        self.assertEqual(registry["scheduler_backend"], "unconfigured")
        self.assertEqual(registry["timezone"], config["timezone"])
        self.assertEqual(len(routines), 3)
        self.assertEqual({r["id"] for r in routines}, {
            "daily_briefing", "deadline_review", "weekly_planning"
        })
        for routine in routines:
            with self.subTest(routine=routine["id"]):
                self.assertIs(routine["enabled"], False)
                schedule = routine["proposed_schedule"]
                self.assertTrue(schedule["days"])
                self.assertTrue(set(schedule["days"]) <= days)
                self.assertEqual(len(schedule["days"]), len(set(schedule["days"])))
                self.assertRegex(schedule["local_time"], r"^(?:[01]\d|2[0-3]):[0-5]\d$")
                self.assertTrue(routine["required_scope"])
                self.assertTrue(routine["output"])

    def test_record_templates_are_blank(self):
        task = read_json("templates/task.json")
        opportunity = read_json("templates/opportunity.json")
        for key in ("id", "title", "due_at", "due_date", "source_reference", "last_verified_at"):
            self.assertIsNone(task[key])
        self.assertEqual(task["status"], "not_started")
        for key in ("id", "employer", "role", "listing_url", "published_deadline_at",
                    "published_deadline_date", "personal_target_date", "applied_at"):
            self.assertIsNone(opportunity[key])
        self.assertEqual(opportunity["status"], "discovered")
        self.assertEqual(opportunity["eligibility"]["verified_requirements"], [])

    def test_documentation_internal_links_resolve(self):
        documents = [ROOT / "README.md", *(ROOT / "docs").glob("*.md"),
                     *(ROOT / "modules").glob("*.md")]
        for document in documents:
            content = document.read_text(encoding="utf-8")
            for link in re.findall(r"\[[^\]]+\]\(([^)]+)\)", content):
                path = link.split("#", 1)[0]
                if path and "://" not in path:
                    with self.subTest(document=document.relative_to(ROOT), link=link):
                        self.assertTrue((document.parent / path).exists())

    @unittest.skipUnless(shutil.which("git") and (ROOT / ".git").exists(),
                         "Git checkout not available (optional in ZIP)")
    def test_git_ignore_private_records(self):
        private_paths = [
            "private/sample.json", "memory/sample.json", "courses/term/test.md",
            "config/profile.local.md", "config/preferences.local.json",
            ".env", ".env.local", "token.json", "credentials.json", "example.pem"
        ]
        public_paths = [
            "memory/README.md", "courses/README.md", "config/profile.template.md",
            "config/pearl.json", ".env.example"
        ]
        for path in private_paths + public_paths:
            with self.subTest(path=path):
                result = subprocess.run(
                    ["git", "check-ignore", "--no-index", "-q", "--", path],
                    cwd=ROOT, check=False, capture_output=True,
                )
                self.assertEqual(result.returncode, 0 if path in private_paths else 1)


if __name__ == "__main__":
    unittest.main()
