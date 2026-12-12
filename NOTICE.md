# Notices

## FSRS scheduler

`src/learning/fsrs.ts` implements the FSRS-6 memory model. The default parameters and update formulas are adapted from
[ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 5.2.3 (via the flashcards plugin of
[LearnHarness](https://github.com/amosblomqvist/learnharness)), licensed under the MIT License:

```
MIT License

Copyright (c) 2025 Open Spaced Repetition

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Study methods

The practice planner and the teaching/practice prompts take their ideas (one reasoning step at a time with a check after each,
retrieval from an inactive state, interleaving, recall → discrimination → composition, a hint ladder, retesting misses, reading
self-declared confidence) from the documented methodology of [LearnHarness](https://github.com/amosblomqvist/learnharness)
(AGPL-3.0). The code and the prompt wording here are original; no LearnHarness source is included.

## Built-in guides and quiz bank

The guides in `src/knowledge/pack/` and the questions in `src/knowledge/quizbank.ts` were written for this project and are
covered by its MIT license. They do not copy text from any other source.
