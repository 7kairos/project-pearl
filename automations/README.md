# Recurring routines

The registry holds routine proposals. The standalone app implements daily briefing previews and optional delivery to its private inbox. Activate delivery only after configuring the Cloudflare trigger and opting in from the site's settings. Delivery uses saved Pearl records, a local delivery hour, and one snapshot per local day. See [the hosting guide](../docs/cloudflare.md) for setup.

Before activating a routine, confirm the timezone, time/days, source scope, private delivery destination, notification preferences and how to pause it. The sample times are suggestions, not user-approved times. Avoid redundant alerts; prioritize newly discovered or materially changed information.

Each routine should:
- read only its authorized sources within scope;
- identify missing sources or uncertain information;
- distinguish verified changes from recommendations;
- deliver privately without new external writes;
- avoid duplicate reminders where practical;
- allow the user to pause or change cadence.

If a source is unavailable, provide a partial briefing and name the gap. If the actual scheduler cannot be reached, do not claim that reminders are active. Calendar changes, recruiter outreach, and submissions are never implicitly authorized by routines. Keep scheduler identifiers separate from portable routine definitions.
