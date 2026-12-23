import { FLEXION_RULES, isFlexing } from '../full-sim/js/engine/flexion.mjs';
import { MAX_SECTIONS } from '../full-sim/js/engine/segmentPlan.mjs';

const unit = n => Number.isFinite(n) && Math.abs(n) <= 1;

// The one-bit finder should tell the same story as the selected
// inspector, including when seeking a recording backwards.
export function checkFlexionDetail(view, body, rows) {
  if (rows === undefined && !body?.activeSpine) return;
  if (!(view.rules >= FLEXION_RULES && body && Array.isArray(rows) && rows.length &&
      rows.length <= MAX_SECTIONS - 2)) throw Error('Invalid spine muscle data.');
  let previous = 1;
  for (const f of rows) {
    if (!Number.isInteger(f?.section) || f.section <= previous || f.section >= MAX_SECTIONS ||
        !unit(f.drive) || !unit(f.effort) || !Number.isFinite(f.bend) || Math.abs(f.bend) > Math.PI)
      throw Error('Invalid spine muscle reading.');
    previous = f.section;
  }
  if (view.hasFlexion && rows.some(isFlexing) !== body.activeSpine)
    throw Error('Inconsistent spine muscle activity.');
}

// The middle of the gauge means zero. Neither length nor side
// is inferred from movement. Water and contact can bend a joint too.
function reading({ section, drive, effort, bend }) {
  const degrees = bend * 180 / Math.PI;
  const percent = x => (x * 100).toFixed(1) + '%';
  const title = `Section ${section} · Rhythm ${percent(drive)} · Pull ${percent(effort)} · Bend ${degrees.toFixed(1)}°`;
  const style = '--drive:' + percent(.5 + .5 * drive) +
    ';--start:' + percent(.5 + Math.min(0, .5 * effort)) +
    ';--pull:' + percent(.5 * Math.abs(effort)) +
    ';--bend:' + percent(.5 + Math.max(-.5, Math.min(.5, degrees / 60)));
  return { title, style };
}

export function flexionMeter(f) {
  const { title, style } = reading(f);
  return `<small role="img" class="spine-meter" data-flexion="${f.section}" title="${title}"
    aria-label="${title}" style="${style}"><i></i></small>`;
}

// The rest of the inspector repaints every 260 ms. Keep the existing
// buttons in place while the muscles follow each selected frame.
export function refreshFlexion(panel, world) {
  if (!panel || panel.dataset.owner !== String(world.selectedId) ||
      panel.dataset.tick === String(world.tick)) return;
  const rows = world.development?.flexion ?? [];
  let i = 0;
  for (const meter of panel.querySelectorAll('[data-flexion]')) {
    const section = Number(meter.dataset.flexion);
    while (rows[i]?.section < section) i++;
    const f = rows[i];
    meter.hidden = f?.section !== section;
    if (meter.hidden) continue;
    const { title, style } = reading(f);
    meter.title = title;
    meter.setAttribute('aria-label', title);
    meter.style.cssText = style;
  }
  panel.dataset.tick = world.tick;
}
