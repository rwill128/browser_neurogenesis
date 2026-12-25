import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';

const same = (r, p) => p && ((r.a === p.a && r.b === p.b) || (r.a === p.b && r.b === p.a));
const key = ({ a, b }) => a < b ? a + '/' + b : b + '/' + a;
const intact = r => r.fang >= 0 && r.target >= 0;

// Most recent first. On a tie prefer a strike whose two cells can still
// be shown. A reciprocal bite is a second direction, not a second pair.
function order(x, y) {
  return y.last - x.last || intact(y) - intact(x) || (y.paid > 0) - (x.paid > 0) ||
    y.hits - x.hits || x.a - y.a || x.b - y.b;
}

function available(w, r) {
  return r.a !== r.b && r.last > w.biteFlow.since && r.last > w.tick - 60 && r.last <= w.tick &&
    w.living.has(r.a) && w.living.has(r.b);
}

export function biteChoices(w) {
  if (!(w.rules >= SURFACE_RULES) || !w.biteFlow) return [];
  const pairs = new Map();
  for (const r of w.biteFlow.rows) {
    if (!available(w, r)) continue;
    const id = key(r), prior = pairs.get(id);
    if (!prior || order(r, prior) < 0) pairs.set(id, r);
  }
  return [...pairs.values()].sort(order);
}

export function nextBite(w, tracking) {
  const list = biteChoices(w);
  if (!list.length) return null;
  const index = list.findIndex(row => same(row, tracking));
  return list[(index+1) % list.length];
}

// A frame can arrive during a press. Reject a rewind to an earlier
// encounter even when the same two animals were biting at both ticks.
export function biteStillLive(w, shown) {
  return !!shown && w.rules >= SURFACE_RULES && !!w.biteFlow?.rows.some(r =>
    same(r, shown) && r.last >= shown.last && available(w, r));
}

export function showBiteWatch(button, w, shown, active) {
  const action = button.querySelector('b'), ids = button.querySelector('span'), when = button.querySelector('small');
  button.hidden = !(w.rules >= SURFACE_RULES);
  button.disabled = button.hidden || !shown;
  const age = shown && w.tick - shown.last;
  action.textContent = !shown || !active ? 'Watch bite' : same(shown, active) ? 'Refocus' : 'Next bite';
  ids.textContent = shown ? '#' + Math.min(shown.a, shown.b) + ' & #' + Math.max(shown.a, shown.b) : '';
  when.textContent = !shown ? 'No recent pair to track' :
    (shown.link ? 'Link bite' : shown.embeddedLast ? 'Feeding' : shown.paid ? 'Bite' : 'Blocked') +
    (age === 0 ? ' this tick' : ' · ' + age + (age === 1 ? ' tick ago' : ' ticks ago'));
}

export function biteFinder(button, { current, tracking, track, notify }) {
  let shown, painted, watched;
  function reset() {
    shown = painted = watched = null;
    button.hidden = button.disabled = true;
  }
  function refresh() {
    const w = current(), active = tracking();
    if (w.version != null && w.version === painted && active === watched) return;
    if (!(w.rules >= SURFACE_RULES)) return reset();
    if (button.matches(':active')) return;
    painted = w.version;
    watched = active;
    shown = nextBite(w, active);
    showBiteWatch(button, w, shown, active);
  }
  button.onclick = () => {
    // A live packet or another sample can arrive between press and click.
    // Never substitute a different encounter or a living descendant.
    const w = current();
    if (!biteStillLive(w, shown)) {
      notify('That pair is no longer in the recent bites.');
      refresh();
      return;
    }
    track(shown.a, shown.b);
    refresh();
  };
  return { reset, refresh };
}
