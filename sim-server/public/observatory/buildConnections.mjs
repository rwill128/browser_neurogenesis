// Read the physical graph independently of the inherited proposal. Ordinary
// placement can land on the previous build too, even with zero affinity.
const origin = /^dev\/(site-\d+-\d+)\/(\d+)\/\d+\/[01]\//;
export function hasJoinedBuilds(body) {
  const uses = body.growthProgramState?.siteUses;
  if (!uses?.size || body.growthEventsCompleted < 2) return false;
  for (const count of uses.values()) {
    if (count < 2) continue;
    for (const { p1, p2 } of body.springs ?? []) {
      if (!p1.policyOrigin?.startsWith('dev/') || !p2.policyOrigin?.startsWith('dev/')) continue;
      const a = origin.exec(p1.policyOrigin), b = origin.exec(p2.policyOrigin);
      if (a && b && a[1] === b[1] && Math.abs(+a[2] - +b[2]) === 1 &&
          uses.get(a[1]) > Math.max(+a[2], +b[2])) return true;
    }
    break;
  }
  return false;
}

// The viewer keeps build membership in the selected specimen and springs
// in its geometry. There is no per-spring history or duplicate edge list.
export function buildConnections(row, body) {
  const links = [];
  if (!(row.built >= 2) || !row.pattern?.length || !body?.springs?.length) return links;
  const uses = new Map();
  for (const [use, , , index] of row.pattern) {
    const point = body.massPoints[index];
    if (point && Number.isSafeInteger(use) && use >= 0 && use < row.built) uses.set(point, use);
  }
  for (const { p1, p2 } of body.springs) {
    const a = uses.get(p1), b = uses.get(p2);
    if (Math.abs(a - b) === 1) links.push({ from: Math.min(a, b) + 1, p1, p2 });
  }
  return links;
}

export const jointColor = '#80e8f4';

export function connectionPanel(row, links) {
  const text = [];
  if (Number.isFinite(row.affinity) && row.affinity >= 0 && row.affinity <= 1) {
    const label = row.stroke ? 'Ordinary growth · prefer previous build' : 'Prefer previous build';
    text.push('<span>' + label + ' <b>' + (100 * row.affinity).toFixed(1) + '%</b></span>');
  }
  if (links.length) {
    const pairs = [...new Set(links.map(link => link.from))].sort((a, b) => a - b);
    const builds = pairs.map(n => n + ' ↔ ' + (n + 1)).join(', ');
    text.push('<span style="color:' + jointColor + '">Connected builds · ' + builds + '</span>');
  }
  return text.length ? '<div class="build-connections">' + text.join('') + '</div>' : '';
}
