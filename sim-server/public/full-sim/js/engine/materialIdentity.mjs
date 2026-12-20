// Ordinary origins stay readable. A long one gets a bounded lookup key,
// plus an exact witness. Keep the site, visit, slot, mirror, topology and
// handedness visible. These distinguish every paid cell within an animal.
// Across animals the digest NEVER establishes equivalence by itself.
const marker = '/~1-';
const ids = /dev\/site-\d+-\d+\/\d+\/\d+\/[01]\/(?:brace|tip)\/(?:-?1|0)\/~1-[a-f0-9]{16}/g;
const prefix = /^(dev\/site-\d+-\d+\/\d+\/\d+\/[01]\/(?:brace|tip)\/(?:-?1|0))\//;

// Two deterministic 32-bit tags over the exact ASCII grammar. There is no
// platform byte order, locale, clock, random draw or asynchronous operation.
function address(proof) {
  const stem = prefix.exec(proof)?.[1];
  if (!stem) return;
  let a = 2166136261,
    b = 0x9e3779b9;
  for (let i = 0; i < proof.length; i++) {
    const c = proof.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 0x85ebca6b);
    b ^= b >>> 13;
  }
  const word = (x) => (x >>> 0).toString(16).padStart(8, '0');
  return stem + marker + word(a) + word(b);
}

// The first record is this cell's two ordered, role-qualified references.
// Once compacted, each ancestor contributes one such record, even when
// reached by both paths of a brace. No recursive expansion or graph aliases.
export function compactOrigin(point, a, b, record) {
  const ancestors = new Set();
  for (const p of [a, b]) {
    if (!p.policyOrigin.includes('/~')) continue;
    const proof = p.materialProof;
    if (typeof proof !== 'string' || address(proof) !== p.policyOrigin) return;
    for (const part of proof.split('|')) ancestors.add(part);
  }
  const proof = ancestors.size ? record + '|' + [...ancestors].sort().join('|') : record;
  const id = address(proof);
  if (id && id.length <= 216) {
    point.materialProof = proof;
    return id;
  }
}

// One immutable string per living compact origin, shared by that organ's
// inputs, motor pair, strain links and any extra recurrent units.
export function collectProofs(points) {
  let proofs;
  for (const p of points) {
    if (p.materialProof) (proofs ??= []).push(p.policyOrigin + '=' + p.materialProof);
  }
  return proofs;
}

export function validPointProof(p) {
  if (p?.materialProof === undefined)
    return typeof p?.policyOrigin !== 'string' || !p.policyOrigin.includes('/~');
  return (
    typeof p.materialProof === 'string' &&
    typeof p.policyOrigin === 'string' &&
    address(p.materialProof) === p.policyOrigin
  );
}

export function validProofs(proofs) {
  if (proofs === undefined) return true;
  if (!Array.isArray(proofs) || proofs.length > 512) return false;
  const seen = new Set();
  for (const row of proofs) {
    if (typeof row !== 'string') return false;
    const at = row.indexOf('='),
      id = row.slice(0, at);
    if (at < 1 || at > 216 || seen.has(id) || address(row.slice(at + 1)) !== id) return false;
    seen.add(id);
  }
  return true;
}

// Pending records share witnesses. Keep both endpoints of a spring and
// any already active endpoint still waiting for the other end of a link.
export function referencedProofs(proofs, ...lists) {
  const needed = new Set();
  for (const list of lists) {
    if (!list) continue;
    for (const key of list)
      if (key.includes('/~')) for (const id of key.match(ids) ?? []) needed.add(id);
  }
  return proofs.filter((row) => needed.has(row.slice(0, row.indexOf('='))));
}

function visit(key, proofs, check) {
  if (!Array.isArray(proofs)) return false;
  const found = key.match(ids);
  if (!found || found.length !== key.split('/~').length - 1) return false;
  for (const id of found) {
    const start = id + '=';
    let match;
    for (const row of proofs) {
      if (typeof row !== 'string' || !row.startsWith(start)) continue;
      if (match !== undefined) return false;
      match = row;
    }
    if (!match || address(match.slice(start.length)) !== id || !check(match)) return false;
  }
  return true;
}

// Recover every ancestral site and blueprint locus at conception, including
// both ends of a spring. Missing, malformed or ambiguous witnesses fail shut.
export function inheritedMaterial(key, layout) {
  if (!key.includes('/~')) return key;
  let all = key;
  return visit(key, layout?.proofs, (row) => {
    all += '|' + row;
    return true;
  })
    ? all
    : '';
}

// Check the actual material again on emergence. A matching hash with even
// one different ancestor must never release a dormant connection.
export function matchesMaterial(nd, key) {
  return (
    !key.includes('/~') ||
    (Array.isArray(nd.pendingProofs) &&
      visit(key, nd.policyLayout.proofs, (row) => nd.pendingProofs.includes(row)))
  );
}

// A first controller can appear after multiple growth events. Two animals
// can grow different tissue at the same age and array position. Only a
// heritable address, including all compacted ancestry, can match across them.
export function sameInheritedChannel(key, previous, next) {
  return !key.includes('grown/') && matchesMaterial({ pendingProofs: previous.proofs, policyLayout: next }, key);
}
