# QuestionHour

*Prashna* (question) + *Setu* (bridge): a bridge between previous-year questions and your exam.
One repo, one deployable: a Node/Express API that also serves the built React app.

```
apps/api      Express 5 + Neon PostgreSQL (or local node:sqlite). migrations/, src/app.js (routes), scripts/import.mjs
apps/web      React 18 + Vite + TypeScript. Question rendering lives in src/lib/QView.tsx
tools/        qstruct.py - parser that turned flat PDF text into match/statement structure
legacy/       the old static site (data source for the importer, kept for reference)
```

## Run it
Needs Node >= 22.13.
```bash
npm install
npm run db:import      # imports legacy/ question data; safe to re-run
npm run dev            # API :3000 + Vite :5173 (proxies /api)
# production-style, single process:
npm run build && npm start        # http://localhost:3000
npm test                          # API + importer tests
```

### Use Neon
Copy `.env.example` to `.env` and set `DATABASE_URL` to Neon's pooled connection string and `DATABASE_URL_UNPOOLED` to its direct connection string.
The API uses the pooled URL for queries and the direct URL for migrations. It uses local SQLite when neither PostgreSQL URL is set.
Run `npm run db:migrate` to create the Neon schema, then `npm run db:import` to load the legacy question bank.
Keep `.env` private and rotate any database password that has been committed or shared.
The importer seeds question-bank data; existing SQLite accounts and study progress are not copied automatically.

## Data
`subjects, topics, questions (kind + payload JSON), question_sources (board/stage/year), users, attempts, notes, bookmarks`.
The six legacy datasets held 26,934 records; the importer de-duplicates by content hash into 22,709 unique questions and
keeps every exam appearance in `question_sources`. 202 questions are flagged `corrupt` (PDF font damage); 50 are
`needs_review` (source papers disagree on the answer); about 270 have no official answer.

## API
```
GET  /api/subjects                          GET  /api/subjects/:slug/topics
GET  /api/questions?subject&topic&kind&year&board&search&status=unattempted|wrong|bookmarked&seed&limit&offset
GET  /api/questions/:id                     POST /api/attempts {questionId, selected, timeMs}
GET  /api/stats                             GET/PUT /api/notes/:id
PUT/DELETE /api/bookmarks/:id
GET/PUT /api/profile                        GET /api/profile/summary?tz=   (solved, level, badges, skills)
GET  /api/profile/activity?tz=              GET /api/profile/recent?tab=attempts|wrong|bookmarks|notes
```

## Accounts and sign-in
Sign up and log in with an **email or an Indian mobile number** plus a password (8+ characters, a letter and a number), or with **Google**.
- Passwords are hashed with scrypt; sessions are random tokens stored hashed, in an HttpOnly, SameSite=Lax cookie (30 days with "Keep me signed in", otherwise 24 hours). Five wrong passwords lock an identifier for 15 minutes.
- Email gets a 6-digit verification code and password reset by code. **Mobile numbers work for sign-up and login, but SMS codes are not built**, so mobile accounts stay unverified and cannot reset by mobile (use Google or add an email).
- Without `SMTP_URL`, codes are printed in the server log and shown in the browser in development. Set `SMTP_URL` and `NODE_ENV=production` for real mail.
- Google: set `GOOGLE_CLIENT_ID` (see `.env.example`). Until then the button is shown disabled. If a Google email matches an account whose email was never verified, that account's password and sessions are removed so only the Google owner can sign in.
- The **first account to sign up adopts the progress already in the database** (the old single-user data); later accounts start empty.
```
POST /api/auth/signup {name, identifier, password, acceptTerms}    POST /api/auth/login {identifier, password, remember}
POST /api/auth/google {credential}      POST /api/auth/logout      GET /api/auth/me      GET /api/auth/config
POST /api/auth/verify {code}            POST /api/auth/resend      POST /api/auth/forgot {identifier}      POST /api/auth/reset {identifier, code, password}
```
Every other `/api` route needs a logged-in session and only ever touches that user's data.

## Look and feel
Left sidebar on desktop, bottom tab bar on phones, **light by default** with a dark theme (switch in the sidebar or Profile).
Exam mode hides the sidebar for focus. Design tokens live in `apps/web/src/theme.css`.

## Dashboard (/) - the home page
Greeting, subject filter, streak, resume banner, four quick-action cards, 7-day Daily Output chart, "Focus next" (weakest topics),
solved / accuracy / answered-today cards and recent activity. The sidebar shows a countdown to the exam date set in Profile.

## Practice hub details
Resume banner for a quiz in progress, Take Quiz, Smart Quiz, Personal Mistakes Notebook, Bookmarks and Memory Heatmap.
- **Take Quiz** (`/quiz/new`): pick subjects, topics, length (10-50), type and mode. Unattempted and previously-wrong questions are drawn first, then ones you already got right.
  - *Practice*: feedback and explanation after each answer, no timer.
  - *Exam*: timed at 72 s per question, full screen, answers hidden and changeable until Submit (or time-out, which submits automatically), then graded with a full review. Marks are 2 per correct answer; optional negative marking deducts 0.66 per wrong answer.
  - Finishing or submitting records unanswered questions as skipped.
- **Smart Quiz**: built from your notebook, most-missed questions first. Locked until something is in the notebook.
- **Notebook** (`/notebook`): latest answer wrong, or skipped and not answered since. A later correct answer removes the question.
- **Memory Heatmap** (`/heatmap`): topic tiles by latest-attempt accuracy (strong >=75%, average 50-74%, weak <50%, "just started" under 3 answered); dashed edge = untouched for 3+ weeks. Click a tile to quiz that topic.
Only one quiz can be in progress; starting another asks before replacing it.

```
GET /api/home?subject&tz           GET /api/quizzes/preview?subjects&topics&kind
POST /api/quizzes {mode,negative,...}   POST /api/quizzes/smart        GET /api/quizzes/active
GET /api/quizzes/:id              PUT /api/quizzes/:id/answer    POST /api/quizzes/:id/finish    DELETE /api/quizzes/:id
GET /api/notebook?reason=wrong|skipped&subject&limit&offset      GET /api/heatmap
```

## Question Paper (/paper)
Builds a printable paper of questions and options only (no answers, no source tags) in two A4 columns. Choose subjects, topics
inside each subject, the number of questions (5-200), type, and how to pick (random, unattempted first, or
your mistakes only). Topics ticked in one subject narrow only that subject. Questions are shared evenly between the chosen topics
(or subjects); a topic that runs short hands its share to the others. Only questions with an official answer and no
corruption are used. It is read-only: no quiz session or attempt is created, so a quiz in progress is untouched.
**Download PDF** opens the browser's print dialog; choose "Save as PDF" (Chrome / Edge give the best two-column result).

```
GET /api/papers/preview?subjects&topics&kind&pick   -> { available }
POST /api/papers {subjects,topics,kind,size,pick}   -> { title, requested, total, questions[] }
```
The response never contains answers, accepted answers, explanations or notes; the server strips them before sending.

## Profile page (/profile)
LeetCode-style: avatar, bio, links and tags (editable), level, solved ring with per-subject tiles, badges, a one-year
activity heatmap with streaks (computed in your local timezone), study stats, skills (Strong / Developing / Needs work
by topic accuracy) and tabs for recent attempts, to-revise, bookmarks and notes.
Not included: followers/following and global rank - those need other users and arrive with auth and the forum.

## Known gaps / next steps
1. Not built yet: SMS codes for mobile numbers, linking Google from Profile, changing password while logged in, in-memory login throttle is per-process (move to the database if you run several servers).
2. SQLite now, PostgreSQL later: SQL is portable; swap `src/db.js` for `pg` and adapt `INSERT OR IGNORE` / `ON CONFLICT`.
3. Topic names are messy (inherited from PDF headings). A curated syllabus taxonomy is still needed.
4. 202 corrupted questions need re-extraction from the PDFs.
5. The Dockerfile is written but was not built in the sandbox.
