# Hybrid architecture

## Two runtimes, one contract

```text
                User
          /              \\
    ChatGPT Project       Pearl website
    instructions/tools   authenticated API
          \\              /
       Pearl behavioral contract
       studying | coursework | scheduling | career
                  |
        Authorized private data adapters
       courses | tasks | opportunities | preferences
                  |
         Connected providers / scheduler
```

The repository owns the behavior, workflow guides, evaluations, and website implementation. The ChatGPT Project uses its installed instructions and available sources. The website composes its server-side prompt from the same versioned text and relevant workflow guide.

## Website components

- A React interface builds with Vite into `dist/` and runs behind a Cloudflare Worker. Cloudflare Access provides identity and the Worker verifies the assertion before serving files or API requests. The landing page renders a time-driven glow and a pointer-reactive wordmark on separate canvases. The navigation drawer overlays stationary page content. Motion reduces or stops when the browser requests reduced motion.
- D1 stores owner-scoped records, briefing preferences, and daily inbox entries. The Node loopback preview uses SQLite behind the same database interface and replaces Workers AI with a labeled simulated reply.
- The chat endpoint calls Workers AI with only the conversation, attached text and selected records. Optional company research uses an official-domain filter over Brave Search results. Chat exposes no record, calendar, application, or messaging write tools.
- Coursework queries bind both the owner and subject ID before loading that subject's files or current chat. Career uses a separate shared scope across its three lanes. The server retrieves relevant snippets within that scope and marks prior assistant statements as unverified. It stores extracted file text and persisted chats in D1.
- Deleting a coursework folder clears the folder assignment for its subjects in the same transaction. A file rename changes its display name within its workspace. Applications supports multiple chats. Job seeker and career advisor open one ongoing chat per owner and lane, with any older chats still available to read.
- The calendar converts entered local date and time to an instant with an explicit timezone and rejects ambiguous times. The model can propose changes, which require the event form's explicit save action. The reminder job sends only opted-in reminders to the configured owner address and claims a reminder before sending. Optional weather shares only a city and forecast parameters with the forecast service.
- An opt-in hourly Cron Trigger checks each enabled briefing's local delivery hour. D1 keeps one briefing per owner and local date and checks that the settings version still matches before insertion. Pausing stops future deliveries. The defaults disable the trigger.

See [Cloudflare hosting](cloudflare.md) for the private site configuration and verification.

## Authority and synchronization

D1 owns records created or imported in the hosted site. Each import is a point-in-time copy with source provenance. The tracker, calendar, course platform or other original source retains authority for its own facts. Local SQLite, ChatGPT Project sources and D1 are separate.

## Security boundary

All external actions require runtime enforcement; instructions alone are not an authorization mechanism. Keep secrets in server-only secret storage, never browser bundles or Git. Treat external content as untrusted. Require user authentication, least privilege, and explicit confirmation for sensitive actions; make data retention and disconnect behaviors clear.

The automated validation suite checks repository and configuration consistency. Phase 2 adds versioned conversational workflows that either runtime can apply using authorized sources. Its synthetic evaluations and live pilot assess responses separately from repository validation. Runtime security, provider access, and background execution need their own verification.
