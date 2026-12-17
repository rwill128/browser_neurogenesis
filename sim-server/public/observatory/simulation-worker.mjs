import { createBasin, DT, worldScales } from './world.mjs';
import { loadStream, saveStream } from './checkpoints.mjs';
import { packView } from './viewPacket.mjs';

// All mutations, including brushes, checkpoints and single steps, are
// serialized at complete tick boundaries. The display can fall behind without
// dropping a physics step or queuing unbounded copies of a growing world.
export function installSimulationWorker(port) {
  let world,
    selected = null,
    playing = false,
    speed = 1;
  let inFlight = false,
    dirty = false,
    spare,
    timer,
    deadline = 0,
    visible = true;
  // Yield between ticks so incoming commands are serviced. Under load there
  // is no reason to add a nested timer's minimum delay to every tick.
  let wake;
  function processTick() {
    timer = undefined;
    enqueue({ op: 'tick' });
  }
  let queue = Promise.resolve();
  const reply = (id, value) => port.postMessage({ id, value });
  const progress = (id) => (fraction) => port.postMessage({ id, fraction });
  const viable = () => world.population.length || world.dispersal.motes.some((m) => m.kind === 'seed');

  function display(reset = false) {
    if (!world || !dirty || (!reset && (inFlight || (!visible && playing)))) return;
    const { packet, transfer } = packView(world, selected, spare);
    spare = undefined;
    dirty = false;
    inFlight = true;
    port.postMessage({ packet, reset }, transfer);
  }

  function schedule() {
    if (!playing || timer !== undefined || !world || !viable()) return;
    const wait = deadline - performance.now();
    if (wait > 0) {
      timer = setTimeout(processTick, wait);
    } else {
      if (!wake) {
        wake = new MessageChannel();
        wake.port1.onmessage = processTick;
        wake.port1.unref?.();
      }
      timer = null;
      wake.port2.postMessage(null);
    }
  }

  async function apply(message) {
    const { op, id } = message;
    switch (op) {
      case 'start':
      case 'load': {
        const prior = world;
        const maxScale = worldScales.at(-1);
        if (op === 'start' && message.options.scale > maxScale)
          throw new Error('Start this size with the headless runner and attach the viewer.');
        world =
          op === 'start'
            ? await createBasin(message.options)
            : await loadStream(message.file.stream(), progress(id), { maxScale });
        playing = false;
        selected = null;
        dirty = true;
        display(true);
        prior?.dispose();
        break;
      }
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
        if (!playing && timer != null) {
          clearTimeout(timer);
          timer = undefined;
        }
        break;
      case 'display':
        visible = message.visible;
        break;
      case 'tick':
      case 'step':
        if ((op === 'step' || playing) && viable()) {
          deadline = performance.now() + (DT * 1000) / speed;
          world.step();
          // A complete field is available to all bodies on the next tick,
          // even when the tab has no paint callbacks.
          await world.fluid.settled();
          dirty = true;
        }
        break;
      case 'brush':
        world.brush(...message.args);
        dirty = true;
        break;
      case 'controls':
        Object.assign(world.controls, message.patch);
        dirty = true;
        break;
      case 'inspect':
        if (selected !== message.body) {
          selected = message.body;
          dirty = true;
        }
        break;
      case 'recycle':
        inFlight = false;
        spare = message.buffers;
        break;
      default:
        throw new Error('Unknown simulation command');
    }
    display();
    if (id) reply(id, world.tick);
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
