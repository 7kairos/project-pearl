# Integrations

The service registry lists planned personal-account integrations. Each listed integration is disabled. A tool available in one ChatGPT conversation belongs to that runtime. The standalone app accepts manual JSON records and text supplied with a request. The optional Brave integration researches public company information selected in the cover-letter form.

## Onboarding order (proposed)

| Service | Initial purpose | Setup prerequisite / fallback |
| --- | --- | --- |
| Google Calendar | Verify classes, appointments, and deadlines | User selects calendar(s) and authorizes appropriate read access; manual calendar export if unavailable |
| Gmail | Relevant course announcements and recruiter messages | Authorized mailbox access plus user-defined search scope; forwarded or shared messages if unavailable |
| Google Drive | Read selected course materials | Selected authorized folders/files; user-uploaded files as fallback |
| Google Sheets | Read internship and task tracker | User selects tracker and identifies columns; private CSV/export if unavailable |
| University LMS | Authoritative assignments and course material | Identify institution/LMS and verify approved access method; syllabus or manually provided exports if unavailable |
| GitHub | Repository and project context | Authorize only chosen repositories; local checkout/ZIP as fallback |
| Handshake | Campus internship listings | Authorized account use, permitted user-provided listings or approved exports; no assumed API or scraping permission |
| LinkedIn | Job and professional context | Public or authorized access; user-provided listing URLs/text when programmatic access is not permitted |

Order is a recommendation, not a restriction. Connect a service earlier if it is needed.

## Connector contract

A later adapter should expose only verified capabilities and report source identity, retrieval time, pagination/completeness, and errors. It must:
1. show connection state and the account/resource scopes to the user;
2. separate read and write capability;
3. enforce the permissions policy before writes;
4. use stable record identifiers for updates and handle conflicts;
5. make sensitive content available only for the approved purpose;
6. report failures or revocations without pretending a successful read/write;
7. support disconnect and avoid leaking credentials or logging sensitive payloads.

Do not invent vendor APIs or imply official support. Verify provider features, authorization options and terms when implementing the adapter. Official consent/authorization is required; never ask the user to paste passwords, cookies, or access tokens into a conversation. No connection changes have been made in Phase 1.
