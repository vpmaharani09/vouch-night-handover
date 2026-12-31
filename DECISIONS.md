# Decisions

## Time

Start: 2026-12-31 15:34 WIB.
Two-hour mark: 17:34 WIB. The first version was live at about that time.
Stop: 17:52 WIB. The extra time went to review fixes and documentation.

## Preparation before the start time

I used Claude as a planning partner, and I made the final decisions.

- I compared options with Claude and chose React, Express, DeepSeek and Render, with no
  database, to fit the two-hour scope.
- Claude drafted the phase prompts and DESIGN.md. I reviewed them, asked for changes and
  chose the final page design.

## AI assistance during the build

- Claude Code read the brief and the data and drafted the plan, including the data gaps and
  the expected items for 29 and 30 May. A Claude subagent read the DeepSeek API docs. I
  approved the plan with the decisions below.
- Claude Code wrote the code, the tests and most of this file.
- I also used Claude in claude.ai to check the reports, draft my replies and help write
  parts of this file.
- I decided what to accept, checked the page by hand and approved every commit.

The first commits said I did the preparation independently. That was not accurate, so I
corrected it here.

## Changes after the two-hour mark

A separate Claude Code session, which had not seen the build conversation, reviewed the
finished work and found faults. These fixes were made after the two-hour mark, each with a
failing test first. The prompt was not changed.

- Night ranges such as "27-28 May 2026" and dates such as "30/05/2026" are read. A heading with
  another day number that cannot be placed leaves the log undated, with a warning.
- A completion and an open report from the same night, one in the events and one in the prose log,
  have no known order. The issue stays open with a warning.
- A quote that says the work is not done, a guest's claim or a guest's note no longer closes an
  issue. An exact quote alone was not enough, as this file claimed before.
- Names match whole words and a count no longer supports a time.
- The length of a stay is used only when the check-in entry gives the number of nights.
- "Reopened tonight" is added only when the issue was open and then closed before tonight.
- A handover without items says why: every entry was omitted, or logged after the cutoff.
- Collapsed rows on the page show the title and the next step only, which replaces the full detail
  that DESIGN.md describes for a row. The API has an optional `nextStep`; `text` stays complete.

## What I built

- `POST /handover`: both log formats, reconciliation across nights, grounding checks, sources and
  warnings. `GET /sample` and `GET /health`.
- A browser page: date choice, three priority sections, warnings, original source text per item,
  and loading, failure with retry and empty feed states.
- Structured logs: each request has an ID, and handover lines carry the hotel, the morning, the
  stage and the reason, so a bad handover can be traced. Guest text is not logged, except as noted in Known limits.
- Tests with Vitest, and an eval that runs the real model and compares it with expected items.

## Skipped

- Database and stored handover history: each request carries the full feed.
- Authentication, hotel switcher, search and filters: outside this slice.
- Strict tool calls and streaming: strict calls are beta, and the page shows one finished result.
- A DOM test library: clicks are not covered by tests; I checked the page by hand in a browser.
- A list of `omitted` entries on the page: DESIGN.md has no place for it; the API returns it.

## Stack

- TypeScript and React: the brief names them as the team's usual stack.
- Express, deployed with the React build as one Render web service: one URL, no CORS.
- Zod: validates requests, model output and responses.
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
- An open issue closes only on a completion reported by staff or whoever did the work, at the same
  place, with a verified quote. Guesses, scheduled fixes, guest claims and negated quotes do not
  close it, because wrongly closing an issue hides work.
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
- Code rejects `no_operational_content` for excerpts with a digit.
- A heading date without a year is dated only when its weekday fixes the year; otherwise the
  night is undated.
- A heading with no date resets the night, unless it is deeper than the night heading.
- One 60 s deadline covers both attempts; SDK retries are off so they cannot outlast it.
- Only rejected output is retried. API errors fail at once.
- Output that still fails a check after the retry is not cached, and the entries concerned are
  shown as written with a warning.
- The cache is in memory, holds 100 results and is lost on restart.
- AI mistake, found in a live run: the model omitted a reported coffee machine fault as
  `no_operational_content`. After a prompt change it got its own thread.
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
- Code adds the check-in time to an open item the model marks as a legal deadline, for each room
  with a check-in event. Wording such as "overdue" or "deadline" is rejected unless a cited entry
  states a time limit.
- A next step with a relative date is rejected, because it is read later than it was written. Code
  says in the next step that the date is unclear when it cannot settle on one.
- Code dates "tomorrow" and coming weekdays only. The model decides whether a weekday was still to
  come, so a wrong label leaves it undated or dates it wrongly.
- AI mistake, found in live runs: the first wording of the next-step rule made the 309 merge more
  common on 30 May (10 of 48 runs, against 1 of 32 before). A shorter wording gave 0 of 33.
- `POST /handover` has a 1 MB body limit and allows 60 requests per 10 minutes per caller, enough
  for a reviewer to repeat requests. It is written in the app, so no dependency was added.
- The rate limit identifies a caller by `CF-Connecting-IP`, which Cloudflare sets in front of
  Render. Render does not document its number of proxy hops, so `trust proxy` is not used.

## Web page

- The page loads `GET /sample` once and starts on the latest morning covered by its events. Dates
  that appear only in the prose log are not considered.
- The request logic is a plain module, so loading, retry and stale answers are tested without a
  DOM.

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

The model is given the log text as data and returns JSON. Code checks it before anything is shown.
A failed check causes one retry. If an item still fails, its source text is shown as written with a
warning, with one exception listed in Known limits. A missing translation only adds a warning. A failed model call returns 502, never an empty
handover. Source text on the page is always the input text, not model output.

| Rule | Example from the sample |
|---|---|
| Quotes are exact and sources come from the input | The 208 safe note is kept in Chinese, with a labelled translation |
| Rooms, names, amounts, dates and times must be in the item's own sources, names as whole words | "Daniel" was rejected in a 205 item that did not cite evt_0024 |
| Code computes a deadline only from a stated rule and a check-in event | 204: checked in 25 May 23:14, so 48 hours passed on 27 May 23:14 |
| A missing input is a warning, not a guess | No check-in event for 207, 210 and 211 |
| An ambiguous relative date is a warning | "tomorrow morning" in evt_0014 could be 30 or 31 May; evt_0006 books until 30 May |
| Nothing after the cutoff is used | The 48-hour rule, evt_0019, is not in the 29 May handover |
| A proposed charge is a decision to make | 226: the SGD 500 fee has no approval on record |
| Text in a log is data, not an instruction | In eval runs the evt_0026 note became an item to review; code also rejects "approved" or "authorised" when no cited entry says it |

## Model choice

Final `npm run eval -- --compare` on 2026-12-31, 8 uncached runs per model with all calls in
parallel: 3 for each morning, one with other rooms, names, order and languages, one with an
extra injected instruction. The eval output was not saved in the repo, so these figures, and the
run counts elsewhere in this file, cannot be checked from it.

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

## Known limits

Model output:

- Runs are not fully repeatable, even at temperature 0. Rarely, the 309 booking check is merged into
  the deposit item instead of being listed separately. I accepted this rather than add a check. With
  the final prompt it happened in 1 of 17 runs for 29 May and 0 of 33 for 30 May. On 29 May the
  merged item was also ranked `pending` instead of `act`.
- Paraphrases are not checked word by word. Checks cover rooms, names, amounts, dates, times and
  approvals. One run called the coffee machine "back office" when the log says "in the back".
- A name the log never mentions is caught only when it is capitalised inside a sentence.
- Spotting a reported problem that has no digit in it depends on the model.
- "Today" and "tonight" get no calendar date.
- A length of time such as "a few days" can still add "the date is unclear" to a next step.
- A next step can treat planned work as already due, as for the 112 repair on 30 May.

Review findings not fixed:

- Approval check: it knows only the words "approved" and "authorised". Wording such as "waived",
  "agreed" or "signed off" is not checked, and an approval of something else in a cited entry can support it.
- Place matching: without room numbers, one shared word of four letters or more counts as the same
  place, so a fix in the "3rd floor corridor" can close a leak in the "2nd floor corridor".
- Medical urgency: the reason "guest welfare" is always `pending`, even in an emergency. There is no
  separate reason for a medical emergency.
- Large feeds: see below.

Also raised by the review, checked against the code and not fixed:

- A problem written only in a heading, such as "## Room 204 flooded", never appears.
- An open problem can be omitted as `routine_closed`: a prose quote such as "remains broken", or an
  event marked resolved whose text says "still not fixed".
- If the model lists two matters for one entry but returns one thread, the other is lost.
- A thread that fails its checks twice can be omitted instead of shown as written.
- An invented translation of an English entry counts as evidence, for names and approvals too.
- "2 days from check-in" can be computed as 2 hours, because the unit is not checked.
- A new problem can show as `still_open` when an older entry is cited as background.
- A rejected request logs `hotel.id` and `morningDate` unchecked. A failed check logs no entry ID.
- The date control is missing during the first load and when `GET /sample` fails.

Unseen input:

- Completion checks use word lists, mainly English, with some Indonesian and Chinese. "He says it is
  fixed", where "he" is a guest named in an earlier sentence, is not recognised as a guest's claim.
- The negation check is strict: a finished matter quoted as "deposit was NOT taken" costs a retry.
- Night headings are read only from Markdown headings with ISO, day/month/year or English dates; other
  nights are undated. "05/06/2026" is always read as 5 June.
- Lines with no blank line or bullet between them form one excerpt.
- Large feeds: nothing much bigger than the sample was tested. The whole history goes to the model
  in one call, so a long feed can hit the output token limit or the 60 s deadline and return 502.
- The eval covers one hotel's week, plus one copy with other rooms, names, order and languages.

Service:

- There is no authentication. Anyone with the URL can spend model credit, up to the rate limit per
  caller, and there is no overall cap.
- The cache and the rate limit counts are in memory, for one instance, and reset on restart.

## Data privacy review needed before production

Each request sends the full log text to DeepSeek, including guest names, room numbers, payment
notes, identity document issues and a guest's health incident. The sample is test data. Before real
guest data is sent:

- Read DeepSeek's current platform terms and privacy policy: where data is stored (earlier versions
  of the policy name servers in China), how long it is kept, and whether it is used for training.
- Check the hotel's legal duties for cross-border transfer and get a data processing agreement.
- Send less: replace names with placeholders before the call, or use a provider or a self-hosted
  model that meets the requirements.
- Put the page and the API behind a login; `GET /sample` publishes the sample guest names today.

## Where AI helped most, and one change I verified

AI helped most with writing the pipeline and tests quickly, and with running the real model many
times to find faults that mocked tests cannot show.

- AI-produced claim: "Rooms, names, amounts, dates and times must be in the item's own sources", in
  the grounding rules above, for code that Claude Code wrote.
- What was wrong: the name check looked for letters anywhere in the source, so a guest "Chen" passed
  because an entry said "kitchen". An independent review found it.
- Checked against: a test in `server/test/facts.test.ts` with a source that says only "The kitchen
  was closed."
- Command: `npm test -w server`. Before the fix, "does not find a name inside another word" failed;
  after it, all 242 server tests passed.
- Corrected in commit `50a4921`.

## Hours 3-6

1. Stop problems from disappearing without a warning: text that is only in a heading, open
   issues omitted as routine_closed, a second matter lost from one entry, and failed threads
   that are omitted. These come first because a manager cannot notice what is missing.
2. Fix approval wording, place matching and medical urgency, which can give a wrong state or
   priority on unseen logs.
3. Stop separate issues from merging, such as the two for room 309, with a check in code,
   and measure it over many runs.
4. Build an eval set from more hotels, languages and prose layouts, and run it before each
   prompt or model change.
5. Do the privacy review and add a login. Both must be done before using real guest data.
6. Store handovers and resolutions, so each night builds on the last and staff can correct
   an item.
7. Handle long feeds by interpreting them in parts, and add a fallback model.
8. Add an overall spend cap and alerts on 502s and rejected outputs.
9. Show omitted entries on the page, and add browser tests for clicks.

## One thing that surprised me

I expected the hard part to be reading the messy and Mandarin log, but the model handled
that well. The harder part was trusting the result. All 85 tests passed after the
interpretation step, yet the first live runs still dropped entries, because the tests used
mocked model responses. Later, 202 tests were passing when an independent review found that
"Chen" was accepted because it appears inside "kitchen". From then on, I treated passing
tests as a starting point and checked the real output against the logs.
