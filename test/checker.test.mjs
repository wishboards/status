import { test } from 'node:test';
import assert from 'node:assert';
import { classifyPaperless, transitions } from '../src/checker.js';

test('paperless stopped is idle-ok, running ok', () => {
  assert.equal(classifyPaperless({ state: 'stopped' }).health, 'ok');
  assert.equal(classifyPaperless({ state: 'running' }).health, 'ok');
});
test('paperless booting grace then stuck', () => {
  const now = 1_000_000_000;
  assert.equal(classifyPaperless({ state: 'booting' }, null, now).health, 'ok');
  assert.equal(classifyPaperless({ state: 'booting' }, { since: now - 11 * 60 * 1000 }, now).health, 'down');
});
test('alert on 2nd failure, recovery after alert', () => {
  let prior = {};
  let r = [{ id: 'x', health: 'down', detail: 'HTTP 500', ms: 1 }];
  assert.equal(transitions(prior, r).length, 0);
  prior = { x: r[0] };
  r = [{ id: 'x', health: 'down', detail: 'HTTP 500', ms: 1 }];
  assert.equal(transitions(prior, r)[0].event, 'down');
  prior = { x: r[0] };
  r = [{ id: 'x', health: 'ok', detail: 'HTTP 200', ms: 1 }];
  assert.equal(transitions(prior, r)[0].event, 'recovered');
});
