import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('with room for all payouts the delayed credit assay trains identically across storage rules', () => {
  const script = fileURLToPath(new URL('../delayedCredit.mjs', import.meta.url));
  const run = (rules, ...options) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [
          script,
          '--rules',
          String(rules),
          '--ticks',
          '200',
          '--start',
          '1700',
          '--seeds',
          '10',
          '--delays',
          '1,60',
          '--held',
          '24',
          '--json',
          ...options,
        ],
        { encoding: 'utf8' },
      ),
    ).results;
  const earlier = run(100);
  const later = run(101);
  const standard = run(102);
  const brief = run(102, '--credit-half-life', '10');
  const long = run(102, '--credit-half-life', '140');
  for (const trial of [...earlier, ...later, ...standard, ...brief, ...long]) {
    for (const row of trial.rows) {
      assert.equal(row.choices, 50);
      assert.ok(row.updates >= 14);
      assert.ok(Number.isFinite(row.trained));
      delete row.rules;
    }
  }
  assert.deepEqual(later, earlier);
  assert.deepEqual(standard, later);
  for (const [i, a] of brief.entries()) {
    assert.deepEqual(a.frozen, long[i].frozen);
    assert.notDeepEqual(a.trained, long[i].trained);
    assert.notDeepEqual(a.inherited, long[i].inherited);
  }
});
