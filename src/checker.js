// Generic uptime checker. No deployment-specific targets live here:
// public targets come from config.json, private targets from the
// PRIVATE_TARGETS_JSON Worker secret (never committed).

export const BOOT_GRACE_MS = 10 * 60 * 1000;

export function classifyPaperless(body, prior, now = Date.now()) {
  // Paperless-on-demand semantics: stopped is healthy-idle; running is
  // healthy; starting/booting is healthy within a grace window, then stuck.
  if (body.state === 'stopped') return { health: 'ok', detail: 'idle (offline by design)', since: null };
  if (body.state === 'running') return { health: 'ok', detail: 'running', since: null };
  if (body.state === 'starting' || body.state === 'booting') {
    const since = prior?.since ?? now;
    if (now - since <= BOOT_GRACE_MS) return { health: 'ok', detail: `${body.state} (within grace)`, since };
    return { health: 'down', detail: `stuck in ${body.state} >10min`, since };
  }
  return { health: 'down', detail: `unexpected state ${body.state}`, since: null };
}

export async function checkTarget(target, prior) {
  const started = Date.now();
  try {
    const res = await fetch(target.url, { signal: AbortSignal.timeout(15000), redirect: 'follow' });
    const text = await res.text();
    const ms = Date.now() - started;
    if (target.kind === 'paperless') {
      // The status endpoint never wakes the instance (no action=wake).
      const c = classifyPaperless(JSON.parse(text), prior);
      return { id: target.id, ms, ...c };
    }
    if (!res.ok) return { id: target.id, health: 'down', detail: `HTTP ${res.status}`, ms };
    if (target.bodyIncludes && !text.includes(target.bodyIncludes)) {
      return { id: target.id, health: 'down', detail: `body missing "${target.bodyIncludes}"`, ms };
    }
    return { id: target.id, health: ms > 5000 ? 'degraded' : 'ok', detail: `HTTP ${res.status}`, ms };
  } catch (err) {
    return { id: target.id, health: 'down', detail: String(err?.cause?.code || err?.name || err), ms: Date.now() - started };
  }
}

// Alert on the 2nd consecutive failure; recovery notice when an alerted
// target comes back. Mutates result failStreak/alerted for state storage.
export function transitions(prior, results) {
  const alerts = [];
  for (const r of results) {
    const p = prior[r.id] || {};
    r.failStreak = r.health === 'down' ? (p.failStreak || 0) + 1 : 0;
    r.alerted = p.alerted || false;
    if (r.health === 'down' && r.failStreak >= 2 && !r.alerted) {
      r.alerted = true;
      alerts.push({ ...r, event: 'down' });
    } else if (r.health !== 'down' && r.alerted) {
      r.alerted = false;
      alerts.push({ ...r, event: 'recovered' });
    }
  }
  return alerts;
}

export function discordPayload(alerts) {
  return {
    embeds: alerts.map((a) => ({
      title: `${a.event === 'down' ? '🔴 DOWN' : '🟢 RECOVERED'}: ${a.id}`,
      description: `${a.detail} (${a.ms}ms)`,
      color: a.event === 'down' ? 0xed4245 : 0x57f287,
    })),
  };
}
