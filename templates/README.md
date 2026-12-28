# Private record templates

These are blank formats, not live data or records. Copy them to an approved private location before filling them in.

- course.md: authoritative course context and study assessment.
- task.json: one task/deadline. Use the applicable due field (timestamp with offset, or date-only when the source has no specified time); do not manufacture a time. A work block is separate from a deadline.
- opportunity.json: one internship listing. Maintain source provenance, unknown eligibility, and actual status. Set applied_at only after verified submission by the user or authorized action.

Generate stable IDs in the chosen private store. Use ISO 8601 for dates and timestamps. Leave unknowns null or explicitly unknown; do not guess.

Task status choices: not_started, in_progress, blocked, completed, canceled.
Opportunity status choices: discovered, interested, preparing, applied, interviewing, offered, rejected, withdrawn, closed.

When updating records, preserve IDs and sources, and flag conflicts or missing permissions.
