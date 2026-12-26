# Wishboards Status

Serverless uptime monitor + public status JSON for the Wishboard
deployments, running on Cloudflare Workers (outside the monitored
infrastructure, free plan: $0/mo at 5-minute checks).

## Design: code public, private config secret

- `src/` is generic checker code. It knows nothing about any private
  deployment, chat server, or hostname.
- `config.json` holds the **public** targets (the Wishboard sites) and
  is the only thing the public `/api/status` endpoint will ever report.
- **Private** targets and the alert destination are Worker secrets,
  never committed:
  - `PRIVATE_TARGETS_JSON` — JSON array of extra targets
    (`{"id","url","kind"?,"bodyIncludes"?}`; `kind:"paperless"` applies
    ephemeral-instance semantics: stopped = idle-healthy, never woken,
    starting/booting healthy within a 10-minute grace, then stuck).
  - `DISCORD_WEBHOOK_URL` — down/recovered alerts (2nd consecutive
    failure alerts; recovery notifies once).

State is one JSON document in Workers KV. A cron trigger sweeps every
5 minutes; `/api/status` self-heals by sweeping if state is >6 minutes
stale, so the public page can never silently freeze.

## Deploy

```sh
npm test
npx wrangler deploy
npx wrangler secret put DISCORD_WEBHOOK_URL
npx wrangler secret put PRIVATE_TARGETS_JSON
```

Design/acceptance tracking: wishboards/wishboard#805.

## Relationship to the other repositories

- **wishboards/wishboard** — the app being monitored; #805 tracks design
  and acceptance. No code dependency in either direction.
- **wishboards/wishboards.app** — the public website. Its themed status
  dashboard is a pure consumer of this repo's public `/api/status` JSON
  (CORS-open, public targets only). No shared code, no build-time
  dependency: if this monitor is down, the dashboard shows "status
  unavailable" and the site is otherwise unaffected; if the site is
  down, this monitor is how we find out.
- **Private deployments** (e.g. an ephemeral personal instance) are
  monitored only via the `PRIVATE_TARGETS_JSON` secret and alert only
  via `DISCORD_WEBHOOK_URL`; they never appear in this repo or the
  public JSON.
