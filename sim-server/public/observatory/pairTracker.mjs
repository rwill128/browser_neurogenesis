import { gripLabels, gripInjuries, transferSites } from './claspView.mjs';
import { chemistryLabels } from './chemistryView.mjs';
import { fieldLabels } from './fieldView.mjs';
import { gripColors } from './gripArrows.mjs';
import { involvedRows, biteBalances, biteColor, biteValue, reserveFraction } from './biteMarks.mjs';

// The closest free center lies on the desired axis or an edge of a
// rectangle expanded by the label's half-size. Reserve the first tag, too.
function place(view, boxes, [w, h], x, y) {
  const xs = [Math.max(w, Math.min(view.w - w, x))];
  const ys = [Math.max(h, Math.min(view.h - h, y))];
  let left = xs[0], top = ys[0], best = Infinity;
  for (const b of boxes) {
    xs.push(b.left - w, b.right + w);
    ys.push(b.top - h, b.bottom + h);
  }
  for (const u of xs) {
    if (u < w || u > view.w - w) continue;
    for (const v of ys) {
      const cost = (u - x) ** 2 + (v - y) ** 2;
      if (v < h || v > view.h - h || cost >= best) continue;
      if (boxes.some(b => u > b.left - w && u < b.right + w && v > b.top - h && v < b.bottom + h)) continue;
      best = cost;
      left = u;
      top = v;
    }
    if (best === 0) break;
  }
  boxes.push({ left: left - w, right: left + w, top: top - h, bottom: top + h });
  return [left, top];
}

// Lock onto the individuals that were neighbors at the moment of selection.
// A later, closer pair must never silently replace them.
export function pairTracker(inspect) {
  const root = document.getElementById('pairFocus');
  const markers = [...root.querySelectorAll('.neighbor')];
  let target;
  // Read the actual controls once per selection or layout change. A
  // playback bar can appear or resize even when the camera is stationary.
  const controls = root.ownerDocument?.querySelectorAll(
    '#ocean > .float, #ocean > .popover, #readout, #habitat, #engine, #status, #stopPair',
  );
  const observer = controls && new ResizeObserver(() => {
    if (target) target.layout = target.key = null;
  });
  function measure() {
    const area = root.getBoundingClientRect?.();
    const boxes = [];
    for (const control of controls ?? []) {
      const b = control.getBoundingClientRect();
      if (!b.width || !b.height || b.bottom <= area.top) continue;
      boxes.push({
        left: b.left - area.left, right: b.right - area.left,
        top: b.top - area.top, bottom: b.bottom - area.top,
      });
    }
    const sizes = markers.map(({ firstElementChild: b }) => [
      (b.offsetWidth ?? 76) / 2 + 4, (b.offsetHeight ?? 28) / 2 + 4,
    ]);
    return { boxes, sizes };
  }

  function stop() {
    observer?.disconnect();
    root.hidden = true;
    target = null;
    for (const marker of markers) marker.firstElementChild.onclick = null;
  }
  document.getElementById('stopPair').onclick = stop;
  function mark(camera, index, body, above, boxes) {
    const marker = markers[index];
    const v = camera.view;
    const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    const site = target.roles?.[index];
    const contact = body.massPoints[target.slots?.[index]];
    let d = '', matches = 0,
      tip, marked;
    for (const point of body.massPoints) {
      const { x, y } = camera.screenPos(point.pos);
      const r = Math.max(4, point.radius * v.z * 1.25 + 2);
      bounds.left = Math.min(bounds.left, x - r - 2);
      bounds.right = Math.max(bounds.right, x + r + 2);
      bounds.top = Math.min(bounds.top, y - r - 2);
      bounds.bottom = Math.max(bounds.bottom, y + r + 2);
      if (target.feeding && point.nodeType === 1 - index) marked = { x, y, r };
      if (point === contact) marked = { x, y, r };
      if (site && point.nodeType === site.role) {
        matches++;
        marked = { x, y, r };
      }
      d +=
        'M' +
        (x + r) +
        ',' +
        y +
        'a' +
        r +
        ',' +
        r +
        ' 0 1 1 ' +
        -2 * r +
        ',0a' +
        r +
        ',' +
        r +
        ' 0 1 1 ' +
        2 * r +
        ',0';
      const end = y + (above ? -r : r);
      if (!tip || (above ? end < tip.y : end > tip.y)) tip = { x, y: end };
    }
    if (!tip) {
      tip = camera.screenPos(body.getAveragePosition());
      bounds.left = bounds.right = tip.x;
      bounds.top = bounds.bottom = tip.y;
    }
    const button = marker.firstElementChild;
    // Each seek constructs new display bodies, even if both IDs survive.
    button.onclick = () => inspect(body, target.grip ? (index===0 ? target.b : target.a) : undefined, target.visits);
    // The plan record establishes physical presence, but does not give
    // a living index. Never guess which of two lookalike cells to ring.
    if (site && (matches !== 1 || !site.present())) marked = null;
    marker.classList?.toggle('foundPosition', !!(site || contact) && !!marked);
    if (marked) {
      const ring = marker.querySelector('circle');
      ring.setAttribute('cx', marked.x);
      ring.setAttribute('cy', marked.y);
      ring.setAttribute('r', marked.r + 2);
      if (contact) tip = { x: marked.x, y: marked.y + (above ? -1 : 1) * (marked.r + 2) };
    }
    // Both silhouettes must be known before placing either label.
    boxes.push(bounds);
    return () => {
      const y = above
        ? Math.min(boxes[0].top, boxes[1].top) - 21
        : Math.max(boxes[0].bottom, boxes[1].bottom) + 21;
      const [labelX, labelY] = place(v, boxes, target.layout.sizes[index], tip.x, y);
      button.style.left = labelX + 'px';
      button.style.top = labelY + 'px';
      d += 'M' + tip.x + ',' + tip.y + 'L' + labelX + ',' + labelY;
      marker.querySelector('path').setAttribute('d', d);
    };
  }
  return {
    get active() {
      return !!target;
    },
    get bitePair() {
      return target && !target.roles && !target.feeding && !target.grip && !target.chemistry && !target.field ? target : null;
    },
    get chemistryPair() {
      return target && (target.grip || target.chemistry) ? target : null;
    },
    get fieldPair() {
      return target?.field ? target : null;
    },
    startField(a,b) {
      this.start(a,b);
      target.field=true;
    },
    startChemistry(a,b) {
      this.start(a,b);
      target.chemistry=true;
    },
    startVisits(a,b) {
      this.start(a,b,null,null,true);
      target.visits=true;
    },
    start(a, b, feeding = null, roles = null, grip = false) {
      target = { a, b, feeding, roles, grip, first: true };
      root.classList?.toggle('livingGrip', grip);
      if (observer) {
        for (const el of [root, ...controls, ...markers.map(m => m.firstElementChild)]) observer.observe(el);
      }
      root.classList?.toggle('feeding', !!feeding);
      root.classList?.toggle('comparingRoles', !!roles);
      for (const [i, marker] of markers.entries()) {
        marker.classList?.remove('foundPosition');
        marker.classList?.toggle('roleChanged', !!roles?.[i].changed);
      }
    },
    stop,
    update(world, camera, showBites = true) {
      const span = target.feeding;
      if (span && world.tick !== span.start && world.tick !== span.end) {
        stop();
        return true;
      }
      const a = world.living.get(target.a),
        b = world.living.get(target.b);
      if (!a || !b) {
        stop();
        return false;
      }
      // A paused worker can expand either partner's history on inspection
      // without changing the simulation tick or display version.
      const historyA = target.grip && a.observation?.gripHistory;
      const historyB = target.grip && b.observation?.gripHistory;
      if (target.first || target.roles || target.version !== world.version || target.bites !== showBites ||
          target.historyA !== historyA || target.historyB !== historyB) {
        target.historyA = historyA;
        target.historyB = historyB;
        target.version = world.version;
        target.bites = showBites;
        const chemical = target.chemistry && chemistryLabels(world,target);
        target.slots = chemical?.slots;
        const labels = target.field ? fieldLabels(world,target) :
          chemical ? chemical.tags : target.grip && gripLabels(world.clasps,a.id,b.id);
        if (target.grip && !labels && !target.visits) {
          stop();
          return true;
        }
        const flow = target.visits && transferSites(world,world.clasps,a.id,b.id);
        const injuries = target.grip && gripInjuries(world,a.id,b.id);
        const totals = showBites && this.bitePair && world.biteFlow ? biteBalances(involvedRows(world.biteFlow, null, target)) : null;
        root.hidden = false;
        for (const [i, body] of [a, b].entries()) {
          const button = markers[i].firstElementChild;
          const site = target.roles?.[i];
          const role = labels ? ' · ' + (flow && !injuries ? flow.names[i]+' · ' : '') + labels[i] +
            (injuries ? ' · ' + injuries[i] : '') : target.visits ? ' · No grip' :
            site ? ' · ' + site.name + (site.present() ? '' : ' plan') : '';
          const recent = totals?.get(body.id);
          markers[i].classList?.toggle('grip-wound', !!injuries);
          markers[i].classList?.toggle('bite-total', !!recent);
          if (recent) {
            markers[i].style.setProperty('--tone', biteColor(recent));
            button.style.setProperty('--reserve', 100 * reserveFraction(body) + '%');
          } else if (target.field && labels) {
            const pull=labels[i]==='Attractor' || labels[i]==='Pulled';
            const push=labels[i]==='Repulsor' || labels[i]==='Pushed';
            markers[i].style?.setProperty('--tone',pull?'#b5a0ff':push?'#ffac62':'#e1f6ff');
          } else if (chemical) {
            markers[i].style?.setProperty('--tone', i===chemical.source ? chemical.tone : '#def0ff');
          } else if (target.grip) {
            markers[i].style?.setProperty('--tone',gripColors[i]);
          } else if (labels) {
            const label = labels[i];
            markers[i].style?.setProperty('--tone', label==='Sending' ? '#fac36a' :
              label==='Receiving' ? '#7ce9c8' : label==='Attached' ? '#d9acff' : '#55efff');
          } else markers[i].style?.removeProperty('--tone');
          const text = '#' + body.id + role + (recent ? '  ' + biteValue(recent) : '');
          if (button.textContent === text) continue;
          // Stable-width digits need no synchronous layout read per strike.
          // ResizeObserver also covers font and control size changes.
          if (button.textContent?.length !== text.length) target.layout = target.key = null;
          button.textContent = text;
          button.setAttribute('aria-label', 'Inspect organism #' + body.id + role +
            (recent ? ', pair bite balance ' + biteValue(recent) : ''));
        }
      }
      camera.framePair(a, b, target.first);
      target.first = false;
      const { x, y, z, w, h } = camera.view;
      const key = [world.version, x, y, z, w, h].join();
      if (target.key === key) return true;
      target.key = key;
      const anchor = (body,i) => body.massPoints[target.slots?.[i]]?.pos ?? body.getAveragePosition();
      const delta = camera.screenPos(anchor(a,0)).y - camera.screenPos(anchor(b,1)).y;
      if (target.above == null || Math.abs(delta) > 15) target.above = delta <= 0;
      target.layout ??= measure();
      const boxes = [];
      const first = mark(camera, 0, a, target.above, boxes);
      const second = mark(camera, 1, b, !target.above, boxes);
      boxes.push(...target.layout.boxes);
      first();
      second();
      return true;
    },
  };
}
