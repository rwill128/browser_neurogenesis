import { validStroke } from '../full-sim/js/engine/growthStroke.mjs';
import { MOUNT_RULES, validMount } from '../full-sim/js/engine/mountGene.mjs';
import { mountedStroke } from '../full-sim/js/engine/mountStroke.mjs';
import { armSite } from './frameArms.mjs';

// Only the solver sees the complete inherited mesh. Publish present-day
// attachment points, never coordinates that could outlive this pose.
export function inspectMount(body, site) {
  if (!validMount(site.mount) || !validStroke(site.stroke)) return;
  const lines = mountedStroke(body, site.stroke, site.mount);
  const index = p => body.massPoints.indexOf(p);
  return {
    mount: { ...site.mount },
    mountRoots: lines?.map(({ axis, anchor }) => [index(axis), index(anchor)]) ?? null,
  };
}

function linked(body, a, b) {
  let found = false;
  for (const [i, s] of body.springs.entries()) {
    if ((s.p1 === a && s.p2 === b) || (s.p1 === b && s.p2 === a)) {
      if (found || s.detached || s.closingSite != null || body.tipEdges?.has(i)) return false;
      found = true;
    }
  }
  return found;
}

// Validate every claimed shaft back to the hub. Lost or forked cells can
// leave exactly the right number of points but carry different addresses.
export function validMountRoots(body, { mount, mountRoots, stroke }) {
  if (!body || !validMount(mount) || !validStroke(stroke) || !Array.isArray(mountRoots)) return false;
  const count = stroke.order * (stroke.reflect ? 2 : 1);
  if (count < 2 || mountRoots.length !== count) return false;
  const slots = new Map(), points = body.massPoints;
  for (const [i, p] of points.entries()) {
    const key = armSite(body.blueprintPoints, p, i);
    if (key === undefined) continue;
    const ray = Math.abs(key) >> 4;
    if (slots.has(key) || ray > count || (key < 0) !== (stroke.reflect && ray > 0 && ray % 2 === 0))
      return false;
    slots.set(key, i);
  }
  if (!slots.has(0)) return false;
  for (const [copy, pair] of mountRoots.entries()) {
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const hand = stroke.reflect && copy % 2 ? -1 : 1;
    let prior = slots.get(0);
    for (let row = 1; row <= mount.row; row++) {
      const i = slots.get(hand * ((copy + 1) * 16 + row));
      if (i === undefined || !linked(body, points[prior], points[i])) return false;
      if (row === mount.row && (pair[0] !== prior || pair[1] !== i)) return false;
      prior = i;
    }
  }
  return true;
}

// A null match is legitimate even with intact visible arms. The inherited
// plan can include additional rays or missing links outside the live mesh.
export function checkMountDetail(view, body, sites) {
  if (!Array.isArray(sites)) {
    if (view.hasMountedSites && body?.mountedSite) throw Error('Missing growth joint detail.');
    return;
  }
  let seen, first = null;
  for (const row of sites) {
    if (row?.mount === undefined && row?.mountRoots === undefined) continue;
    if (!(view.rules >= MOUNT_RULES) || !body || !validMount(row.mount) || !validStroke(row.stroke) ||
        typeof row.key !== 'string' || !/^growth-site-\d+-\d+$/.test(row.key) || seen?.has(row.key) ||
        (row.mountRoots !== null && !validMountRoots(body, row)))
      throw Error('Invalid growth joint detail.');
    (seen ??= new Set()).add(row.key);
    if (row.stroke.enabled && row.mountRoots) first ??= row.key;
  }
  if (view.hasMountedSites && first !== body?.mountedSite) throw Error('Inconsistent growth joint roster.');
}
