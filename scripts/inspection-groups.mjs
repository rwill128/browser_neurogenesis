// Only a browser producer registered here may supply an encoded recording
// group. A wrapped or replaced inspectGroup still uses normal host checks.
const encoders = new WeakMap();
export function chromeGroupEncoder(inspectGroup) {
  return encoders.get(inspectGroup);
}

export function chromeInspectors(world) {
  const send = (start, end, recording, limit) =>
    world.evaluate(
      async (w, [start, end, recording, limit]) => {
        if (!w.fluid.solver) throw new Error('WebGPU device lost before inspection.');
        const { inspectView } = await import('./observatory/viewPacket.mjs');
        const group = w.population.slice(start, end).map((b) => inspectView(w, b.id, !recording));
        // Check completeness before encoding. A sparse entry would serialize
        // as null, so iterate every index, including any holes.
        if (recording) {
          if (group.length !== end - start) throw new Error('Missing organism inspection in recording.');
          for (const detail of group)
            if (!detail) throw new Error('Missing organism inspection in recording.');
          const { recordingJSON } = await import('./observatory/reviewTrail.mjs');
          return recordingJSON(group, limit);
        }
        return JSON.stringify(group);
      },
      [start, end, recording, limit],
    );
  // The interactive viewer still consumes ordinary arrays. Recording
  // reuses the same JSON string, without reconstructing every inspector.
  const inspect = async (start, end) => JSON.parse(await send(start, end, false));
  encoders.set(inspect, (start, end, limit) => send(start, end, true, limit));
  return inspect;
}
