# Decisions

## Time

Start: 2026-12-31 15:40 WIB.

## Preparation before the start time

In my words:

- I reviewed the assessment brief and independently evaluated and selected the technology
  stack and overall implementation approach.
- I prepared the implementation phase plan and DESIGN.md, defining the requirements,
  architecture, technical direction, and development priorities.
- I reviewed the planned implementation steps and made the final decisions on scope and
  technical trade-offs.

AI assistance before the start time:

- Claude Code read the brief, DESIGN.md and the sample data, and drafted the list of data
  contradictions and gaps, the split between code and LLM, the expected items for 29 and
  30 May, the risks and the cut order. A Claude subagent read the DeepSeek API docs.
- I approved that plan with the decisions below.

## Stack

- TypeScript and React: the brief names them as the team's usual stack.
- Express, deployed with the React build as one Render web service: one URL, no CORS.
- Zod: one schema validates requests and LLM output.
- Pino: structured logs for debugging a bad handover.
- Vitest: runs TypeScript tests and shares the Vite toolchain.
- DeepSeek `deepseek-flash` through the `openai` package.
- npm workspaces for `server/` and `web/`: one install, no extra tooling.

## Decisions

- LLM output is JSON mode validated with Zod; strict tool calls are beta and need a
  different base URL.
- `reasoning_effort: "none"` and temperature 0; thinking mode ignores temperature.
- Code decides cutoff, state and priority; the LLM proposes grouping, wording and reasons.
- `GET /sample` serves `data/`; `POST /handover` uses only its request body.
- Undated prose is kept with a warning and never resolves another issue.
- I checked the expected priorities for 29 and 30 May against the data and kept them.
- Planned, not built: every entry before the cutoff will be in an item or listed in
  `omitted` with a reason, so a manager or builder can see what was left out and why.
- Planned, not built: only a reported completion with a verified quote will close a thread;
  guesses and scheduled fixes will not, because wrongly closing an issue hides work.
- AI mistake, caught in my review: the drafted plan dropped routine closed entries with no
  record.
- `hotel.timezone` must be a UTC offset such as `+08:00`; zone names are rejected with 400.
- Duplicate event IDs are rejected, or a reference could point at the wrong entry.
- "Tonight" is after 07:00 the day before, up to and including 07:00 on the morning.
- Tests use `fetch` against a real listener, so no HTTP test library is added.
- AI mistake, found in a local production run: the first error handler logged the raw body of
  malformed requests, including guest data. Fixed before commit, with a test.
- Planned, not built: greetings and the intro note will be listed as
  `no_operational_content`, even from tonight, so they stay visible without becoming items.
- An outage mentioned only to explain a handwritten log is not a reported problem; one that
  still affects guests or operations stays an item.
- Planned, not built: omitted no-content entries get no undated warning.
- Limit: code will reject `no_operational_content` for excerpts with a digit, but spotting a
  reported problem without a digit depends on the model.
- A heading date without a year is dated only when its weekday fixes the year; otherwise the
  night is undated.
- A heading with no date resets the night, unless it is deeper than the night heading.
- Limit: night headings are read only from Markdown headings with ISO or English dates; other
  nights are undated. Lines with no blank line or bullet between them form one excerpt.
- One 60 s deadline covers both attempts; SDK retries are off so they cannot outlast it.
- Only rejected output is retried. API errors fail at once.
- Output that still fails the ID or quote check is returned with the failures listed and is
  not cached. The fallback that shows those entries verbatim is planned, not built.
- The cache is in memory, holds 100 results and is lost on restart.
- AI mistake, found in a live run: the model omitted a reported coffee machine fault as
  `no_operational_content`. After a prompt change it got its own thread in 3 of 3 runs.
- AI mistake, found in live runs: the model omits tonight's routine entries and the check-in
  that the passport deadline depends on. The prompt did not fix it; code checks are needed.
- Known gap in live runs: the 309 booking check and deposit are often merged into one thread,
  and the unclear checkout date is not always flagged.

## Skipped

- Database and stored handover history: each request carries the full feed.
- Authentication, hotel switcher, search and filters: outside this slice.
- Strict tool calls and streaming.

## Cut first if time runs out

1. Visual detail (animation, web font, hover states).
2. Previous and next date buttons.
3. `resolved_earlier` items.
4. Handling of further unseen prose formats.
