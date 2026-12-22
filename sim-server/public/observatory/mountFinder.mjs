import { MOUNT_RULES, validMount } from '../full-sim/js/engine/mountGene.mjs';
import { validStroke } from '../full-sim/js/engine/growthStroke.mjs';
import { hasMountedRoots } from '../full-sim/js/engine/mountStroke.mjs';
import { POINT } from './displayGeometry.mjs';
import { readFrameSite } from './impactView.mjs';

const address = /^site-\d+-\d+$/;

// First match in instruction order. A complete set of joints can be
// visible before onset or after the stroke's window has closed.
export function mountedSiteId(body) {
  const program = body.growthGenome?.growthProgram;
  if (!program || body.massPoints.length < 3) return;
  for (const op of program) {
    const site = op.site;
    if (op.op !== 'GROW' || !site?.mount || !site.stroke?.enabled) continue;
    const { id, mount, stroke } = site;
    const copies = stroke.order * (stroke.reflect ? 2 : 1);
    if (copies < 2 || body.massPoints.length <= copies * mount.row ||
        typeof id !== 'string' || !address.test(id) || !validMount(mount) || !validStroke(stroke)) continue;
    if (hasMountedRoots(body, stroke, mount)) return id;
  }
}

export function mountedKey(world, body) {
  if (!body || !(world.rules >= MOUNT_RULES)) return;
  if (world.buffers) return world.hasMountedSites ? body.mountedSite : undefined;
  const id = mountedSiteId(body);
  if (id) return 'growth-' + id;
}

// A second instruction can still qualify after the displayed one loses a
// joint. Never quietly pin that other site on a stale finder click.
export function mountedTarget(world, id, key) {
  const body = world.living.get(id);
  if (body && typeof key === 'string' && mountedKey(world, body) === key) return body;
}

// The display lacks blueprint springs. Reject impossible entries without
// expanding recorded shapes. The full set is checked on inspection.
export function readMountedKey(id, points, start, n, links, offset, m) {
  if (typeof id !== 'string' || !address.test(id) || n < 3 || m < 2)
    throw Error('Invalid growth joint roster.');
  let hub, first, second;
  for (let i = 0; i < n; i++) {
    const site = readFrameSite(points[start + i * POINT + 3]);
    if (site === 0) hub = i;
    if (site === 17) first = i;
    if (site === 33 || site === -33) second = i;
  }
  let a = false, b = false;
  for (let i = offset; i < offset + m * 2; i += 2) {
    const p = links[i], q = links[i + 1];
    if (p !== hub && q !== hub) continue;
    const other = p === hub ? q : p;
    if (other === first) a = true;
    if (other === second) b = true;
  }
  if (!a || !b) throw Error('Invalid growth joint roster.');
  return 'growth-' + id;
}
