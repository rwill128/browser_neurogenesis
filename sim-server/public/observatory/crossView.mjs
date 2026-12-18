import { nodeNames, tissueColor } from './tissues.mjs';

// All headings and role labels come from the viewer. A saved observation
// supplies only numeric indices and the identity of each supplying parent.
export function roleRows(data) {
  const rows = data?.cross?.shared;
  if (!Array.isArray(rows) || !Array.isArray(data.points) || rows.length > data.points.length) return [];
  let prior = -1;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 4) return [];
    const [i, a, b, source] = row;
    if (
      !Number.isInteger(i) ||
      i <= prior ||
      i >= data.points.length ||
      ![a, b, data.points[i][3]].every((r) => Number.isInteger(r) && r >= 0 && r < nodeNames.length) ||
      a === b ||
      (source !== 0 && source !== 1)
    )
      return [];
    prior = i;
  }
  return rows;
}

// Numbered discs on the inherited drawing, at the child's plan positions.
// Sites can disappear from the living body, so don't re-use live indices.
export function crossMarkers(data, side) {
  const rows = roleRows(data);
  return rows
    .map(([i], index) => {
      const [x, y, r] = data.points[i];
      const size = Math.max(r * 0.86, side * 0.062);
      const label = index + 1;
      return `<g transform="translate(${x} ${y})" pointer-events="none">
      <circle r="${size}" fill="#101929" stroke="${tissueColor(data.points[i][3])}" stroke-width="${size * 0.23}"/>
      <text x="0" y="0" dy=".35em" text-anchor="middle" fill="white" font-size="${size * (label > 9 ? 0.94 : 1.38)}" font-weight="600">${label}</text></g>`;
    })
    .join('');
}

export function crossPanel(body, data, policy, traceable = false) {
  const rows = roleRows(data);
  if (!rows.length) return '';
  const a = body.parentBodyId,
    b = body.pollenParentId;
  const { frame, copied } = data.cross;
  if (
    ![a, b, frame, copied].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    a === b ||
    (frame !== a && frame !== b) ||
    copied > data.points.length
  )
    return '';
  const cell = (type, chosen) =>
    `<td${chosen ? ' class="supplier" aria-label="Supplied ' + nodeNames[type] + '"' : ''}>${nodeNames[type]}</td>`;
  let altered = false;
  const contents = rows
    .map(([i, seed, pollen, source], n) => {
      const role = data.points[i][3];
      const changed = role !== (source ? pollen : seed);
      altered ||= changed;
      const name = nodeNames[role] + (changed ? '*' : '');
      const value = traceable
        ? `<button data-descendants="${body.id}" data-position="${i}" data-number="${n + 1}" data-role="${role}"
            aria-label="Trace ${nodeNames[role]} at position ${n + 1} through descendants">${name}</button>`
        : name;
      return `<tr><th scope="row">${n + 1}</th>${cell(seed, !source)}${cell(pollen, source)}
      <td class="result" style="color:${tissueColor(role)}">${value}</td></tr>`;
    })
    .join('');
  const controller = policy === a || policy === b ? ` · Controller #${policy}` : '';
  return `<section class="block parentChoices">
    <h2>Where the parents differed</h2>
    <small>Frame #${frame}${controller}</small>
    <table><thead><tr><th scope="col" aria-label="Position"></th>
      <th scope="col">Seed<br>#${a}</th><th scope="col">Pollen<br>#${b}</th><th scope="col">Offspring<br>#${body.id}</th>
    </tr></thead><tbody>${contents}</tbody></table>
    <small>Numbers match the inherited plan. Shading marks the parent that supplied each role.${altered ? ' * The final plan differs from the supplied role.' : ''}</small>
    ${traceable ? '<small>Choose an offspring role to trace that position through later births.</small>' : ''}
  </section>`;
}
