import { PERIODIC_RULES, wrap, wrapDelta, nearestImage } from '../full-sim/js/engine/topology.mjs';
import { cover } from './viewImages.mjs';
import { PREY_RANGE } from '../full-sim/js/classes/preyCourse.mjs';
import { SPACING_RANGE } from '../full-sim/js/classes/spacingCourse.mjs';
import { FOOD_RANGE } from '../full-sim/js/classes/foodCourse.mjs';
import { WIDTH as UNIT_WIDTH, HEIGHT as UNIT_HEIGHT } from './world.mjs';

/** Shared CSS-pixel transform for WebGL, hit testing, panning and pinch zoom. */
export function createCamera(canvas, actions, { width: WIDTH, height: HEIGHT, rules, bodyScale=1 }) {
  let periodic = rules >= PERIODIC_RULES;
  const view = { x: WIDTH / 2, y: HEIGHT / 2, z: 1, w: 1, h: 1 };
  const pointers = new Map();
  const scale = document.querySelector('#scale'),
    hover = document.querySelector('#hover');
  let panned = false,
    resized = false,
    start,
    lastBrush = -Infinity,
    base = 1,
    fit = 1;
  function clamp() {
    if (periodic) {
      view.x = wrap(view.x, WIDTH);
      view.y = wrap(view.y, HEIGHT);
    } else {
      const dx = Math.max(0, (WIDTH - view.w / view.z) / 2),
        dy = Math.max(0, (HEIGHT - view.h / view.z) / 2);
      view.x = WIDTH / 2 + Math.min(dx, Math.max(-dx, view.x - WIDTH / 2));
      view.y = HEIGHT / 2 + Math.min(dy, Math.max(-dy, view.y - HEIGHT / 2));
    }
    scale.textContent = Math.max(1, Math.round((100 * view.z) / base)) + '%';
  }
  function resize() {
    const ratio = view.z / base;
    if (view.w !== canvas.clientWidth || view.h !== canvas.clientHeight) resized = true;
    view.w = canvas.clientWidth;
    view.h = canvas.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(view.w * dpr);
    canvas.height = Math.round(view.h * dpr);
    fit = Math.min(view.w / WIDTH, view.h / HEIGHT);
    base = Math.max(view.w / UNIT_WIDTH, view.h / UNIT_HEIGHT) * 1.18;
    view.z = Math.max(fit, base * ratio);
    clamp();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  const rawPos = (x, y) => ({
    x: view.x + (x - view.w / 2) / view.z,
    y: view.y + (y - view.h / 2) / view.z,
  });
  function worldPos(x, y) {
    const pt = rawPos(x, y);
    if (!periodic) return pt;
    if (Math.abs(pt.x - view.x) > WIDTH / 2 || Math.abs(pt.y - view.y) > HEIGHT / 2) return null;
    return { x: wrap(pt.x, WIDTH), y: wrap(pt.y, HEIGHT) };
  }
  const screenPos = ({ x, y }) => ({
    x: (periodic ? wrapDelta(x - view.x, WIDTH) : x - view.x) * view.z + view.w / 2,
    y: (periodic ? wrapDelta(y - view.y, HEIGHT) : y - view.y) * view.z + view.h / 2,
  });
  function zoom(factor, x = view.w / 2, y = view.h / 2) {
    resized = false;
    const p = rawPos(x, y);
    view.z = Math.max(fit, Math.min(base * 6 / bodyScale, view.z * factor));
    const q = rawPos(x, y);
    view.x += p.x - q.x;
    view.y += p.y - q.y;
    clamp();
  }
  function reset(all = false) {
    actions.unfollow();
    Object.assign(view, { x: WIDTH / 2, y: HEIGHT / 2, z: all ? fit : base });
    clamp();
  }
  function focus(body, close = false, distance = FOOD_RANGE) {
    const pos = body.getAveragePosition();
    view.x = pos.x;
    view.y = pos.y;
    if (close || resized) {
      // Frame once on an explicit Follow or part selection. Subsequent
      // tracking leaves manual zoom alone, even as the animal deforms.
      const box = body.getBoundingBox();
      if (close) {
        const span = Math.min(view.w / box.width, view.h / box.height);
        const detail = close === 'part' ? Math.min(5.5 * base, .45 * span) : Math.min(4.4 * base, .28 * span);
        view.z = Math.max(view.z, 2.05 * base, detail);
      }
      // The centroid can lie well away from the box midpoint. Check the
      // longer side again if the viewport changes, e.g. phone rotation.
      // Fit the actual approach with room for drift. The full sensory
      // radius would leave a nearby target and its pursuer tiny.
      const range = close === 'spacing' ? SPACING_RANGE + 12 :
        close === 'chase' ? PREY_RANGE : close === 'pursuit' ? FOOD_RANGE : 0;
      const extra = range ? Math.min(range, Math.max(0, distance) + 6) : 0;
      const room = .4 * Math.min(
        view.w / (extra + Math.max(pos.x - box.minX, box.maxX - pos.x)),
        view.h / (extra + Math.max(pos.y - box.minY, box.maxY - pos.y)),
      );
      view.z = Math.max(fit, Math.min(room, view.z));
      resized = false;
    }
    clamp();
  }
  // Frame both real bounds. A manual zoom can still move out, and the
  // tracking limit widens if the two organisms swim apart.
  function framePair(a, b, start) {
    const left = a.getBoundingBox(), right = b.getBoundingBox();
    const u = (right.minX + right.maxX) / 2, v = (right.minY + right.maxY) / 2;
    const dx = periodic ? nearestImage(u, (left.minX + left.maxX) / 2, WIDTH) - u : 0;
    const dy = periodic ? nearestImage(v, (left.minY + left.maxY) / 2, HEIGHT) - v : 0;
    const x0 = Math.min(left.minX, right.minX + dx), x1 = Math.max(left.maxX, right.maxX + dx);
    const y0 = Math.min(left.minY, right.minY + dy), y1 = Math.max(left.maxY, right.maxY + dy);
    frameBounds(x0, x1, y0, y1, start);
  }
  // Use the three current boxes while the tracker still has a connected
  // group. No animal has to stay in the middle as individual grips release.
  function frameTrio(a, b, c, start) {
    const boxes = [a.getBoundingBox(), b.getBoundingBox(), c.getBoundingBox()];
    function interval(lo, hi, period) {
      if (!periodic) {
        return [Math.min(...boxes.map(box => box[lo])), Math.max(...boxes.map(box => box[hi]))];
      }
      // Each possible left edge is the start of a whole box. Slide the
      // other two into that chart intact, including limbs over the seam.
      // Cutting at the largest gap between corners could bisect a body.
      let left = 0, span = period;
      for (const anchor of boxes) {
        let size = 0;
        for (const box of boxes) {
          const offset = wrap(box[lo] - anchor[lo], period);
          size = Math.max(size, offset + (box[hi] - box[lo]));
        }
        const edge = wrap(anchor[lo], period);
        if (size < span || (size === span && edge < left)) {
          left = edge;
          span = size;
        }
      }
      return [left, left + span];
    }
    const [x0, x1] = interval('minX', 'maxX', WIDTH);
    const [y0, y1] = interval('minY', 'maxY', HEIGHT);
    frameBounds(x0, x1, y0, y1, start);
  }
  function frameBounds(x0, x1, y0, y1, start) {
    const limit = 0.58 * Math.min(view.w / Math.max(1, x1 - x0), view.h / Math.max(1, y1 - y0));
    view.x = (x0 + x1) / 2;
    view.y = (y0 + y1) / 2;
    view.z = Math.max(fit, Math.min(start ? base * 4.4 : view.z, limit));
    clamp();
  }
  function frameSites(sites, { maxHeight = Infinity, margin = 0 } = {}) {
    actions.unfollow();
    const xs = sites.map(p => p.x), ys = sites.map(p => p.y);
    const [x0, x1] = periodic ? cover(xs, WIDTH) : [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = periodic ? cover(ys, HEIGHT) : [Math.min(...ys), Math.max(...ys)];
    view.x = (x0 + x1) / 2;
    view.y = (y0 + y1) / 2;
    view.z = Math.max(fit, Math.min(base * 5 / bodyScale, 0.58 * view.w / Math.max(1, x1 - x0),
      0.51 * view.h / Math.max(1, y1 - y0), maxHeight / Math.max(1, y1 - y0 + 2 * margin)));
    clamp();
  }
  function nearest(x, y) {
    let min = Infinity,
      result = null;
    const reach = Math.max(2, 9 / view.z);
    for (const b of actions.world().population) {
      // Packet bounds already include one radius on every side. Reject
      // whole bodies outside the cursor before computing point distances.
      if (b.bounds) {
        const box = b.bounds;
        const pad = reach + Math.max(box.width, box.height) * 0.3;
        const u = periodic ? nearestImage(x, (box.minX + box.maxX) / 2, WIDTH) : x;
        const v = periodic ? nearestImage(y, (box.minY + box.maxY) / 2, HEIGHT) : y;
        if (u < box.minX - pad || u > box.maxX + pad || v < box.minY - pad || v > box.maxY + pad) continue;
      }
      for (const p of b.massPoints) {
        const dx = p.pos.x - x, dy = p.pos.y - y;
        const d = (periodic ? Math.hypot(wrapDelta(dx, WIDTH), wrapDelta(dy, HEIGHT)) : Math.hypot(dx, dy)) - p.radius * 1.6;
        if (d < min && d < reach) {
          min = d;
          result = b;
        }
      }
    }
    return result;
  }
  function brush(p, dx = 0, dy = 0) {
    const pt = worldPos(p.x, p.y);
    if (!pt || pt.x < 0 || pt.y < 0 || pt.x > WIDTH || pt.y > HEIGHT) return;
    const now = performance.now();
    if ((dx || dy) && now - lastBrush < (actions.tool() === 'feed' ? 65 : 12)) return;
    actions.world().brush(actions.tool(), pt.x, pt.y, dx / view.z, dy / view.z);
    lastBrush = now;
  }
  const point = (e) => ({ x: e.offsetX, y: e.offsetY, button: e.button });
  const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
  canvas.onpointerdown = (e) => {
    if (!actions.world()) return;
    actions.survey?.(null);
    canvas.setPointerCapture(e.pointerId);
    hover.hidden = true;
    const p = point(e);
    pointers.set(e.pointerId, p);
    start = p;
    panned = pointers.size > 1;
    if (!panned && e.button === 0 && actions.tool() !== 'inspect') brush(p);
  };
  canvas.onpointermove = (e) => {
    if (!actions.world()) return;
    const p = point(e),
      old = pointers.get(e.pointerId);
    const tool = actions.tool(),
      cursor = document.getElementById('brush');
    cursor.hidden = tool === 'inspect' || e.pointerType === 'touch' || (periodic && !worldPos(p.x, p.y));
    if (!cursor.hidden) {
      const flow = actions.world().fluid,
        rad = tool === 'shade' ? 9 : 4;
      Object.assign(cursor.style, {
        left: p.x + 'px',
        top: p.y + 'px',
        width: (tool === 'feed' ? 34 : 2 * rad * flow.scaleX) * view.z + 'px',
        height: (tool === 'feed' ? 34 : 2 * rad * flow.scaleY) * view.z + 'px',
      });
    }
    if (!old) {
      const pt = worldPos(p.x, p.y);
      const survey = tool === 'inspect' && actions.survey?.(pt);
      if (survey) {
        hover.hidden = true;
        canvas.style.cursor = survey === 'crosshair' ? survey : 'zoom-in';
        return;
      }
      const body = pt && tool === 'inspect' && nearest(pt.x, pt.y);
      hover.hidden = !body;
      canvas.style.cursor = body ? 'pointer' : actions.tool() === 'inspect' ? 'grab' : 'crosshair';
      if (body) {
        hover.textContent = 'Organism #' + body.id;
        hover.style.left = Math.max(4, Math.min(view.w - 165, p.x + 16)) + 'px';
        hover.style.top = Math.max(4, p.y - 32) + 'px';
      }
      return;
    }
    const prev = [...pointers.values()];
    pointers.set(e.pointerId, p);
    if (pointers.size > 1) {
      const pair = [...pointers.values()];
      actions.unfollow();
      zoom(
        distance(pair) / Math.max(1, distance(prev)),
        (pair[0].x + pair[1].x) / 2,
        (pair[0].y + pair[1].y) / 2,
      );
      return;
    }
    const dx = p.x - old.x,
      dy = p.y - old.y;
    if (Math.hypot(p.x - start.x, p.y - start.y) > 4) panned = true;
    if (start.button === 0 && actions.tool() !== 'inspect') brush(p, dx, dy);
    else if (panned) {
      actions.unfollow();
      view.x -= dx / view.z;
      view.y -= dy / view.z;
      clamp();
      canvas.style.cursor = 'grabbing';
    }
  };
  canvas.onpointerup = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (!panned && e.button === 0 && actions.tool() === 'inspect') {
      const pt = worldPos(e.offsetX, e.offsetY);
      if (pt && !actions.survey?.(pt, true)) actions.select(nearest(pt.x, pt.y));
    }
  };
  canvas.onpointercancel = (e) => {
    pointers.delete(e.pointerId);
    panned = true;
  };
  canvas.onpointerleave = () => {
    actions.survey?.(null);
    hover.hidden = true;
    document.getElementById('brush').hidden = true;
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-Math.min(240, Math.max(-240, e.deltaY)) * 0.0028), e.offsetX, e.offsetY);
    },
    { passive: false },
  );
  document.querySelector('#plus').onclick = () => zoom(1.3);
  document.querySelector('#minus').onclick = () => zoom(1 / 1.3);
  document.querySelector('#fit').onclick = () => reset(true);
  scale.onclick = () => reset();
  function visit(x, y, detail = false) {
    actions.unfollow();
    Object.assign(view, { x, y, z: Math.max(fit, base * 0.64, detail ? Math.max(1.25, fit * 2) : 0) });
    clamp();
  }
  function setWorld(world) {
    periodic = world.rules >= PERIODIC_RULES;
    bodyScale = world.bodyScale ?? 1;
    WIDTH = world.width;
    HEIGHT = world.height;
    resize();
    reset();
  }
  return { view, screenPos, worldPos, reset, focus, framePair, frameTrio, frameSites, visit, setWorld };
}
