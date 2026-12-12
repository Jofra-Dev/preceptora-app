---
title: Incident updates and postmortems
---
During an incident people need short, factual, time-stamped updates. Afterwards, a postmortem explains what happened without blaming anyone.

## Status updates (during the incident)
- "We're investigating an issue with login. Some users may see errors."
- "We've identified the cause: an expired certificate. We're rolling out a fix."
- "The fix is deployed. We're monitoring the metrics."
- "The incident is resolved. All systems are operating normally."
- "Next update in 30 minutes."

Each update covers four things: the impact, what we know, what we are doing, and when the next update comes.

## Postmortem language
- Timeline: "At 14:02 an alert fired. At 14:10 the on-call engineer acknowledged it."
- Root cause: "The root cause was a config change that disabled retries."
- Impact: "About 4% of requests failed for 23 minutes."
- Blameless wording: "The deploy script didn't validate the config" instead of "Alex forgot to validate it".
- Action items: "We will add a pre-deploy check." Give each one an owner and a due date.

## Useful words
outage, degraded performance, mitigation, rollback, on-call, escalate, contain, recover, safeguards, lessons learned.

## Common mistakes
- Use the past simple for the timeline ("fired", "acknowledged") and the present perfect for the current state ("We've deployed the fix").
- "The system is down since 10:00" should be "The system has been down since 10:00".

Related: [[Explaining a bug]], [[Async writing: Slack and email]].
