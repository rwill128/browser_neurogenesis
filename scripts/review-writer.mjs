import { randomUUID } from 'node:crypto';
import { open, link, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { extractTissue } from '../sim-server/public/observatory/recordedTissue.mjs';
import { packView, inspectView } from '../sim-server/public/observatory/viewPacket.mjs';
import {
  identity,
  groupSize,
  reviewLimits as limits,
  reviewMagic,
} from '../sim-server/public/observatory/reviewFile.mjs';

const compress = promisify(gzip);
const json = (data) => Buffer.from(JSON.stringify(data));

// Keep one inspector block in flight at a time. The source world remains
// still until all observation data have been copied. Nothing is stepped.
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
  async function member(entry, data, limit) {
    if (data.byteLength > limit) throw new Error('Review member exceeds its size limit.');
    const zipped = await compress(data, { level: 1 });
    await write(zipped);
    entry.push(zipped.length, data.byteLength);
  }
  async function capture(world) {
    if (closed || failed) throw new Error('Recording is no longer writable.');
    failed = true;
    const before = bytes;
    const { buffers, ...packet } = world.snapshot
      ? await world.snapshot(null)
      : packView(world, null, undefined, { exactGeometry: true }).packet;
    const { tick } = packet.meta;
    const key = JSON.stringify(identity(packet.meta, packet.fluid));
    signature ??= key;
    if (key !== signature) throw new Error('Snapshots have incompatible world settings.');
    if (!Number.isSafeInteger(tick) || tick < 0 || tick <= (frames.at(-1)?.[0] ?? -1))
      throw new Error('Select snapshots from one run in strictly increasing tick order.');
    // A separate optional field keeps older readers and the live geometry
    // layout intact. Only recordings pay to collect blueprint provenance.
    if (packet.meta.rules >= 24) {
      packet.tissueV1 = world.snapshot
        ? await world.recordedTissue?.()
        : Buffer.from(extractTissue(world.population)).toString('base64');
    }
    const entry = [tick];
    let description = json(packet);
    const skippedTissue = description.byteLength > limits.description && packet.tissueV1 !== undefined;
    if (skippedTissue) {
      // Preserve a large recording even if the optional assay cannot fit.
      delete packet.tissueV1;
      description = json(packet);
    }
    await member(entry, description, limits.description);
    await member(entry, Buffer.from(buffers[0]), limits.maps);
    await member(entry, Buffer.from(buffers[1]), limits.geometry);
    for (let i = 0; i < packet.counts.bodies; i += groupSize) {
      const end = Math.min(packet.counts.bodies, i + groupSize);
      const group = [];
      if (world.snapshot) {
        if (!world.inspectGroup) throw new Error('This runner cannot export groups of inspectors.');
        group.push(...(await world.inspectGroup(i, end)));
      } else {
        for (let j = i; j < end; j++) group.push(inspectView(world, world.population[j].id));
      }
      if (group.length !== end - i || group.some((detail) => !detail))
        throw new Error('Missing organism inspection in recording.');
      await member(entry, json(group), limits.group);
    }
    if (world.tick !== tick) throw new Error('The world advanced during recording.');
    frames.push(entry);
    failed = false;
    const result = { tick, bodies: packet.counts.bodies, bytes: bytes - before };
    if (skippedTissue) result.tissueSkipped = 'description size limit';
    return result;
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
