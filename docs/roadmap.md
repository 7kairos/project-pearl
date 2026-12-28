# Pearl roadmap

## Phase 1 — Foundation
- Define central agent instructions, adaptive communication, proactive behavior, authority and privacy.
- Establish reusable versioned repository and ChatGPT project prompt.
- Define profile and private memory conventions.
- Register desired integrations and proposed routines as disabled.
- Validate foundation configuration and provide manual acceptance scenarios.

## Phase 2 — Workflows
- Use the [four workflow guides](../modules/README.md) for studying, coursework, scheduling and internship research.
- Run the [synthetic evaluations](phase-2-evaluations.md) for uncertainty, source references, academic integrity and action permissions.
- Pilot using one real course and a small authorized internship shortlist.
- Refine prompts based on the user's feedback.

## Phase 3 — Memory and integrations
- Choose canonical private data storage and record ownership.
- Authorize providers individually, beginning with Calendar/Gmail and a user-selected tracker where available.
- Verify the university LMS and job sources through permitted access methods.
- Define and test data/import interfaces, scoped writes, conflicts and revocation.

Implemented owner-scoped records, template JSON imports, and versioned edits. SQLite tests cover atomic imports, source fidelity, stale edits, and isolation. Live Calendar, Gmail, LMS and tracker access remain subject to provider consent and adapter implementation.

## Phase 4 — Proactive assistance
- Confirm briefing formats, timezone, cadence, delivery and quiet hours.
- Activate real scheduled tasks deliberately.
- Check accuracy, duplicate alerts, useful prioritization and user controls.

Implemented deterministic previews and optional delivery to the private inbox. Tests cover date-only deadlines, timezone handling, opt-in, duplicate prevention and pause. Cloudflare's live trigger and user opt-in are pending deployment.

## Phase 5 — Standalone application
- Confirm requirements and select framework, model API, hosting, authentication and database.
- Develop a private UI, server-side orchestration, authorized adapters and permission gate.
- Implement controlled shared memory and notification delivery.
- Test functionality, privacy, permissions, errors and usability before deployment.

Implemented a private Cloudflare Worker site with D1, Access and Workers AI, plus a loopback preview. Run the repository and app tests and the Worker dry build. The browser smoke test checked desktop and mobile layout, an import-to-briefing path, and the cover-letter form with a simulated reply. Live service checks are in the [deployment guide](cloudflare.md).

The hybrid architecture lets ChatGPT be useful earlier while avoiding duplicate development and false assumptions about shared data.
