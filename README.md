# Night-shift handover

Turns a hotel's night logs, structured events and free text, into an action-first handover for the
morning manager. Every item links to the original log text. A backend API and a small website, served
as one service.

- Website: https://vouch-night-handover.onrender.com
- API: `POST https://vouch-night-handover.onrender.com/handover`

The assessment is in [BRIEF.md](BRIEF.md); choices and limits are in [DECISIONS.md](DECISIONS.md).

## Try it

Run from the repository root. This sends the sample in `data/`:

```sh
node -e 'const fs=require("fs");const {hotel,events}=JSON.parse(fs.readFileSync("data/events.json"));process.stdout.write(JSON.stringify({hotel,events,proseText:fs.readFileSync("data/night-logs.md","utf8"),morningDate:"2026-05-30"}))' \
  | curl -sS -X POST https://vouch-night-handover.onrender.com/handover \
      -H 'content-type: application/json' --data-binary @-
```

Change `morningDate` to `2026-05-29` for the previous morning.

**Cold start:** on Render's free plan the service stops after 15 minutes without traffic, and the next
request takes about a minute. A new handover then takes about 10 to 20 seconds; a repeated request
is served from a cache.

## API

| Endpoint | Purpose |
|---|---|
| `POST /handover` | Body: `hotel`, `events`, `proseText`, `morningDate` |
| `GET /sample` | The files in `data/`, used by the website |
| `GET /health` | Health check |

Bad input returns `400`, a body over 1 MB `413`, more than 60 requests in 10 minutes `429`, and a
failed generation `502`. Every response has an `X-Request-Id` header that also appears in the logs.

## Run locally

Needs Node 24 and a DeepSeek API key.

```sh
npm install --include=dev
cp .env.example .env      # set DEEPSEEK_API_KEY
npm run build
npm start                 # http://localhost:3000
```

## Test

```sh
npm test                  # unit tests, no API key needed
npm run typecheck
npm run eval              # real model against the expected items; needs the key and costs credit
```

## Deploy

Render web service. Build: `npm ci --include=dev && npm run build`. Start: `npm start`.
Set `DEEPSEEK_API_KEY` in the environment; `DEEPSEEK_MODEL` is optional.
