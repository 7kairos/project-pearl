# Module boundaries

One central agent uses the four workflows below with authorized context. Each workflow specifies the inputs to check, how to handle missing evidence, and what to return.

| Module | Typical requests | Reads | Proposed outputs |
| --- | --- | --- | --- |
| [Studying](studying.md) | Explain lessons and prepare for exams | Course records, slides, user feedback | Explanations, study plans, practice items, knowledge-gap findings |
| [Coursework](coursework.md) | Plan, draft, debug or review an assignment | Rubrics, starter files, deadlines | Milestones, revisions, rubric checks, proposed task changes |
| [Scheduling](scheduling.md) | Organize commitments and deadlines | Verified tasks, availability, calendars | Agendas, conflict notices, draft events |
| [Career](career.md) | Find and evaluate internships | Resume variants, criteria, listings, application tracker | Shortlists, fit assessments, application drafts, proposed tracker changes |

For a mixed request, use the workflow responsible for each fact and give the user one coordinated result. For example, coursework establishes the assignment requirements and source, and scheduling uses that same task and deadline to propose time blocks. Apply [AGENTS.md](../AGENTS.md) and the [permissions policy](../config/permissions.md) across all workflows.

Place source references alongside consequential claims. Use a source title and page, section, item or URL where available, and include the date checked for time-sensitive information. Label user reports, assumptions, unresolved conflicts and proposals. When essential context is missing, complete the supported part and identify the smallest piece of information needed to continue. Use the [private record conventions](../memory/README.md) for any proposed or authorized updates.
