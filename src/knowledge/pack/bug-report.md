---
title: Explaining a bug
---
A clear bug report lets someone reproduce the problem in two minutes.

## Structure
1. Summary: "Checkout fails with a 500 when the cart has more than 20 items."
2. Steps to reproduce: numbered, in the imperative ("Open", "Add", "Click").
3. Expected behaviour: "The order is created."
4. Actual behaviour: "The server returns a 500 and the user sees a blank page."
5. Environment: version, browser, OS, logs.

## Useful vocabulary
- It reproduces. / I can't reproduce it.
- intermittent, flaky, a regression, a workaround, root cause, a stack trace.
- It crashes, hangs or times out.
- "It started happening after the last deploy."
- "It only happens in production."
- "As a workaround, you can clear the cache."
- "I suspect it's a race condition between the two workers."
- "I haven't found the root cause yet, but it looks related to the cache layer."

## Describing what you tried
- "I tried rolling back to v2.3 and the problem went away, so it looks like a regression."
- "I ruled out the database because the queries are fast."

## Common mistakes
- Do not write "it doesn't work". Say what you did, what you expected, and what happened.
- "The bug occurs when..." is more precise than "The bug is happening when...".
- Finding a bug is not fixing it: "I found the bug" and "I fixed the bug" are different statements.

See [[Incident updates and postmortems]] and [[Writing code review comments]].
