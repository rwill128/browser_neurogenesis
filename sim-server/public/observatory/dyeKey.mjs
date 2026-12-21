import { lineImages } from './viewImages.mjs';
import { dyeField, measureLight, sampleDye, strongestDye } from './dyeField.mjs';
import { DYE_CHEMISTRY_RULES, reactionStrength } from '../full-sim/js/classes/dyeChemistry.mjs';

const actions = {
  Cyan: 'weakens fangs', Amber: 'slows mouths', Red: 'dims photosynthesis',
  Violet: 'weakens movement', Blue: 'speeds recovery',
};
export function waterEffects([r, g, b]) {
  if (r === g && g === b) return 'No chemical activity';
  const effects = [];
  for (const color in actions) {
    if (reactionStrength(color, r, g, b)) effects.push(color + ' · ' + actions[color]);
  }
  if (!effects.length && g > Math.max(r, b)) return 'Green · signal only';
  return effects.join('\n') || 'Detectable by tuned receptors';
}

const percent = (t) => (t > 0 && t < 0.005 ? '<1%' : '≈' + Math.round(100 * t) + '%');
const label = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

// Positions stay in world coordinates across zooms, moving water and seeks.
// No organism or sensory state is inferred from this end-of-tick sample.
export function dyeKey(key, overlay, { current, camera, inspect, changed, notify }) {
  let boost = true,
    wideLife = false,
    measuring = false,
    start,
    end,
    cursor,
    peak,
    controls;
  const [line, a, b] = overlay.querySelectorAll('line,circle');
  const lines = [line];
  // At this scale a typical cell is only two CSS pixels across. Keep
  // the water visible until the user zooms in or requests the life overlay.
  const wide = () => camera.view.z < 0.45;
  const overview = () => wide() && !wideLife;
  function clear() {
    measuring = false;
    start = end = cursor = peak = null;
    overlay.hidden = true;
    overlay.classList.remove('blocked');
    if (controls) {
      controls.measure.setAttribute('aria-pressed', 'false');
      controls.measure.textContent = 'Measure light';
    }
  }
  function close() {
    controls = null;
    clear();
  }
  function open() {
    key.innerHTML = `<div class="dyeKey" aria-live="off">
      <div class="dyeHeading"><strong>Dye in water</strong>
        <button data-life hidden aria-pressed="${wideLife}" title="Show organisms, food, pollen and seeds when zoomed out">Life</button>
        <button data-boost title="Brighten faint dye without changing the water or the readings" aria-pressed="${boost}">Enhance</button></div>
      <div class="dyeSample" title="RGB in the displayed water cell, before enhancement. Each channel ranges from 0 to 255.">
        <span></span><b></b><b></b><b></b>
      </div>
      <div class="dyeEffects" hidden title="Potential effects of continued exposure, estimated from the displayed water. Check Dye response on the organism for actual losses."></div>
      <div class="dyeActions"><button data-find-dye title="Visit the strongest dye cell in this frame">Find dye</button>
        <button data-measure title="Estimate light between two fixed points using this frame’s 8-bit dye and rock positions" aria-pressed="false">Measure light</button></div>
      <div class="dyeReadout"></div>
    </div>`;
    const enhance = key.querySelector('[data-boost]');
    const measure = key.querySelector('[data-measure]');
    controls = {
      measure,
      life: key.querySelector('[data-life]'),
      sample: key.querySelector('.dyeSample span'),
      channels: key.querySelectorAll('.dyeSample b'),
      effects: key.querySelector('.dyeEffects'),
      result: key.querySelector('.dyeReadout'),
    };
    controls.life.onclick = () => {
      wideLife = !wideLife;
      controls.life.setAttribute('aria-pressed', String(wideLife));
      changed();
    };
    enhance.onclick = () => {
      boost = !boost;
      enhance.setAttribute('aria-pressed', String(boost));
      changed();
    };
    key.querySelector('[data-find-dye]').onclick = () => {
      const site = strongestDye(current());
      if (!site) return notify('No dye registered in this sample.');
      clear();
      peak = site;
      const { x, y } = peak;
      camera.frameSites([
        { x: x - 58, y },
        { x: x + 58, y },
      ]);

      changed();
    };
    measure.onclick = () => {
      if (measuring) clear();
      else {
        inspect();
        measuring = true;
        measure.setAttribute('aria-pressed', 'true');
        measure.textContent = 'Cancel';
        peak = null;
      }
      changed();
    };
  }
  function survey(pt, select) {
    if (!controls) return false;
    const w = current();
    if (select || !pt) peak = null;
    const inside = pt && pt.x >= 0 && pt.x <= w.width && pt.y >= 0 && pt.y <= w.height;
    cursor = inside ? camera.screenPos(pt) : null;
    if (select && measuring && inside) {
      if (!start || end) {
        start = pt;
        end = null;
      } else end = pt;
    }
    update();
    if (measuring) return 'crosshair';
    if (!overview()) return false;
    if (select && inside) camera.visit(pt.x, pt.y, true);
    return true;
  }
  function update() {
    if (!controls) return;
    const w = current();
    const view = camera.view;
    const field = dyeField(w);
    const pt = cursor && (camera.worldPos ? camera.worldPos(cursor.x, cursor.y) : {
      x: view.x + (cursor.x - view.w / 2) / view.z,
      y: view.y + (cursor.y - view.h / 2) / view.z,
    });
    const valid = pt && pt.x >= 0 && pt.x <= w.width && pt.y >= 0 && pt.y <= w.height;
    const tip = end || (valid && pt);
    const rgb = sampleDye(field, tip || start || peak || view);
    label(controls.sample, end ? 'End' : valid ? 'Here' : start ? 'Start' : peak ? 'Site' : 'Center');
    for (let i = 0; i < 3; i++) label(controls.channels[i], 'RGB'[i] + ' ' + rgb[i]);
    controls.effects.hidden = !(w.rules >= DYE_CHEMISTRY_RULES);
    if (!controls.effects.hidden) label(controls.effects, waterEffects(rgb));
    controls.life.hidden = !wide();
    let result = overview() ? 'Tap with Inspect to zoom in.' : 'Dye can dim an animal’s view.';
    overlay.hidden = !start && !peak;
    if (peak) {
      const point = camera.screenPos(peak);
      a.setAttribute('cx', point.x);
      a.setAttribute('cy', point.y);
    }
    b.style.display = start && tip ? '' : 'none';
    for (const segment of lines) segment.style.display = 'none';
    if (measuring) result = start ? 'Choose the other end.' : 'Choose two points in the water.';
    if (start) {
      label(controls.measure, 'Clear line');
      const q = camera.screenPos(start),
        v = camera.screenPos(tip || start);
      for (const key of ['x', 'y']) {
        a.setAttribute('c' + key, q[key]);
        b.setAttribute('c' + key, v[key]);
      }
      let used = 0;
      if (tip) lineImages(w, view, q, v, (p, r) => {
        if (!lines[used]) {
          const extra = line.cloneNode();
          line.after(extra);
          lines.push(extra);
        }
        const segment = lines[used++];
        segment.style.display = '';
        for (const key of ['x', 'y']) {
          segment.setAttribute(key + '1', p[key]);
          segment.setAttribute(key + '2', r[key]);
        }
      });
      if (!tip) overlay.classList.remove('blocked');
      if (tip) {
        const { distance, transmission, blocked } = measureLight(field, w.rocks, start, tip);
        const prefix = blocked ? 'Rock blocks light' : percent(transmission) + ' transmitted';
        result = prefix + ' · ' + distance.toFixed(1) + ' units';
        overlay.classList.toggle('blocked', blocked);
      }
    }
    label(controls.result, result);
  }
  return {
    open,
    close,
    survey,
    clear,
    update,
    get overview() {
      return overview();
    },
    get boost() {
      return boost;
    },
    get measuring() {
      return measuring;
    },
  };
}
