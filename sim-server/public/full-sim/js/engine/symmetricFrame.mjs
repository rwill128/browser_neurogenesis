// Draw an arm once in local coordinates. The same rotation or reflection
// carries its cells, forks and material addresses into every other sector.
// Tissue identity is chosen later, independently of this geometry.
const orders = [2, 2, 2, 3, 3, 4, 4, 5, 6, 6, 7, 8];

function armProfile(rows, split, pitch, rng) {
  const width = .215 + .086 * rng(), tip = .2 + .13 * rng();
  const length = .84 + .31 * rng(), reach = 1 + .8 * rng();
  // Vary the location of the elbow independently of its deflection.
  const sweep = (2 * rng() - 1) * 1.1;
  const curve = .4 + 2 * rng();
  const separation = split ? .86 + .56 * rng() : 0;
  const arm = [{ x: pitch, y: 0, radius: width, row: 1, parent: 0 }];
  for (let row = 2; row <= rows; row++) {
    const t = (row - 1) / (rows - 1);
    const angle = sweep * t ** curve;
    const origin = arm[row - 2], radius = width + (tip - width) * t;
    function add(bearing, distance, address) {
      arm.push({
        x: origin.x + Math.cos(bearing) * distance,
        y: origin.y + Math.sin(bearing) * distance,
        radius, row: address, parent: row - 1,
      });
    }
    // A fork has its own homologous row. Both ends have a free joint.
    if (split && row === rows) {
      add(angle - separation / 2, reach, row);
      add(angle + separation / 2, reach, 8 + row);
    } else add(angle, row === rows ? reach : length, row);
  }
  return arm;
}

export function symmetricFrame(count, rng, canAttach, reflect) {
  const copies = reflect ? 2 : orders[Math.floor(rng() * orders.length)];
  const mirror = reflect ?? (copies === 2 && rng() < .8);
  const stem = mirror ? 1 + Math.floor(3 * rng()) : 0;
  // Round to a whole number of rows, leaving room in the inherited
  // 24-cell budget for later growth, even on an eight-spoked frame.
  const target = Math.round((count - 1 - stem) / copies);
  const limit = Math.min(5, Math.floor((24 - 1 - stem) / copies));
  let rows = Math.max(copies <= 3 ? 3 : 2, Math.min(limit, target));
  if (rows === 2 && copies <= 6 && rng() < .4) rows++;
  const split = rows >= 3 && rng() < .33;
  const spread = mirror ? .6 + 1.14 * rng() : 0;
  // The base chord of a triangle is sqrt(3) times its spoke. In the
  // largest founder (scale 7.5) every rod must still fit in 14 units.
  const pitch = .93 + (copies <= 3 ? .11 : .27) * rng();
  const profile = armProfile(rows - Number(split), split, pitch, rng);
  const points = [[0, 0]], cells = [{ relX: 0, relY: 0, radius: .32 }];
  const edges = [], sites = [0], links = [], bases = [];
  function attach(x, y, radius, site, anchors) {
    const cell = { relX: x, relY: y, radius };
    if (!canAttach(cells, links, cell, anchors)) return false;
    const index = points.push([x, y]) - 1;
    sites.push(site);
    cells.push(cell);
    for (const a of anchors) {
      edges.push([a, index]);
      links.push({ p1Index: a, p2Index: index });
    }
    return true;
  }
  for (let i = 1; i <= stem; i++)
    if (!attach(-i * pitch, 0, .3, undefined, [i - 1])) return null;
  for (let j = 0; j < copies; j++) {
    const hand = mirror && j === 1 ? -1 : 1;
    const bearing = mirror ? spread : 2 * Math.PI * j / copies;
    const c = Math.cos(bearing), s = Math.sin(bearing);
    const start = points.length;
    bases.push(start);
    for (const { x, y, radius, parent, row } of profile) {
      const anchors = [parent === 0 ? 0 : start + parent - 1];
      if (row === 1) {
        // Brace the shoulder ring, never through the hub. A wide
        // bilateral pair can instead brace against its central stem.
        if (mirror && spread >= 1.05) anchors.push(1);
        else if (j && (mirror || copies > 2)) anchors.push(bases[j - 1]);
        if (copies > 2 && j === copies - 1) anchors.push(bases[0]);
      }
      if (!attach(c * x - s * y, hand * (s * x + c * y), radius, hand * (16 * (j + 1) + row), anchors))
        return null;
    }
  }
  return { points, edges, sites, cells };
}
