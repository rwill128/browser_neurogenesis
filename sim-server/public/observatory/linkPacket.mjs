import { LINK_RULES, MOUTH_LINK_RULES } from '../full-sim/js/engine/linkTissue.mjs';

// A frame owns its links in exactly the order of the endpoint pairs. Keep
// the indices unmodified for recording scans and append only display data.
// Actual genomes, precision and reserves remain in the save and simulation.
export const LINK_BYTES = 8, HIT_TICKS = 24;
const MARK = 6;
const unit = x => x > 0 ? Math.max(1, Math.round(255 * x)) : 0;
const at = x => Math.round(255 * x);

export function validLinkPlane({ linkTissue, linkMouth, springs }, rules) {
  if (linkTissue === undefined) return linkMouth === undefined;
  return rules >= LINK_RULES && Number.isSafeInteger(linkTissue) && linkTissue >= 0 &&
    linkTissue === springs && (linkMouth === undefined ||
      (rules >= MOUTH_LINK_RULES && linkMouth === linkTissue));
}

// One byte per spring at the end of the geometry preserves the original
// link stride. Only real meals get a location and a time in the frame.
export function writeLinkMouth(mouth, i, s, tick, meals) {
  mouth[i] = s.girth === undefined || s.detached ? 0 : unit(s.mouth);
  if (mouth[i] && Number.isSafeInteger(s.feedTick) && s.feedTick >= 0 &&
      s.feedTick <= tick && tick - s.feedTick < HIT_TICKS)
    (meals ??= []).push(i, at(s.feedAt), tick - s.feedTick);
  return meals;
}

export function writeLink(bytes, i, s, tick, marks) {
  const start = i * LINK_BYTES;
  // Rigid construction aids and synthetic fixtures may lack a living surface.
  if (s.girth === undefined) {
    bytes.fill(0, start, start + LINK_BYTES);
    return marks;
  }
  bytes[start] = 1 + Math.round(254 * s.girth);
  bytes[start+1] = Math.round(15 * s.flex) * 16 + Math.round(15 * s.conductivity);
  bytes[start+2] = unit(s.armor);
  bytes[start+3] = unit(s.coat ?? s.armor);
  bytes[start+4] = unit(s.barb);
  bytes[start+5] = unit(s.venom);
  bytes[start+6] = unit(s.venomStock);
  bytes[start+7] = unit(s.photo);

  // Permanent injury follows the most recent fiber cut. A later hit can
  // scrape coating elsewhere on the same span without moving that wound.
  const torn = s.fray > 0 && s.frayAt !== undefined;
  const cut = s.cutTick !== undefined && tick - s.cutTick < HIT_TICKS;
  const sting = s.stingTick !== undefined && tick - s.stingTick < HIT_TICKS;
  if (torn || cut || sting) {
    (marks ??= []).push(i, torn ? at(s.frayAt) : -1,
      cut ? at(s.cutAt) : -1, cut ? tick - s.cutTick : -1,
      sting ? at(s.stingAt) : -1, sting ? tick - s.stingTick : -1);
  }
  return marks;
}

function validHit(at, age, tick) {
  return at === -1 ? age === -1 :
    Number.isInteger(at) && at >= 0 && at <= 255 &&
    Number.isInteger(age) && age >= 0 && age < HIT_TICKS && age <= tick;
}

function readDamage(rows, bytes, tick) {
  if (rows === undefined) return;
  if (!bytes || !Array.isArray(rows) || !rows.length || rows.length % MARK ||
      rows.length > MARK * bytes.length / LINK_BYTES) throw Error('Invalid connection marks.');
  const map = new Map();
  let previous = -1;
  for (let k = 0; k < rows.length; k += MARK) {
    const i = rows[k], fray = rows[k+1], cut = rows[k+2], sting = rows[k+4];
    if (!Number.isSafeInteger(i) || i <= previous || !bytes[i * LINK_BYTES] ||
        !Number.isInteger(fray) || fray < -1 || fray > 255 ||
        !validHit(cut, rows[k+3], tick) || !validHit(sting, rows[k+5], tick) ||
        (fray === -1 && cut === -1 && sting === -1)) throw Error('Invalid connection mark.');
    previous = i;
    map.set(i, {
      frayAt: fray < 0 ? undefined : fray / 255,
      cutAt: cut < 0 ? undefined : cut / 255,
      cutTick: cut < 0 ? undefined : tick - rows[k+3],
      stingAt: sting < 0 ? undefined : sting / 255,
      stingTick: sting < 0 ? undefined : tick - rows[k+5],
    });
  }
  return map;
}

// A mouth can eat while its coat is being struck. Merge by the same
// frame-local index so all marks travel with the current endpoints.
export function readLinkMarks(rows, bytes, tick, mouth, meals) {
  let map = readDamage(rows, bytes, tick);
  if (meals === undefined) return map;
  if (!mouth || !Array.isArray(meals) || !meals.length || meals.length % 3 ||
      meals.length > 3 * mouth.length) throw Error('Invalid connection meals.');
  map ??= new Map();
  let previous = -1;
  for (let k = 0; k < meals.length; k += 3) {
    const i = meals[k], pos = meals[k+1], age = meals[k+2];
    if (!Number.isSafeInteger(i) || i <= previous || !mouth[i] || !bytes?.[i * LINK_BYTES] ||
        pos === -1 || !validHit(pos, age, tick)) throw Error('Invalid connection meal.');
    previous = i;
    const mark = map.get(i) ?? {};
    mark.feedAt = pos / 255;
    mark.feedTick = tick - age;
    map.set(i, mark);
  }
  return map;
}

export function readLink(s, bytes, i, marks, mouth) {
  const start = i * LINK_BYTES;
  if (bytes?.[start]) {
    s.girth = (bytes[start]-1) / 254;
    s.flex = (bytes[start+1] >> 4) / 15;
    s.conductivity = (bytes[start+1] & 15) / 15;
    s.armor = bytes[start+2] / 255;
    s.coat = bytes[start+3] / 255;
    s.barb = bytes[start+4] / 255;
    s.venom = bytes[start+5] / 255;
    s.venomStock = bytes[start+6] / 255;
    s.photo = bytes[start+7] / 255;
    s.mouth = mouth ? mouth[i] / 255 : undefined;
  } else if (s.girth !== undefined) {
    s.girth = s.flex = s.conductivity = s.armor = s.coat = undefined;
    s.barb = s.venom = s.venomStock = s.photo = s.mouth = undefined;
  }
  const mark = marks?.get(i);
  if (mark || s.frayAt !== undefined || s.cutTick !== undefined || s.stingTick !== undefined || s.feedTick !== undefined) {
    s.frayAt = mark?.frayAt;
    s.cutAt = mark?.cutAt;
    s.cutTick = mark?.cutTick;
    s.stingAt = mark?.stingAt;
    s.stingTick = mark?.stingTick;
    s.feedAt = mark?.feedAt;
    s.feedTick = mark?.feedTick;
  }
}
