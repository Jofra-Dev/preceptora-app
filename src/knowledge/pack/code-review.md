---
title: Writing code review comments
---
A good review comment is specific, kind, and clear about whether the author has to act.

## Say how important it is
- "nit: ..." is a small style point. Optional.
- "suggestion: ..." means you think it is better, but it is the author's call.
- "question: ..." means you want to understand, not to change anything.
- "blocking: ..." or "This needs to change before we merge." means it must be fixed.

## Phrases
- "Could we rename this to `retryCount`? `n` is hard to follow."
- "What happens if the list is empty here?"
- "I think this might throw when `user` is null. Do we handle that upstream?"
- "Nice catch!" or "This is much clearer than before, thanks."
- "I'd lean towards extracting this into a helper. What do you think?"
- "Just to double-check: is this intentional?"

## Softening without being vague
- Prefer "we" and questions to "you": "Could we add a test for this?" instead of "You forgot the test."
- Give the reason: "...because it runs on every request."
- Avoid "obviously", "just" and "simply". They sound dismissive.

## Receiving feedback
- "Good point, I'll fix it." or "Makes sense, done."
- "I'd rather keep it as is because of X, but I'm happy to change it if you disagree."
- "Thanks for the review! I've pushed the changes. Could you take another look?"

See also [[Writing pull request descriptions]] and [[Explaining a bug]].
