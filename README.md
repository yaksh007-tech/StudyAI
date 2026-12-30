# StudyAI

An academic intelligence platform that brings the core study workflow into one
clean workspace: plan what to study, revise with flashcards, test yourself with
quizzes, focus with a Pomodoro timer, and condense long notes into a summary.

Everything runs in the browser — your data is saved in `localStorage` on your
own device. No account, no sign-up, no server-side database.

## Features

- **Dashboard** — live study stats computed from your own data: task progress,
  flashcard decks, quiz scores, and total focus time, with quick links into
  each tool.
- **Study Planner** — add tasks with subject, due date, and priority; mark
  them done; filter by all / active / done; overall and per-subject progress
  bars. Overdue tasks are flagged automatically.
- **Flashcards** — create decks and cards, study with a flip animation, and
  score each card as "Know" or "Don't know" to see your session accuracy.
  Shuffle and step through cards in any order. A sample deck is one click away.
- **Quiz Maker** — build your own multiple-choice questions (four options,
  correct answer, explanation), or load the built-in sample quiz. Take the
  quiz, get an instant score, and review every answer with its explanation.
  Attempt history is kept.
- **Pomodoro Timer** — classic 25/5 focus/break cycles with custom durations,
  a circular progress ring, an end-of-session chime, and a persistent session
  log with total focus minutes.
- **Notes Summarizer** — paste any notes and get an extractive summary
  (sentences ranked by term-frequency scoring, kept in original order), the
  key terms in the text, plus word count and reading time. Copy the summary
  with one click.

## Tech Stack

- HTML, CSS, and vanilla JavaScript (no framework, no build step)
- [GSAP](https://gsap.com/) + ScrollTrigger via CDN for tasteful entrance
  animations (the page works fully if the CDN is unavailable, and respects
  `prefers-reduced-motion`)
- Zero-dependency Node.js static server (`server.js`, built-in `http` only)
- `localStorage` for persistence

## Run Locally

Requires Node.js 18 or newer. No `npm install` needed — there are no
dependencies.

```bash
node server.js
# then open http://localhost:3000
```

Set a different port with `PORT=8080 node server.js`. A health check is
available at `/health` and returns `{"ok":true}`.

## Deploy on Render

This repo includes a `render.yaml` blueprint:

1. Push the project to GitHub.
2. In Render, choose **New → Blueprint** and connect the repository.
3. Render creates the free web service `studyai` (Node runtime, no build
   step, start command `node server.js`) and deploys it. Future pushes
   auto-deploy.

Alternatively, create a Web Service manually with build command left empty
and start command `node server.js`.

## Author

Barot Yaksh — [github.com/yaksh007-tech](https://github.com/yaksh007-tech)
