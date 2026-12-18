import { BY_POLLEN, BY_SEED, LOCAL_CHILD, arrivalRoute } from './passages.mjs';

// Sparse population slots and a three-bit route code. Neither body IDs
// nor bank IDs pass through a 32-bit conversion. An empty list still
// distinguishes an observed zero from a recording without this field.
export function unpackArrivals(packet) {
  const values = packet.arrivals;
  if (values === undefined) return false;
  const n = packet.counts.bodies;
  function invalid() {
    throw new Error('Invalid bank arrivals.');
  }
  if (!packet.passages || !Array.isArray(values) || values.length > n) invalid();
  let prior = -1;
  for (const code of values) {
    const slot = Math.floor(code / 8);
    if (!Number.isSafeInteger(code) || slot <= prior || slot >= n || !(code % 4)) invalid();
    prior = slot;
  }
  return true;
}

export function arrivalOf(world, body) {
  if (body.arrivalRoute != null) return body.arrivalRoute;
  return typeof world.bankArrival === 'function' ? (world.bankArrival(body)?.route ?? 0) : 0;
}
export const arrivalFilters = [
  ['viaSeed', 'Seed reached a new bank', BY_SEED],
  ['viaPollen', 'Pollen reached a new bank', BY_POLLEN],
  ['localChild', 'Arrival with local offspring', LOCAL_CHILD],
];

export const arrivalMask = new Map(arrivalFilters.map(([key, , bit]) => [key, bit]));
export function arrivalLabel(world, body) {
  const route = arrivalOf(world, body);
  return route
    ? ((route & 3) === 3 ? 'Pollen and seed' : route & BY_SEED ? 'Seed' : 'Pollen') +
        (route & LOCAL_CHILD ? ' · offspring on new bank' : ' · crossed banks')
    : '';
}

export function bankSummary(world, body) {
  const route = arrivalOf(world, body);
  if (!route) return '';
  const sites =
    body.observation.bankSites ??
    (typeof world.bankArrival === 'function' ? world.bankArrival(body)?.sites : undefined);
  if (
    !Array.isArray(sites) ||
    sites.length !== 5 ||
    !sites.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= world.passages?.banks)
  )
    return '';
  const [released, contact, launch, , end] = sites;
  if (arrivalRoute(released, contact, launch, end) !== (route & 3)) return '';
  const line = (label, from, to) =>
    '<div class="reading"><span>' + label + '</span><b>Bank ' + from + ' → ' + to + '</b></div>';
  return (
    '<div class="bank-route"><h3>Arrival on bank ' +
    end +
    '</h3>' +
    (route & BY_POLLEN ? line('Pollen to contact', released, contact) : '') +
    (route & BY_SEED ? line('Seed to sprout', launch, end) : '') +
    '<p>' +
    (route & LOCAL_CHILD
      ? 'Had at least one child on bank ' + end + '.'
      : 'No child recorded on bank ' + end + ' yet.') +
    ' Banks follow the original resource map.</p></div>'
  );
}
