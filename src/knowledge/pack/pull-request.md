---
title: Writing pull request descriptions
---
Reviewers read the description first. Tell them what changed, why, and how to check it.

## A template
- What: one or two sentences on the change.
- Why: the problem, or the ticket it solves.
- How to test: the steps, or "covered by the new unit tests".
- Notes: risks, follow-ups, things you are unsure about.

## Phrases
- "This PR adds retry logic to the payment client."
- "It fixes a race condition that caused duplicate orders (see #482)."
- "This doesn't change behaviour; it only moves the code into its own module."
- "I'm not sure about the naming here. Happy to hear suggestions."
- "Follow-up: I'll remove the old endpoint in a separate PR."
- "Please focus on the error handling; the rest is mostly mechanical."

## Titles
Start with a verb in the imperative: "Add retry to payment client", "Fix duplicate orders on timeout". Not "Added..." or "Fixing...".

## Common mistakes
- "This PR is for fix the bug" should be "This PR fixes the bug" or "This PR is to fix the bug".
- Do not say "make attention". Say "pay attention to" or "please look closely at".
- "Ready for review" and "ready to review" are both fine.

Related: [[Writing code review comments]], [[Giving a stand-up update]].
