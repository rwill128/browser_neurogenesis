// NGV inspector groups only. Leave the simulation, interactive packets and
// pre-trail groups alone. A trail never refers to another group or tick.
import { ENERGY_TRAIL_RULES } from './energyTrail.mjs';

const columns = 10, rows = 65;
const maxBytes = 1 + Math.ceil(rows * columns / 8) + rows * columns * 8;
function check(ok) {
  if (!ok) throw new Error('Invalid energy trail in recording.');
}

function encode(a) {
  const n = a?.length;
  check(Array.isArray(a) && n > 0 && n <= rows * columns && n % columns === 0);
  const header = 1 + Math.ceil(n / 8);
  const bytes = new Uint8Array(header + 8 * n);
  bytes[0] = n / columns;
  // One bit per value in original row order. A clear bit repeats the same
  // column's previous value, starting at +0. Never difference two doubles.
  const tmp = new DataView(new ArrayBuffer(8 * n));
  let used = 0;
  for (let col = 0; col < columns; col++) {
    for (let i = col; i < n; i += columns) {
      check(Number.isFinite(a[i]));
      if (Object.is(a[i], i < columns ? 0 : a[i - columns])) continue;
      bytes[1 + (i >> 3)] |= 1 << (i & 7);
      tmp.setFloat64(used++ * 8, a[i], true);
    }
  }
  // Keep similar exponents adjacent through the existing gzip pass.
  let j = header;
  for (let byte = 0; byte < 8; byte++)
    for (let k = 0; k < used; k++) bytes[j++] = tmp.getUint8(8 * k + byte);
  const data = bytes.subarray(0, j);
  return data.toBase64?.() ?? btoa(String.fromCharCode.apply(null, data));
}

function decode(s) {
  check(typeof s === 'string' && s.length > 0 && s.length <= Math.ceil(maxBytes / 3) * 4);
  check(s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s));
  const binary = atob(s);
  check(btoa(binary) === s);
  const n = binary.charCodeAt(0) * columns, header = 1 + Math.ceil(n / 8);
  const used = (binary.length - header) / 8;
  check(n > 0 && n <= rows * columns && Number.isInteger(used) && used >= 0 && used <= n);
  if (n % 8) check(!(binary.charCodeAt(header - 1) >> (n % 8)));
  const tmp = new DataView(new ArrayBuffer(8)), a = new Array(n);
  let k = 0;
  for (let col = 0; col < columns; col++) {
    for (let i = col; i < n; i += columns) {
      const previous = i < columns ? 0 : a[i - columns];
      if (!(binary.charCodeAt(1 + (i >> 3)) & (1 << (i & 7)))) { a[i] = previous; continue; }
      check(k < used);
      for (let byte = 0; byte < 8; byte++) tmp.setUint8(byte, binary.charCodeAt(header + byte * used + k));
      a[i] = tmp.getFloat64(0, true);
      check(Number.isFinite(a[i]) && !Object.is(previous, a[i]));
      k++;
    }
  }
  check(k === used);
  return a;
}

// Gzip's window may fit only one or two whole animals. Keep related fields
// adjacent within a group. Limit which keys a recording can put back, leave
// sparse fields in their original row, and keep nulls to preserve key order.
const bodyFields = ['foodHistory', 'observation', 'ancestry', 'exchanges', 'anchors'];
const developmentFields = [
  'path', 'firstMeals', 'claspSites', 'membrane', 'joints', 'chemistry', 'points', 'sites',
  'motors', 'links', 'claspSources', 'vision', 'muscles', 'rhythm', 'modulation', 'eyeResponses',
  'surface', 'circulation', 'motorReach', 'provisions', 'diet', 'defense', 'expenses', 'seed',
  'motion', 'experience', 'fangs',
];
function collect(rows, keys) {
  const table = {};
  for (const key of keys) {
    if (!rows.every(row => Object.hasOwn(row, key) && row[key] !== undefined)) continue;
    table[key] = rows.map(row => row[key]);
    for (const row of rows) row[key] = null;
  }
  return table;
}
function restore(row, table, allowed, i, size) {
  check(table && typeof table === 'object' && !Array.isArray(table));
  const result = { ...row };
  for (const key of Object.keys(table)) {
    const values = table[key];
    check(allowed.includes(key) && Object.hasOwn(result, key) && result[key] === null);
    check(Array.isArray(values) && values.length === size);
    result[key] = values[i];
  }
  return result;
}

export function recordingGroup(group, packFields = true) {
  if (!group.some(d => d.development?.path?.energy !== undefined)) return group;
  const trailsV1 = [];
  const details = group.map(detail => {
    const { development } = detail, path = development?.path;
    trailsV1.push([detail.id, encode(path?.energy)]);
    return { ...detail, development: { ...development, path: { ...path, energy: null } } };
  });
  if (!packFields || group.length < 8) return { details, trailsV1 };
  const fieldsV1 = [
    collect(details, bodyFields),
    collect(details.map(d => d.development), developmentFields),
  ];
  return { details, fieldsV1, trailsV1 };
}

// The placeholders cost a little uncompressed space. Near the group cap,
// keep the older layout if that is the only one that fits.
export function recordingJSON(group, limit) {
  const packed = recordingGroup(group);
  const text = JSON.stringify(packed);
  if (packed.fieldsV1 && text.length * 3 > limit && new TextEncoder().encode(text).length > limit)
    return JSON.stringify(recordingGroup(group, false));
  return text;
}

// Called on a fresh group. Only reconstruct the requested, bounded array.
// The reader still checks the full path against the age, pose and length.
export function inspectorAt(group, i, size, rules) {
  if (Array.isArray(group)) {
    check(group.length <= size);
    return group[i];
  }
  const { details, trailsV1 } = group ?? {};
  check(rules >= ENERGY_TRAIL_RULES && Array.isArray(details) && details.length === size);
  if (!Object.hasOwn(group, 'trailsV1'))
    throw new Error('Unsupported recording history format. Open this file in a newer viewer.');
  check(Array.isArray(trailsV1) && trailsV1.length === details.length);
  let detail = details[i];
  const trail = trailsV1[i];
  check(Array.isArray(trail) && trail.length === 2 && trail[0] === detail?.id);
  if (Object.hasOwn(group, 'fieldsV1')) {
    const fields = group.fieldsV1;
    check(Object.keys(group).length === 3 && Array.isArray(fields) && fields.length === 2);
    detail = restore(detail, fields[0], bodyFields, i, size);
    detail.development = restore(detail.development, fields[1], developmentFields, i, size);
    check(Object.hasOwn(fields[1], 'path'));
  } else check(Object.keys(group).length === 2);
  check(detail?.development?.path?.energy === null);
  const { development } = detail;
  const path = { ...development.path, energy: decode(trail[1]) };
  return { ...detail, development: { ...development, path } };
}
