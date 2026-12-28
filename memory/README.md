# Private memory

The repository defines how memory should work; it is not a live database, and this directory is intentionally ignored except for this README.

## Sources of truth

| Data | Preferred source |
| --- | --- |
| User preferences | Most recent explicit user confirmation, in an approved private profile |
| Course requirements and deadlines | Current official syllabus/LMS or instructor announcement; flag conflicts |
| Calendar events | Authorized calendar, then user-confirmed manual events |
| Task progress | User's current approved task tracker |
| Resume/experience | Current user-provided resume and explicitly confirmed experience |
| Internship posting | Original employer posting or authorized listing, checked date noted |
| Learning progress | User-confirmed self-assessment or evidence from practice/review |

Do not silently overwrite discrepant records; compare recency and authority, resolve obvious updates, and ask when the choice matters. Unverified inferences must remain labeled. Never keep speculative health, identity, or other sensitive inferences.

## Record conventions

Use one stable ID per record, date/time with timezone or date-only when appropriate, a source reference, last verified date, status, and notes where useful. Distinguish unknown values from empty or zero values. Templates are in ../templates/.

- A course record links to its syllabus and current term.
- A task links to a course or opportunity when relevant; keep due date separate from preferred work date.
- An internship record distinguishes the employer's published deadline from personal target date and actual application status.
- Record a study session or concept assessment only when there is a useful learning outcome.

## Storage and synchronization

For initial use, keep private working records under a local ignored directory, in the user's approved ChatGPT project context, or in a private connected tracker chosen by the user. Avoid duplicating course files, emails or entire resumes. Use authorized source links where possible.

These stores do not automatically synchronize. Before a write, identify the canonical record and authorized destination. Preserve provenance, use the current version when possible, and mark conflicts instead of overwriting. If there is no writable store, return a proposed update instead of claiming persistence.

The standalone app uses owner-scoped D1 records after deployment and an ignored SQLite file in the loopback preview. It uses version checks for edits and removals and preserves source references on import. Shared memory across the two runtimes is unconfigured. Keep private records out of Git and credentials in the host secret store. Delete or archive stale data only with clear intent. Git ignore provides no deletion or access control.

Pearl's website has an owner-scoped personal memory list. Save an intentional note on the memory page or start a general or career chat message with “remember that” or “remember:”. Pearl uses up to eight notes, ranking word matches first and recent notes second. Coursework and calendar requests keep their existing context rules. The memory page supports editing and removal. Forgetting a note removes it from future memory lookups. Any corresponding chat continues to follow the chat's own retention controls. Local and hosted memory are separate.

In general and career chats, Pearl can suggest one short quote from the user's current message about a lasting preference, goal, or background detail. Suggestion checks use the current message and selected notes through the configured AI model. Suggestions stay in the chat interface until acted on. Only choosing **save memory** adds the quote to saved memory.
