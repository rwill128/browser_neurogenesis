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
  return r.last > w.biteFlow.since && r.last > w.tick - 60 && r.last <= w.tick &&
    w.living.has(r.a) && w.living.has(r.b);
}

// The overview usually needs just a single pass and no allocations.
// While tracking, cycle through distinct pairs without reading any meshes.
export function nextBite(w, tracking) {
  if (!(w.rules >= SURFACE_RULES) || !w.biteFlow) return null;
  const pairs = tracking && new Map();
  let first = null;
  for (const r of w.biteFlow.rows) {
    if (!available(w, r)) continue;
    if (!first || order(r, first) < 0) first = r;
    if (!pairs) continue;
    const id = key(r), prior = pairs.get(id);
    if (!prior || order(r, prior) < 0) pairs.set(id, r);
  }
  const active = pairs?.get(key(tracking));
  if (!active) return first;
  let next = null;
  for (const r of pairs.values())
    if (order(r, active) > 0 && (!next || order(r, next) < 0)) next = r;
  return next ?? first;
}

export function biteFinder(button, { current, tracking, track, notify }) {
  const action = button.querySelector('b'), ids = button.querySelector('span'), when = button.querySelector('small');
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
    button.hidden = false;
    button.disabled = !shown;
    const age = shown && w.tick - shown.last;
    action.textContent = !shown || !active ? 'Watch bite' : same(shown, active) ? 'Refocus' : 'Next bite';
    ids.textContent = shown ? '#' + Math.min(shown.a, shown.b) + ' & #' + Math.max(shown.a, shown.b) : '';
    when.textContent = !shown ? 'No recent pair to track' :
      (shown.embeddedLast ? 'Feeding' : shown.paid ? 'Bite' : 'Blocked') + (age === 0 ? ' this tick' : ' · ' + age + (age === 1 ? ' tick ago' : ' ticks ago'));
  }
  button.onclick = () => {
    // A live packet or another sample can arrive between press and click.
    // Never substitute a different encounter or a living descendant.
    const w = current();
    if (!shown || !w.biteFlow?.rows.some(r => same(r, shown) && available(w, r))) {
      notify('That pair is no longer in the recent bites.');
      refresh();
      return;
    }
    track(shown.a, shown.b);
    refresh();
  };
  return { reset, refresh };
}
