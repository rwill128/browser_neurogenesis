import { motionLayer, driftTint } from './particleMark.mjs';
import { PERIODIC_RULES } from '../full-sim/js/engine/topology.mjs';
import { lineImages } from './viewImages.mjs';
import { abundanceOverview, groups, levels, sampleAbundance, shades } from './abundance.mjs';
import { LIGHT_FOOD_LAYER, foodScales, foodWindow, lightFoodKey, sampleLightFood } from './lightFoodLayer.mjs';

// Both rasters are interpolated between samples. The frame and counters
// always use an exact, whole window, including at the basin walls.
export function abundanceKey(key, frame, changed) {
  let group = 0,
    point,
    target,
    counters,
    hint;
  let outlines, comparison, sampleAt, span, stock, motion;
  let foodGroup = 0, metered = false;
  function chooseFood(index) {
    foodGroup = index;
    key.querySelectorAll('.foodChannel button').forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
    key.querySelector('strong').textContent = (index ? 'Energy' : 'Particles') + ' per 100 × 100';
    const marks = foodScales[index];
    key.querySelectorAll('.lightFoodKey > span').forEach((el, i) => {
      el.textContent = i === 3 ? '0' : marks[2 - i] + (i === 0 ? '+' : '');
    });
    changed();
  }
  function close() {
    frame.hidden = true;
    point = target = counters = hint = stock = null;
  }
  function open(layer) {
    comparison = layer === LIGHT_FOOD_LAYER;
    sampleAt = comparison ? sampleLightFood : sampleAbundance;
    span = comparison ? foodWindow : 200;
    if (comparison) {
      key.innerHTML = lightFoodKey;
      metered = false;
      foodGroup = 0;
      counters = key.querySelectorAll('b');
      hint = key.querySelector('[data-sample]');
      stock = key.querySelector('[data-stock]');
      motion = false;
      return;
    }
    key.innerHTML = `<div class="abundanceKey">
      <strong>Organisms per 200 × 200</strong>
      <div class="abundanceRamp" style="background:linear-gradient(to right,${shades.join(',')})"></div>
      <div class="abundanceScale">${levels.map((v, i) => `<span>${v}${i === levels.length - 1 ? '+' : ''}</span>`).join('')}</div>
      <div class="abundanceGroups" role="group" aria-label="Top lifetime energy source">
        ${groups.map((label, i) => `<button type="button" aria-pressed="${i === group}">${label}<b></b></button>`).join('')}
      </div>
      <small></small>
    </div>`;
    const buttons = key.querySelectorAll('button');
    counters = key.querySelectorAll('b');
    hint = key.querySelector('small');
    buttons.forEach((button, i) => {
      button.onclick = () => {
        buttons[group].setAttribute('aria-pressed', 'false');
        group = i;
        button.setAttribute('aria-pressed', 'true');
        changed();
      };
    });
  }
  function update(world, camera) {
    if (!counters) return;
    const { view } = camera;
    const wide = abundanceOverview(world, view);
    if (target && (view.x !== target.cx || view.y !== target.cy || view.z !== target.z)) target = null;
    const pt =
      target ||
      ((wide || comparison) &&
        point && {
          x: view.x + (point.x - view.w / 2) / view.z,
          y: view.y + (point.y - view.h / 2) / view.z,
        }) ||
      view;
    const sample = sampleAt(world, pt.x, pt.y) ?? sampleAt(world, view.x, view.y);
    frame.hidden = false;
    if (world.rules >= PERIODIC_RULES) {
      if (!outlines) {
        frame.style.cssText = 'border:none;box-shadow:none;width:100%;height:100%';
        frame.innerHTML = '<svg width="100%" height="100%"><path stroke="#f3feff" fill="none"/></svg>';
        outlines = frame.querySelector('path');
      }
      const corners = [[0,0], [span,0], [span,span], [0,span]].map(([dx,dy]) =>
        camera.screenPos({ x: sample.x + dx, y: sample.y + dy }));
      let path = '';
      for (let i = 0; i < 4; i++) lineImages(world, view, corners[i], corners[(i + 1) % 4],
        (a,b) => { path += 'M' + a.x + ',' + a.y + 'L' + b.x + ',' + b.y; });
      outlines.setAttribute('d', path);
    } else {
      if (outlines) {
        frame.replaceChildren();
        frame.style.cssText = '';
        outlines = null;
      }
      const { x, y } = camera.screenPos(sample);
      frame.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      frame.style.width = frame.style.height = span * view.z + 'px';
    }
    let labels = sample.totals, text = 'In square';
    if (comparison) {
      if (metered !== (sample.energy !== undefined)) {
        metered = sample.energy !== undefined;
        key.querySelector('.foodChannel').hidden = !metered;
        key.querySelector('[data-energy]').hidden = !metered;
        key.querySelectorAll('.foodChannel button').forEach((button, i) => { button.onclick = () => chooseFood(i); });
        if (!metered && foodGroup) chooseFood(0);
      }
      if (metered) {
        const output = key.querySelector('[data-energy] output');
        const value = sample.energy > 0 && sample.energy < .05 ? '<0.1' :
          sample.energy.toLocaleString(undefined, { maximumFractionDigits: 1 });
        if (output.textContent !== value) output.textContent = value;
      }
      const moving = !wide && motionLayer(world);
      if (moving !== motion) {
        motion = moving;
        stock.innerHTML = moving
          ? `<span style="color:${driftTint[0]}">● Plankton</span> · <span style="color:${driftTint[1]}">● Remains</span>`
          : 'Smoothed · incl. detritus';
      }
      const [none, light, food, prey] = sample.residents;
      const n = light + food + prey + none;
      labels = [sample.count, Math.round(100 * sample.light) + '%', light, food, prey, none];
      text = n + (n === 1 ? ' organism' : ' organisms');
      if (!wide) text += ' in square';
    } else {
      const [total, light, food, prey] = sample.totals;
      const none = total - light - food - prey;
      if (none) text = none + ' with no intake';
    }
    counters.forEach((el, i) => {
      const value = String(labels[i]);
      if (el.textContent !== value) el.textContent = value;
    });
    if (wide) text += ' · Tap to zoom';
    else if (!comparison) text += ' · Top source';
    if (hint.textContent !== text) hint.textContent = text;
  }
  function survey(world, camera, pt, visit) {
    const { view } = camera;
    const wide = abundanceOverview(world, view);
    if (pt && wide && visit) {
      const sample = sampleAt(world, pt.x, pt.y);
      if (sample) {
        const x = sample.x + span / 2, y = sample.y + span / 2;
        camera.visit(x, y, true);
        // At a wall the camera may have to center elsewhere. Keep the
        // tapped square until the next pan or explicit hover.
        point = null;
        target = { x, y, cx: view.x, cy: view.y, z: view.z };
      }
    } else {
      point = pt && (wide || comparison) ? camera.screenPos(pt) : null;
      if (point) target = null;
      update(world, camera);
    }
    // In detail mode inspection still selects the organism under the pointer.
    return !!pt && wide;
  }
  return {
    open,
    close,
    update,
    survey,
    get group() {
      return comparison ? foodGroup : group;
    },
  };
}
