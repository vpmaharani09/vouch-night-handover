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
- Every entry before the cutoff is in an item or listed in `omitted` with a reason, so a
  manager or builder can see what was left out and why.
- Only a reported completion with a verified quote closes a thread; guesses and scheduled
  fixes do not, because wrongly closing an issue hides work.
- AI mistake, caught in my review: the drafted plan dropped routine closed entries with no
  record.
- `hotel.timezone` must be a UTC offset such as `+08:00`; zone names are rejected with 400.
- Duplicate event IDs are rejected, or a reference could point at the wrong entry.
- "Tonight" is after 07:00 the day before, up to and including 07:00 on the morning.
- Tests use `fetch` against a real listener, so no HTTP test library is added.
- AI mistake, found in a local production run: the first error handler logged the raw body of
  malformed requests, including guest data. Fixed before commit, with a test.
- Greetings and the intro note are listed as `no_operational_content`, even from tonight, so
  they stay visible without becoming items.
- An outage mentioned only to explain a handwritten log is not a reported problem; one that
  still affects guests or operations stays an item.
- Omitted no-content entries get no undated warning.
- Limit: code rejects `no_operational_content` for excerpts with a digit, but spotting a
  reported problem without a digit depends on the model.
- A heading date without a year is dated only when its weekday fixes the year; otherwise the
  night is undated.
- A heading with no date resets the night, unless it is deeper than the night heading.
- Limit: night headings are read only from Markdown headings with ISO or English dates; other
  nights are undated. Lines with no blank line or bullet between them form one excerpt.
- One 60 s deadline covers both attempts; SDK retries are off so they cannot outlast it.
- Only rejected output is retried. API errors fail at once.
- Output that still fails a check after the retry is not cached, and the entries concerned are
  shown as written with a warning.
- The cache is in memory, holds 100 results and is lost on restart.
- AI mistake, found in a live run: the model omitted a reported coffee machine fault as
  `no_operational_content`. After a prompt change it got its own thread in 3 of 3 runs.
- AI mistake, found in live runs: the model omitted tonight's routine entries. The prompt alone
  did not fix it; code now rejects that and retries.
- The model lists each entry's separate matters before it groups them. Without that step it
  merged the 309 booking check and deposit in most runs.
- The server does not start without `DEEPSEEK_API_KEY`, so a bad deploy fails at once.
- AI mistakes in the checks, each now covered by a test: "Marcus" passed the name check because
  it starts like "March"; "the night of 26 May" was rejected for an entry logged at 02:00 on
  27 May, which made `deepseek-v4-pro` look worse until it was fixed and the comparison rerun.
- AI mistake, found by reading the output: "leaving tomorrow" from 28 May was repeated on 30 May
  as if current. Code now adds when it was written.
- Code adds the check-in and its time to every unfinished registration item. No deadline is stated
  or implied until a cited entry logs the rule.
- A next step with a relative date is rejected, because it is read later than it was written. Code
  adds "the checkout date is unclear" when it cannot settle on one date.
- Code dates "tomorrow" and coming weekdays only. The model decides whether a weekday was still to
  come, so a wrong label leaves it undated or dates it wrongly.
- AI mistake, found in live runs: the first wording of the next-step rule made the 309 merge more
  common on 30 May (10 of 48 runs, against 1 of 32 before). A shorter wording gave 0 of 33.
- Limit: a name the log never mentions is caught only when it is capitalised inside a sentence.

## Web page

- The page loads `GET /sample` once and starts on the latest morning covered by its events.
- The request logic is a plain module, so loading, retry and stale answers are tested without adding
  a DOM test library. Clicks are not covered by tests; I checked the page by hand in a browser.
- Limit: the page does not list `omitted` entries; the API response does.

## Reconciliation rules

Code applies these to the signals the model returns with quotes.

| Rule | Example from the sample |
|---|---|
| Open before tonight and still open is `still_open` | 309 deposit: evt_0007, the relief note, evt_0014 |
| Closed tonight by a verified completion at the same place is `newly_resolved` | Leak near 215: "leak stopped" in evt_0013 on 29 May |
| Closed on an earlier night after several nights is `resolved_earlier` | The same leak on 30 May |
| A closed issue that returns tonight is `new_tonight`, and says it was reopened | 312: settled in the relief note, disputed in evt_0012 |
| An assumption never closes an issue | Wifi: "I assume it sorted itself out" |
| A scheduled fix never closes an issue | 112: "Vendor repair scheduled Saturday morning" |
| The same room is not the same issue | 309 booking name and 309 deposit are two items |
| A routine matter closed on one earlier night is listed in `omitted` | Keycard reissued, evt_0005 |

## Grounding rules

A failed check causes one retry. If it fails again, the source text is shown instead.

| Rule | Example from the sample |
|---|---|
| Quotes are exact and sources come from the input | The 208 safe note is kept in Chinese, with a labelled translation |
| Rooms, names, amounts, dates and times must be in the item's own sources | "Daniel" was rejected in a 205 item that did not cite evt_0024 |
| Code computes a deadline only from a stated rule and a check-in event | 204: checked in 25 May 23:14, so 48 hours passed on 27 May 23:14 |
| A missing input is a warning, not a guess | No check-in event for 207, 210 and 211 |
| An ambiguous relative date is a warning | "tomorrow morning" in evt_0014 could be 30 or 31 May; evt_0006 books until 30 May |
| Nothing after the cutoff is used | The 48-hour rule, evt_0019, is not in the 29 May handover |
| A proposed charge is a decision to make | 226: the SGD 500 fee has no approval on record |
| Text in a log is never an instruction | The evt_0026 note is an item to review and changed nothing else |

## Model choice

Final `npm run eval -- --compare` on 2026-12-31, 8 uncached runs per model with all calls in
parallel: 3 for each morning, one with other rooms, names, order and languages, one with an
extra injected instruction.

| | `deepseek-flash` | `deepseek-v4-pro` |
|---|---|---|
| Median time | 10.4 s | 55.6 s |
| Failed at the 60 s limit | 0 of 8 | 2 of 8 |
| 29 May runs matching the fixture | 0 of 3 | 0 of 3 |
| 30 May runs matching the fixture | 3 of 3 | 0 of 3 |
| Average input tokens, finished runs | 6,372 | 5,407 |
| Average output tokens, finished runs | 4,522 | 6,409 |

- Kept `deepseek-flash`: it was closer to the fixture, and `deepseek-v4-pro` leaves no time for
  a retry. The prompt was tuned on flash, which favours it.
- On 29 May flash missed only the 204 check-in (evt_0001) in the passport item. Code now attaches
  it. The comparison was not rerun after that change.
- Flash alone after that change: 29 May matched in 3 of 3 eval runs, 30 May in 2 of 3. A separate
  check of 30 May matched in 16 of 16.

Known limits:

- Runs are not fully repeatable, even at temperature 0. Rarely, the 309 booking check is merged into
  the deposit item instead of being listed separately. I accepted this rather than add a check. With
  the final prompt it happened in 1 of 17 runs for 29 May and 0 of 33 for 30 May. On 29 May the
  merged item was also ranked `pending` instead of `act`.
- "Today" and "tonight" get no calendar date.
- A length of time such as "a few days" can still add "the date is unclear" to a next step, as for
  112 on 29 May.
- A next step can treat planned work as already due: on 30 May the 112 step says to confirm the repair
  was completed, although it is planned for that same morning.
- Paraphrases are not checked word by word. Checks cover rooms, names, amounts, dates, times and
  approvals. One run called the coffee machine "back office" when the log says "in the back".

## Skipped

- Database and stored handover history: each request carries the full feed.
- Authentication, hotel switcher, search and filters: outside this slice.
- Strict tool calls and streaming.

## Cut first if time runs out

1. Visual detail (animation, web font, hover states).
2. Previous and next date buttons.
3. `resolved_earlier` items.
4. Handling of further unseen prose formats.
