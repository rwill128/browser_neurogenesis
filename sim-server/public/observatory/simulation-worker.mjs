import { sameFeatures } from './worldFeatures.mjs';
import { validEyeSetting } from './dimensions.mjs';
import { recoveryCycle } from './recoveryCycle.mjs';
import { pairedTrial } from './pairedTrial.mjs';
import { createBasin, DT, maxBrowserScale } from './world.mjs';
import { loadStream, saveStream } from './checkpoints.mjs';
import { inspectView, packLiveView } from './viewPacket.mjs';
import { bodyWorkerCount, enableParallelDrift } from './parallelDrift.mjs';
import { enableParallelFlow } from './parallelFlow.mjs';

// All mutations, including brushes, checkpoints and single steps, are
// serialized at complete tick boundaries. The display can fall behind without
// dropping a physics step or queuing unbounded copies of a growing world.
export function installSimulationWorker(port, recoveryOptions) {
  const recovery = recoveryCycle(enqueue, status => port.postMessage({ recovery: status }), recoveryOptions);
  let world,
    parallel = false,
    selected = null,
    playing = false,
    speed = 1;
  let inFlight = false,
    dirty = false,
    snapshot = 0,
    spare,
    timer,
    deadline = 0,
    nextDisplay = 0,
    visible = true;
  // Yield between ticks so incoming commands are serviced. Under load there
  // is no reason to add a nested timer's minimum delay to every tick.
  let wake, sendFromFirst = false;
  function processTick() {
    // A display or a save can still be awaiting its worker when this
    // wake-up fires. Keep the slot occupied until the tick actually
    // starts, or each completion can enqueue a second clock.
    timer = null;
    enqueue({ op: 'tick' });
  }
  let queue = Promise.resolve();
  const reply = (id, value) => port.postMessage({ id, value });
  const progress = (id) => (fraction) => port.postMessage({ id, fraction });
  const viable = () => world.population.length || world.planFloor?.enabled ||
    world.dispersal.motes.some((m) => m.kind === 'seed');

  async function display(reset = false) {
    if (!world || !dirty || (!reset && (inFlight || (!visible && playing)))) return;
    // At fast-forward speeds the screen can consume far fewer snapshots
    // than the solver can produce. Only defer ordinary running frames.
    // Terminal ticks, edits, selections and the final pause always drain.
    if (playing && speed > 1 && !reset) {
      const now = performance.now();
      if (now < nextDisplay && viable()) return;
      nextDisplay = now + 1000 / 30;
    }
    const { packet, transfer } = await packLiveView(world, selected, spare);
    spare = undefined;
    dirty = false;
    inFlight = true;
    const supportsAncestry = typeof world.pinAncestry === 'function' && typeof world.clearAncestry === 'function';
    // Never reset this identity. Two worlds, brush edits or censuses can
    // have the same tick and still require a complete replacement.
    const supportsPassages = typeof world.startPassages === 'function';
    port.postMessage({ packet, reset, supportsAncestry, supportsPassages, snapshot: ++snapshot }, transfer);
  }

  function schedule() {
    if (!playing || timer !== undefined || !world || !viable()) return;
    const wait = deadline - performance.now();
    if (wait > 0) {
      timer = setTimeout(processTick, wait);
    } else {
      if (!wake) {
        wake = new MessageChannel();
        wake.port1.onmessage = wake.port2.onmessage = processTick;
        wake.port1.unref?.();
        wake.port2.unref?.();
      }
      timer = null;
      // Posting back to the port being drained can run 1,000 consecutive
      // callbacks in Node before a pause, recovery timer or frame can run.
      // Wake the other end on each overrun, still one full tick at a time.
      const sender = sendFromFirst ? wake.port1 : wake.port2;
      sendFromFirst = !sendFromFirst;
      sender.postMessage(null);
    }
  }

  async function apply(message) {
    const { op, id } = message;
    let result;
    switch (op) {
      case 'compare':
        if (world) throw new Error('Use a separate comparison worker.');
        return reply(id,await pairedTrial(message.file,message.options,
          value=>port.postMessage({id,progress:value})));
      case 'start':
      case 'recover':
      case 'load': {
        const prior = world;
        const maxScale = maxBrowserScale;
        if (op === 'start' && message.options.scale > maxScale(message.options.habitat))
          throw new Error('Start this size with the headless runner and attach the viewer.');
        if (op === 'recover') {
          ({ world, result } = await recovery.restore(message.runId, progress(id), { maxScale }));
        } else {
          const next = op === 'start'
            ? await createBasin({ planFloorEnabled: true, ...message.options })
            : await loadStream(message.file.stream(), progress(id), { maxScale, startEpochs: message.startEpochs });
          if (op === 'load' && message.expected) {
            const expected = message.expected;
            if (next.tick < expected.start || (expected.tick !== undefined && next.tick !== expected.tick) ||
                next.bodyScale !== (expected.bodyScale ?? 1) || !sameFeatures(next,expected) ||
                !validEyeSetting(expected.spawnEyes,expected.rules) || next.spawnEyes !== (expected.spawnEyes ?? true) ||
                next.scale !== expected.scale || next.seed !== expected.seed || next.habitat !== expected.habitat ||
                next.rules !== expected.rules || next.fluid.backend !== expected.backend) {
              next.dispose();
              throw new Error('The returned checkpoint does not match the background world.');
            }
            parallel = !!message.parallel;
          }
          world = next;
          if (prior) await recovery.disable().catch(() => {});
        }
        if (op === 'start') parallel = !!message.options.parallel;
        // A scheduling preference belongs to the session, never to a genome
        // or save. Reattach only after the complete incoming state is bound.
        if (parallel && world.fluid.solver && globalThis.crossOriginIsolated) {
          const flow = await enableParallelFlow(world);
          await enableParallelDrift(world, bodyWorkerCount(world));
          world.fluid.waterWorker = flow;
        }
        playing = false;
        selected = null;
        dirty = true;
        await display(true);
        prior?.dispose();
        break;
      }
      case 'listRecovery':
        return reply(id, await recovery.list());
      case 'enableRecovery':
        return reply(id, await recovery.enable(world, progress(id)));
      case 'writeRecovery':
        return reply(id, await recovery.write(world, progress(id)));
      case 'disableRecovery':
        return reply(id, await recovery.disable());
      case 'deleteRecovery':
        return reply(id, await recovery.remove(message.runId));
      case 'recoveryDue':
        await recovery.auto(world, message.ticket);
        break;
      case 'release':
        playing = false;
        if (timer != null) clearTimeout(timer);
        wake?.port1.close();
        wake?.port2.close();
        await recovery.close();
        world?.dispose();
        port.close?.();
        return;
      case 'save': {
        const stream = saveStream(world, progress(id));
        if (!message.destination) return reply(id, await new Response(stream).blob());
        await stream.pipeTo(message.destination);
        break;
      }
      case 'clock':
        playing = message.playing;
        speed = message.speed;
        deadline = 0;
        if (timer != null) {
          clearTimeout(timer);
          timer = undefined;
        }
        break;
      case 'display':
        visible = message.visible;
        break;
      case 'progress':
        // A read-only counter must never trigger a display or reset its deadline.
        return reply(id, { tick: world.tick, population: world.population.length, playing, viable: !!viable() });
      case 'tick':
      case 'step':
        if (op === 'tick') timer = undefined;
        if ((op === 'step' || playing) && viable()) {
          deadline = performance.now() + (DT * 1000) / speed;
          world.step();
          // A complete field is available to all bodies on the next tick,
          // even when the tab has no paint callbacks.
          await world.fluid.settled();
          recovery.changed();
          dirty = true;
        }
        break;
      case 'brush':
        world.brush(...message.args);
        recovery.changed();
        dirty = true;
        break;
      case 'controls':
        Object.assign(world.controls, message.patch);
        recovery.changed();
        dirty = true;
        break;
      case 'planFloor':
        world.setPlanFloor(message.enabled, message.minimum);
        recovery.changed();
        dirty = true;
        break;
      case 'inspect':
        if (selected !== message.body) {
          selected = message.body;
          // An unchanged paused frame already owns every cell, spring and
          // field. Avoid repacking them for each new inspector or deselection.
          // A pending edit or an older viewer must take the full packet path.
          if (!playing && !dirty && snapshot && message.snapshot === snapshot)
            port.postMessage({ snapshot, inspection: inspectView(world, selected) });
          else dirty = true;
        }
        break;
      case 'pinAncestry':
      case 'clearAncestry':
      case 'startPassages':
        // Observer state affects the checkpoint and displayed snapshot even
        // at the same paused tick. A rejected request must not dirty either.
        if (Object.hasOwn(message, 'at')) throw new Error('Observations start at the current tick.');
        world[op]();
        recovery.changed();
        dirty = true;
        break;
      case 'recycle':
        inFlight = false;
        spare = message.buffers;
        break;
      default:
        throw new Error('Unknown simulation command');
    }
    // Reset before testing backpressure. If the previous packet is still
    // in flight, its recycle must also be able to publish this request.
    if (op !== 'tick' && op !== 'recycle') nextDisplay = 0;
    await display();
    if (id) reply(id, result ?? world.tick);
    schedule();
  }

  function enqueue(message) {
    queue = queue
      .then(() => apply(message))
      .catch((error) => {
        if (!message.id || message.op === 'start') playing = false;
        port.postMessage({ id: message.id, error: error.message || String(error) });
        schedule();
      });
  }
  port.onmessage = ({ data }) => enqueue(data);
}
