import { checkTarget, transitions, discordPayload } from './checker.js';
import publicConfig from '../config.json';

function targets(env) {
  const priv = env.PRIVATE_TARGETS_JSON ? JSON.parse(env.PRIVATE_TARGETS_JSON) : [];
  return [...publicConfig.targets, ...priv];
}

async function sweep(env) {
  const prior = JSON.parse((await env.STATE.get('state')) || '{}');
  const results = await Promise.all(targets(env).map((t) => checkTarget(t, prior[t.id])));
  const alerts = transitions(prior, results);
  const state = Object.fromEntries(results.map((r) => [r.id, { ...r, at: new Date().toISOString() }]));
  await env.STATE.put('state', JSON.stringify(state));
  if (alerts.length && env.DISCORD_WEBHOOK_URL) {
    await fetch(env.DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(discordPayload(alerts)),
    });
  }
  return { results, alerts };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(sweep(env));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/status') {
      let state = JSON.parse((await env.STATE.get('state')) || '{}');
      const newest = Math.max(0, ...Object.values(state).map((r) => Date.parse(r.at || 0) || 0));
      if (Date.now() - newest > 6 * 60 * 1000) {
        // Self-heal: stale/empty state triggers a sweep (cron is primary).
        const { results } = await sweep(env);
        state = Object.fromEntries(results.map((r) => [r.id, r]));
      }
      // Public view: only targets from the committed public config.
      const pub = Object.fromEntries(
        publicConfig.targets.map((t) => t.id).filter((id) => state[id]).map((id) => [id, state[id]]),
      );
      return Response.json(pub, { headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    return new Response('status: see /api/status', { headers: { 'Content-Type': 'text/plain' } });
  },
};
