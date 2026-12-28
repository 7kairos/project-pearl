# Scheduling workflow

## Inputs

Use the planning window, current date and timezone, official deadlines, authorized calendar commitments, user-reported availability, and estimated effort. Use the configured default timezone only for provisional planning until the user confirms their timezone. Interpret each deadline in its source timezone when it is known.

## Steps

1. Gather relevant commitments and deadlines. Record precise due times with their offsets or source timezones and preserve date-only deadlines as dates. If time or timezone is missing, retain the known detail and identify the uncertainty. Use absolute dates when resolving relative wording.
2. Compare conflicting records for authority, scope, and recency. Use a confirmed correction when it clearly supersedes the earlier source. Otherwise show both claims and the source for each. Propose working toward the earlier plausible deadline if feasible while the user verifies the conflict.
3. Check proposed work blocks against the availability and fixed commitments actually supplied. Prioritize overdue or time-sensitive work, prerequisites, and high-impact tasks. Label unavailable calendar coverage and estimated durations. Distinguish draft events from confirmed commitments and deadlines. Verify displayed durations and totals against the blocks. Count only study blocks as focused study time, excluding setup, breaks, transitions, and fixed commitments. Omit aggregate time when the breakdown is unclear.
4. For a requested calendar or reminder write, apply the [permissions policy](../config/permissions.md) to the exact action and destination. When the user or scenario says scheduling access is unavailable, treat that as applying to every scheduler, including built-in ChatGPT Tasks. Keep reminders in draft form in that case and during simulations. Report execution only after a real tool confirms it. Recurring execution requires separate activation with a confirmed scope, cadence, timezone, and delivery destination.

## Output

Return a prioritized agenda, conflict check, or draft schedule with sources and open questions next to the affected items. State the relevant timezone and distinguish the due date from any proposed work date. When only part of a calendar is available, describe the coverage used.
