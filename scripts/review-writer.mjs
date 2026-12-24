import { randomUUID } from 'node:crypto';
import { chromeGroupEncoder } from './inspection-groups.mjs';
import { open, link, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { extractTissue, tissueField } from '../sim-server/public/observatory/recordedTissue.mjs';
import { filterMaps, mapTag } from '../sim-server/public/observatory/reviewMaps.mjs';
import { recordingJSON } from '../sim-server/public/observatory/reviewTrail.mjs';
import { packView, inspectView } from '../sim-server/public/observatory/viewPacket.mjs';
import {
  identity,
  groupSize,
  reviewLimits as limits,
  reviewMagic,
} from '../sim-server/public/observatory/reviewFile.mjs';

const compress = promisify(gzip);
const json = (data) => Buffer.from(JSON.stringify(data));

// Prefer a complete frame. If space runs out, preserve any tissue receipt
// that would have fit before adding the optional strike history. Omit whole
// observations only, so a partial list can never look like a complete one.
export function reviewDescription(packet, limit = limits.description) {
  const description = json(packet);
  if (description.byteLength <= limit) return { description };
  const field = tissueField(packet.meta.rules), reason = 'description size limit';
  if (packet.interceptions !== undefined) {
    const { interceptions, ...prior } = packet;
    return { ...reviewDescription(prior, limit), interceptionsSkipped: reason };
  }
  if (packet.sharedSeeds !== undefined) {
    const { sharedSeeds, ...prior } = packet;
    return { ...reviewDescription(prior, limit), sharedSeedsSkipped: reason };
  }
  if (packet.selfHits !== undefined) {
    const { selfHits, ...prior } = packet;
    return { ...reviewDescription(prior, limit), selfHitsSkipped: reason };
  }
  // Transient thorn marks should not displace other activity history.
  if (packet.thornHits !== undefined) {
    const { thornHits, ...prior } = packet;
    return { ...reviewDescription(prior, limit), thornHitsSkipped: reason };
  }
  if (packet.growthReturns !== undefined) {
    const { growthReturns, ...prior } = packet;
    return { ...reviewDescription(prior, limit), growthReturnsSkipped: reason };
  }
  // The finder index can be omitted. Selected inspectors still contain
  // the actual joint references for this frame.
  if (packet.mountedSites !== undefined) {
    const { mountedSites, ...prior } = packet;
    return { ...reviewDescription(prior, limit), mountedSitesSkipped: reason };
  }
  // Keep the physical edges even when optional allele labels cannot fit.
  if (packet.tipReaches !== undefined) {
    const { tipReaches, ...prior } = packet;
    return { ...reviewDescription(prior, limit), tipReachesSkipped: reason };
  }
  // A transient mark must never displace the older tissue and bite records.
  if (packet.branchLosses !== undefined) {
    const { branchLosses, ...prior } = packet;
    return { ...reviewDescription(prior, limit), branchLossesSkipped: reason };
  }
  if (packet.fieldForces !== undefined) {
    const { fieldForces, ...prior } = packet;
    return { ...reviewDescription(prior, limit), fieldForcesSkipped: reason };
  }
  if (packet.affinityRows !== undefined) {
    const { affinityRows, ...prior } = packet;
    return { ...reviewDescription({ ...prior, affinitySkipped: true }, limit), affinitySkipped: reason };
  }
  if (packet.surfacePulses !== undefined) {
    const { surfacePulses, ...prior } = packet;
    return { ...reviewDescription(prior, limit), surfacePulsesSkipped: reason };
  }
  const { biteFlow, [field]: tissue, ...base } = packet;
  if (biteFlow !== undefined && tissue !== undefined) {
    const prior = json({ ...base, [field]: tissue });
    if (prior.byteLength <= limit) return { description: prior, biteFlowSkipped: reason };
    const strikes = json({ ...base, biteFlow });
    if (strikes.byteLength <= limit) return { description: strikes, tissueSkipped: reason };
  }
  const minimal = json(base);
  if (minimal.byteLength > limit) throw new Error('Review member exceeds its size limit.');
  return { description: minimal, ...(biteFlow !== undefined && { biteFlowSkipped: reason }),
    ...(tissue !== undefined && { tissueSkipped: reason }) };
}

// Limit both outstanding jobs and the total raw bytes awaiting a write.
// A single larger plane is compressed on its own. Inspector requests still
// run one at a time and the source stays paused through the last write.
const maxMembers = 16;
const maxRawBytes = 16 * 1024 ** 2;
function frameQueue(entry, write) {
  const queue = [];
  let pending = 0;
  async function commit() {
    const result = await queue.shift();
    if ('error' in result) throw result.error;
    const { size, zipped } = result;
    await write(zipped);
    entry.push(zipped.length, size);
    pending -= size;
  }
  async function member(data, limit, level = 1) {
    const size = data.byteLength;
    if (size > limit) throw new Error('Review member exceeds its size limit.');
    while (queue.length && (queue.length >= maxMembers || pending + size > maxRawBytes)) await commit();
    pending += size;
    // Observe rejections immediately, even when an earlier member is
    // still pending. A failed compressor never writes to the file.
    queue.push(compress(data, { level }).then(
      (zipped) => ({ size, zipped }),
      (error) => ({ error }),
    ));
    if (size > maxRawBytes) await commit();
  }
  async function finish() {
    while (queue.length) await commit();
  }
  // On an interrupted inspection or write, drain compression jobs only.
  // No background task owns the file or can write after abort.
  return { member, finish, settle: () => Promise.all(queue) };
}

export async function openReviewWriter(destination, publish = link) {
  const target = resolve(destination);
  const temporary = target + '.' + randomUUID() + '.part';
  const file = await open(temporary, 'wx', 0o600);
  const frames = [];
  let signature,
    closed = false,
    failed = false,
    bytes = 0;
  async function write(buffer) {
    await file.writeFile(buffer);
    bytes += buffer.byteLength;
  }
  async function capture(world) {
    if (closed || failed) throw new Error('Recording is no longer writable.');
    failed = true;
    const before = bytes;
    const { buffers, ...packet } = world.snapshot
      ? await world.snapshot(null, true)
      : packView(world, null, undefined, { exactGeometry: true }).packet;
    const { tick } = packet.meta;
    const key = JSON.stringify(identity(packet.meta, packet.fluid));
    signature ??= key;
    if (key !== signature) throw new Error('Snapshots have incompatible world settings.');
    if (!Number.isSafeInteger(tick) || tick < 0 || tick <= (frames.at(-1)?.[0] ?? -1))
      throw new Error('Select snapshots from one run in strictly increasing tick order.');
    // A separate optional field keeps older readers and the live geometry
    // layout intact. Only recordings pay to collect blueprint provenance.
    const field = tissueField(packet.meta.rules);
    if (packet.meta.rules >= 24) {
      packet[field] = world.snapshot
        ? await world.recordedTissue?.()
        : Buffer.from(extractTissue(world.population, packet.meta.rules)).toString('base64');
    }
    const entry = [tick];
    const { description, ...omissions } = reviewDescription(packet);
    const batch = frameQueue(entry, write);
    try {
      await batch.member(description, limits.description);
      const maps = Buffer.from(buffers[0]);
      if (maps.length > limits.maps) throw new Error('Review member exceeds its size limit.');
      await batch.member(filterMaps(maps, packet.counts.cells), limits.maps + mapTag.length);
      await batch.member(Buffer.from(buffers[1]), limits.geometry);
      for (let i = 0; i < packet.counts.bodies; i += groupSize) {
        const end = Math.min(packet.counts.bodies, i + groupSize);
        const encode = world.snapshot && chromeGroupEncoder(world.inspectGroup);
        if (encode) {
          // Chrome has checked and serialized the complete group already.
          await batch.member(Buffer.from(await encode(i, end, limits.group)), limits.group, 4);
          continue;
        }
        const group = [];
        if (world.snapshot) {
          if (!world.inspectGroup) throw new Error('This runner cannot export groups of inspectors.');
          group.push(...(await world.inspectGroup(i, end)));
        } else {
          for (let j = i; j < end; j++) group.push(inspectView(world, world.population[j].id, false));
        }
        if (group.length !== end - i || group.some((detail) => !detail))
          throw new Error('Missing organism inspection in recording.');
        await batch.member(Buffer.from(recordingJSON(group, limits.group)), limits.group, 4);
      }
      await batch.finish();
    } finally {
      await batch.settle();
    }
    if (world.tick !== tick) throw new Error('The world advanced during recording.');
    frames.push(entry);
    failed = false;
    return { tick, bodies: packet.counts.bodies, bytes: bytes - before, ...omissions };
  }
  async function abort() {
    if (closed) return;
    closed = true;
    try {
      await file.close();
    } finally {
      await unlink(temporary);
    }
  }
  async function finish() {
    if (closed || failed || !frames.length) throw new Error('No complete recording to publish.');
    try {
      const directory = json(frames);
      if (directory.length > limits.directory) throw new Error('Review directory is too large.');
      const tail = Buffer.alloc(4 + reviewMagic.length);
      tail.writeUInt32LE(directory.length);
      tail.write(reviewMagic, 4);
      await write(directory);
      await write(tail);
      await file.sync();
      await file.close();
      await publish(temporary, target);
      return { file: target, samples: frames.length, bytes };
    } finally {
      await abort();
    }
  }
  return { capture, abort, finish };
}
