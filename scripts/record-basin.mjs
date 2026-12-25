#!/usr/bin/env node
/**
 * Render the live spring simulation to H.264 without a wall-clock screencast.
 * Requires Chrome, playwright-core (sim-server dev dependency), and ffmpeg.
 * node scripts/record-basin.mjs --scale 8 --seconds 12 --camera reveal \
 *   --out artifacts/basin.mp4 --metadata artifacts/basin.json
 * At 30 fps with two ticks per frame the film runs at 1× simulation speed.
 * At 60 fps choose one tick per frame. One tick at 30 fps is half speed.
 */
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';
import { preyModes } from '../sim-server/public/observatory/preyTrial.mjs';
import { watchToken } from '../sim-server/public/observatory/remote-session.mjs';
import { supervisedChrome } from './supervise-chrome.mjs';
import { TOUCH_RULES } from '../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import { createHash } from 'node:crypto';
import { browserScales, DEFAULT_HABITAT, defaultHabitatForRules } from '../sim-server/public/observatory/world.mjs';
import { DEFAULT_CONTROLLER, GENETIC_TISSUE_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';

const defaults = {
  out: 'artifacts/basin.mp4', camera: 'reveal', scale: '8', 'body-scale': '1', seed: '1321',
  width: '1440', height: '1056', seconds: '12', fps: '30', start: '0', span: '150',
};
// Keep the capability out of argv, logs, output metadata and child environments.
if (process.argv.slice(2).some(value => value.includes('#watch=')))
  throw new Error('Use --watch and supply the link through BASIN_WATCH_URL.');
const { values, tokens } = parseArgs({
  tokens: true,
  options: {
    habitat: { type: 'string' }, parallel: { type: 'boolean' },
    'prey-pair': { type:'string' }, 'prey-mode': { type:'string' },
    'sight-pair': { type: 'string' }, 'mute-body-input': { type: 'boolean' }, bearing: {type:'string'},
    'kin-pair': { type: 'string' }, 'kin-cell': { type: 'string' }, 'flip-kin': { type: 'boolean' },
    ...Object.fromEntries(Object.entries(defaults).map(([name, value]) => [name, { type: 'string', default: value }])),
    'growth-site': { type: 'string' }, command: { type: 'string' }, joint: { type: 'string' }, shell: { type: 'string' },
    rules: { type: 'string' }, controller: { type: 'string' }, 'ticks-per-frame': { type: 'string' }, resume: { type: 'string' }, follow: { type: 'string' }, metadata: { type: 'string' },
    x: { type: 'string' }, y: { type: 'string' }, 'grip-control': { type: 'string' },
    'partner-mouth': { type: 'string' }, 'family-child': { type: 'string' }, brace: { type: 'string' },
    tip: { type: 'string' }, mature: { type: 'string' }, touch: { type: 'string' },
    partner: { type: 'string' }, watch: { type: 'boolean' }, eyes: { type: 'boolean' }, dyes: { type: 'boolean' }, 'field-organs': { type: 'boolean' }, plans: { type: 'string' }, bites: { type: 'boolean' }, ffmpeg: { type: 'string' }, cpu: { type: 'boolean' }, quiet: { type: 'boolean' }, help: { type: 'boolean' },
  },
});
if (values.help) {
  console.log(`Usage: node scripts/record-basin.mjs [options]
  --parallel         Use the browser worker count for a private WebGPU recording.
  --out FILE.mp4    --metadata FILE.json    --ffmpeg PATH    --quiet
  --body-scale 1    Creature size, 1 or 0.5 (new worlds only)
  --dyes            Enable dye emitters and dye chemistry.
  --field-organs    Allow attractors and repulsors in a new world.
  --plans LIST      Comma-separated body plans (segmented,radial,bilateral,free). Freeform is opt-in.
  --eyes            Allow eye cells in a new world. Earlier rules always allow eyes.
  --scale 8         --habitat ${DEFAULT_HABITAT}    --seed 1321      --cpu (fluid)
  --rules N                      Use historical simulation rules for a new world.
  --controller genetic|adaptive|neural    New recordings default to ${DEFAULT_CONTROLLER}, as in the browser.
                    Earlier --rules keep the original recording defaults.
  --watch           Read BASIN_WATCH_URL for a paused --viewer --forever runner.
                    Capture every tick and leave it paused. Use --fps 60 for real time.
  --resume FILE.ngz   Open a saved world instead of specifying --seed, --scale, --body-scale, --habitat or --cpu.
  --seconds 12      --fps 30                 --ticks-per-frame 2
  --width 1440      --height 1056            --start 0 (warm-up ticks)
  --camera reveal|fit|follow|fixed           --follow ID     --span 150 (close view, world units)
  --joint N         With --camera follow --follow ID, trace row N of Elastic joints by its
                    material identity, starting with row 1. Use only one recording overlay.
  --command LABEL   With --camera follow --follow ID, track one sampled command by its initial
                    Sensory history label (for example "Swimmer 1"). Keep the same motor after growth.
  --touch N         Compare a swimmer or jet's contact effort with the shared response on the same
                    sample. Use cell N (1-based after --start), --camera follow and --follow ID.
                    Local R168+ adaptive or genetic worlds only.
  --growth-site N   With --camera follow --follow ID, mark the latest build of a cyclic site
                    or the site's living cells. Include a synchronized label and per-frame metadata.
  --shell LOCUS     Follow an R104 cell by the exact locus from audit-surfaces. Use --camera follow
                    --follow ID on a local run or save. Measure actual strikes from frame one onward.
  --bites           Show Natural view bite feedback and record each frame's recent transfers.
                    With --partner, include bites involving either animal, even by a third one.
                    Use a close view. In a local pair film each frame lists the fang contacts
                    on its tick. Use --ticks-per-frame 1 to capture every contact.
  --partner ID      With --camera follow --follow ID, track a second individual and all energy
                    transferred through their grips from the first recorded tick. Mark the most recent
                    seed the pair formed together during filming while it remains in the water.
  --grip-control closed|unclean|grip-only|apart   For --resume and --partner only.
                    Block energy exchange, cleaning, both services or all grips for this pair.
  --family-child ID  With --resume and --partner, show a second view of a living child of the
                    two subjects. Both views use the same world and tick.
  --partner-mouth N Follow the partner's Nth cell (1-based, must be a mouth at load).
                    Show loose food intake and portions of the first seed bitten by that
                    mouth during filming. Requires a private --resume recording.
  --brace original|support|control     Follow a wearing joint and the branch it supports.
                    Use only with --resume, --camera follow and --follow ID, without other overlays.
                    The experiment starts at load, before any --start ticks.
  --tip original|cost|support --mature TICK    Follow one tip at its absolute maturation tick.
                    Use only with --resume, --camera follow and --follow ID, without other overlays.
                    Recheck clearance after motion. Cost pays for material without adding a spring.
  --camera fixed --x X --y Y                Hold a site in world units. Clamp only at the map edges.
  --sight-pair ID,ID    Fixed camera only. Mark an observer and a second animal in an R191 rhythms world.
  --mute-body-input     With --sight-pair, mute only the first animal's local response to tissue eyes.
  --bearing normal|silent|reverse   R204 save with --sight-pair. Isolate the direct thrust response
                    of the first animal to sightings of the second. Keep all other responses.
  --bearing mask    Withhold the second animal's entire tissue image from the first.
  --prey-pair HUNTER,TARGET --prey-mode normal|off|no-thrust|no-jaw
                    Private fixed camera. Begin the control before warm-up. Save bite receipts in metadata.
  --kin-pair ID,ID --kin-cell N    Fixed view of a fang and a relative. Cell number starts at 1 in the first frame.
  --flip-kin            Reverse only this fang's recognition after the first frame in a private recording.
One simulation tick is 1/60 s. Standalone recordings default to real time.`);
  process.exit(0);
}
const localFollow = !values.watch && values.camera === 'follow' && values.follow?.trim() &&
  !['partner','family-child','partner-mouth','grip-control','growth-site','command','joint','shell','bites']
    .some(name => values[name] !== undefined);
const privateFollow = localFollow && values.resume?.trim();
if (values.touch !== undefined && (!localFollow || values.brace !== undefined || values.tip !== undefined ||
    values.mature !== undefined || Number(values.rules) < TOUCH_RULES || values.controller === 'neural'))
  throw Error('--touch requires a local R168+ adaptive or genetic world, --camera follow and --follow ID without other overlays.');
if ((values.tip !== undefined || values.mature !== undefined) &&
    (!privateFollow || !['original','cost','support'].includes(values.tip) || !values.mature?.trim() || values.brace !== undefined)) {
  throw new Error('--tip original|cost|support --mature TICK requires a private --resume, --camera follow and --follow ID without other overlays.');
}
if (values.brace !== undefined && (!privateFollow || !['original','support','control'].includes(values.brace))) {
  throw new Error('--brace original|support|control requires a private --resume, --camera follow and --follow ID without other overlays.');
}
if (values.rules !== undefined && (values.watch || values.resume))
  throw new Error('A recording of an existing world keeps its rules.');
if (values.controller !== undefined) {
  if (values.resume || values.watch) throw new Error('A recording of an existing world keeps its controller.');
  if (!['adaptive', 'genetic', 'neural'].includes(values.controller))
    throw new Error('Choose --controller adaptive, neural or genetic.');
}
let origin = 'http://localhost', token;
if (values.watch) {
  let link;
  try { link = new URL(process.env.BASIN_WATCH_URL); }
  catch { throw new Error('Provide BASIN_WATCH_URL for a paused runner.'); }
  delete process.env.BASIN_WATCH_URL;
  token = watchToken(link);
  if (!token || link.username || link.password || !link.port || link.pathname !== '/observatory/' || link.search)
    throw new Error('Expected a loopback Observatory watch link.');
  origin = link.origin;
  if (tokens.some(t => ['resume', 'seed', 'habitat', 'scale', 'body-scale', 'eyes', 'dyes', 'field-organs', 'plans', 'cpu'].includes(t.name)))
    throw new Error('The running world already defines its environment, anatomy options and solver.');
}
if (values.resume && tokens.some(t => ['seed','habitat','scale','body-scale','eyes','dyes','field-organs','plans','cpu'].includes(t.name)))
  throw new Error('A saved world already defines its environment, anatomy options and solver.');
if (values.resume && [values.out,values.metadata].some(path=>path && resolve(path)===resolve(values.resume)))
  throw new Error('The input checkpoint must have a separate path.');
const integer = (name, min = 1) => {
  const n = Number(values[name]);
  if (!Number.isSafeInteger(n) || n < min) throw new Error('Invalid --' + name);
  return n;
};
const bodyScale = Number(values['body-scale']);
if (bodyScale !== 1 && bodyScale !== .5) throw new Error('Choose --body-scale 1 or 0.5.');
const fps = integer('fps');
const ticksPerFrame = values['ticks-per-frame'] ? integer('ticks-per-frame') : values.watch ? 1 : 60 / fps;
if (values.parallel && (values.cpu || values.watch))
  throw new Error('--parallel requires a private WebGPU world.');
if (values.watch && ticksPerFrame !== 1) throw new Error('Linked recording captures one frame per tick.');
if (!Number.isInteger(ticksPerFrame)) throw new Error('For this frame rate, supply an integer --ticks-per-frame');
const frames = Math.round(Number(values.seconds) * fps);
const rules = values.rules === undefined ? undefined : integer('rules');
const options = {
  fps, frames, ticksPerFrame, linked: values.watch, resumed: values.watch ? undefined : Boolean(values.resume),
  ...(!values.resume && !values.watch && launchFeatures(values.dyes, values.plans, rules, values['field-organs'])),
  rules, spawnEyes: values.eyes, brace: values.brace,
  camera: values.camera, controller: values.controller, seed: integer('seed', 0),
  habitat: values.habitat ?? defaultHabitatForRules(rules),
  parallel:!!values.parallel, gpu: !values.cpu, start: integer('start', 0), scale: integer('scale'), bodyScale, span: Number(values.span),
  width: integer('width'), height: integer('height'), follow: values.follow == null ? null : integer('follow', 0),
};
if (!values.resume && !values.watch && options.controller === undefined) {
  // Preserve historical film commands, including the contact overlay's old default.
  options.controller = rules === undefined || rules >= GENETIC_TISSUE_RULES
    ? DEFAULT_CONTROLLER : values.touch !== undefined ? 'adaptive' : 'neural';
}
if (values.tip) Object.assign(options, {tip:values.tip, mature:integer('mature')});
if (values['prey-pair'] !== undefined || values['prey-mode'] !== undefined) {
  const raw=values['prey-pair']??'', ids=raw.split(',').map(Number);
  const mode=values['prey-mode']??'normal';
  if (!/^\d+,\d+$/.test(raw) || !ids.every(Number.isSafeInteger) || ids[0]===ids[1] ||
      !preyModes.includes(mode) || values.watch || values.cpu || values.camera!=='fixed' ||
      ['follow','kin-pair','sight-pair','partner'].some(k=>values[k]!==undefined))
    throw Error('--prey-pair needs two distinct IDs, a private WebGPU world, fixed camera and a prey mode.');
  options.preyPair=ids;
  options.preyMode=mode;
}
if (values['kin-pair'] !== undefined || values['kin-cell'] !== undefined || values['flip-kin']) {
  const raw=values['kin-pair']??'';
  const ids=raw.split(',').map(Number);
  if (!/^\d+,\d+$/.test(raw)||!ids.every(Number.isSafeInteger)||ids[0]===ids[1]||
      values.watch||values.camera!=='fixed'||values.bites||values.follow!==undefined||values['sight-pair']!==undefined)
    throw Error('--kin-pair requires two distinct IDs, fixed camera and a private world without other overlays');
  options.kinPair=ids;
  options.kinCell=integer('kin-cell');
  options.flipKin=!!values['flip-kin'];
}
if (values['sight-pair'] !== undefined || values['mute-body-input'] || values.bearing!==undefined) {
  const raw=values['sight-pair']??'';
  const ids=raw.split(',').map(Number);
  if (!/^\d+,\d+$/.test(raw)||!ids.every(Number.isSafeInteger)||ids[0]===ids[1]||
      values.watch||values.camera!=='fixed'||values.bites||values.follow!==undefined)
    throw Error('--sight-pair requires two distinct IDs, fixed camera and a private world');
  options.sightPair=ids;
  options.muteBodyInput=!!values['mute-body-input'];
  if(values.bearing!==undefined){
    if(!values.resume || options.muteBodyInput || !['normal','silent','reverse','mask'].includes(values.bearing))
      throw Error('--bearing requires a save and a single optical thrust condition');
    options.bearing=values.bearing;
  }
}
if (values.touch !== undefined) options.touch = integer('touch');
if (values['growth-site'] != null) {
  if (values.camera !== 'follow' || options.follow === null)
    throw new Error('--growth-site requires --camera follow and --follow ID.');
  options.growthSite = integer('growth-site');
}
if (values.command != null) {
  if (options.growthSite || !values.command.trim() || values.camera !== 'follow' || options.follow === null)
    throw new Error('--command requires a label, --camera follow and --follow ID, without --growth-site.');
  options.command = values.command.trim();
}
if (values.joint != null) {
  if (options.growthSite || options.command || values.camera !== 'follow' || options.follow === null)
    throw new Error('--joint requires --camera follow and --follow ID, without --command or --growth-site.');
  options.joint = integer('joint');
}
if (values.shell != null) {
  if (values.watch || options.growthSite || options.command || options.joint || !values.shell.trim() ||
      options.camera !== 'follow' || options.follow === null)
    throw new Error('--shell requires a local --camera follow and --follow ID, without other overlays.');
  options.shell = values.shell;
}
if (values.bites) {
  if (options.shell || options.growthSite || options.command || options.joint)
    throw new Error('--bites cannot be combined with another recording overlay.');
  options.bites = true;
}
if (values.partner !== undefined) {
  options.partner = integer('partner',0);
  if (options.camera!=='follow' || options.follow===null || options.follow===options.partner ||
      options.shell || options.growthSite || options.command || options.joint)
    throw Error('--partner needs --camera follow and two distinct IDs. Only --bites can share this overlay.');
}
if (values['grip-control']!==undefined) {
  if (!values.resume || values.watch || options.partner===undefined ||
      !['closed','unclean','grip-only','apart'].includes(values['grip-control']))
    throw Error('--grip-control requires closed, unclean, grip-only or apart, --resume and --partner.');
  options.gripControl=values['grip-control'];
}
if (values['family-child']!==undefined) {
  if (!values.resume || values.watch || options.partner===undefined)
    throw Error('--family-child requires --resume and --partner.');
  options.familyChild=integer('family-child',0);
}
if (values['partner-mouth']!==undefined) {
  if (!values.resume || values.watch || options.partner===undefined)
    throw Error('--partner-mouth requires --resume and --partner.');
  options.partnerMouth=integer('partner-mouth');
}
if (values.camera === 'fixed') {
  const x = Number(values.x), y = Number(values.y);
  if (!values.x?.trim() || !values.y?.trim() || !Number.isFinite(x) || !Number.isFinite(y) ||
      x < 0 || y < 0 || options.follow !== null) {
    throw new Error('A fixed camera needs --x and --y coordinates and cannot follow a body.');
  }
  options.site = { x, y };
} else if (values.x != null || values.y != null) {
  throw new Error('Coordinates require --camera fixed.');
}
if (!values.watch && !values.resume && !browserScales(options.habitat).includes(options.scale))
  throw new Error('Chrome recording supports --scale ' + browserScales(options.habitat).join(', ') + '.');
if (!Number.isSafeInteger(frames) || frames < 1 || !Number.isFinite(options.span) || options.span <= 0 ||
    options.width % 2 || options.height % 2 || !['fit', 'follow', 'reveal', 'fixed'].includes(options.camera)) {
  throw new Error('Choose a positive duration and span, even dimensions, and a camera listed in --help');
}

const out = resolve(values.out);
const temp = out + '.' + process.pid + '.partial.mp4';
if (!out.endsWith('.mp4') || (values.metadata && resolve(values.metadata) === out)) {
  throw new Error('Use an .mp4 output path and a separate metadata path');
}
await mkdir(dirname(out), { recursive: true });
const bundled = new URL('../artifacts/python/imageio_ffmpeg/binaries/', import.meta.url);
const binary = (await readdir(bundled).catch(() => [])).find(name => name.startsWith('ffmpeg-'));
const ffmpeg = values.ffmpeg || process.env.FFMPEG_PATH || (binary ? fileURLToPath(new URL(binary, bundled)) : 'ffmpeg');
const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true, ...supervisedChrome(), args: ['--enable-gpu'] });
let encoder;
try {
  const page = await browser.newPage();
  const root = new URL('../sim-server/public/', import.meta.url);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (values.watch && url.pathname === '/live' && route.request().method() === 'POST') return route.continue();
    const headers=options.parallel || options.bearing || options.preyPair ? {
      'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'
    } : {};
    if (url.pathname === '/') return route.fulfill({ headers,contentType: 'text/html', body: '<input type="file" hidden><canvas></canvas>' });
    if (!/\.(m?js)$/.test(url.pathname)) return route.abort();
    const file = new URL('.' + url.pathname, root);
    if (!file.href.startsWith(root.href)) return route.abort();
    await route.fulfill({ headers,contentType: 'text/javascript', body: await readFile(file) });
  });
  await page.goto(origin + '/');
  // A browser file input reads in bounded chunks. Never base64-encode a
  // multi-hundred-megabyte world through the Playwright protocol.
  if (values.resume) await page.setInputFiles('input',resolve(values.resume));
  const info = await page.evaluate(async opts => {
    const { createBasin, habitats, DT, maxBrowserScale } = await import('/observatory/world.mjs');
    const { makeRenderer } = await import('/observatory/renderer.mjs');
    if (!Object.hasOwn(habitats, opts.habitat)) throw new Error('Unknown habitat ' + opts.habitat);
    const { seed, habitat, scale, gpu, width: w, height: h } = opts;
    const canvas = document.querySelector('canvas');
    canvas.width = w;
    canvas.height = h;
    const renderer = makeRenderer(canvas);
    const gl = canvas.getContext('webgl2');
    if (!gl) throw new Error('Hardware WebGL2 required');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const hardware = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    if (/swiftshader|llvmpipe|software/i.test(hardware)) throw new Error('Software renderer: ' + hardware);
    const film = opts.growthSite ? await import('/observatory/growthFilm.mjs') : null;
    const response = opts.command ? await import('/observatory/responseFilm.mjs') : null;
    const sampleCommand = response?.followCommand(opts.command);
    const hinges = opts.joint ? await import('/observatory/jointFilm.mjs') : null;
    const tissue = opts.shell ? await import('/observatory/surfaceFilm.mjs') : null;
    const sampleJoint = hinges?.followJoint(opts.joint);
    let overlay = tissue?.surfaceOverlay(canvas, opts.follow) ?? hinges?.jointOverlay(canvas, opts.follow) ??
      response?.commandOverlay(canvas, opts.follow) ?? film?.growthOverlay(canvas, opts.follow);
    const remote = opts.linked
      ? await (await import('/observatory/remote-session.mjs')).openRecording(opts.token, overlay ? opts.follow : null)
      : null;
    const world = remote ? remote.view : opts.resumed
      ? await (await import('/observatory/checkpoints.mjs')).loadStream(
          document.querySelector('input').files[0].stream(), undefined, { maxScale: maxBrowserScale },
        )
      : await createBasin({ seed, habitat, scale, bodyScale: opts.bodyScale, spawnEyes: opts.spawnEyes, dyes: opts.dyes, fieldOrgans: opts.fieldOrgans, planKinds: opts.planKinds, planFloorEnabled: !!opts.planKinds, gpu, controller: opts.controller, rules: opts.rules });
    const originTick = world.tick;
    let lanes;
    if (opts.parallel || opts.bearing || opts.preyPair) {
      const {enableParallelFlow}=await import('/observatory/parallelFlow.mjs');
      const {bodyWorkerCount,enableParallelDrift}=await import('/observatory/parallelDrift.mjs');
      lanes=opts.parallel ? bodyWorkerCount(world) : 2;
      if (!await enableParallelFlow(world)||!await enableParallelDrift(world,lanes))
        throw Error('Could not start the WebGPU water and body workers');
    }
    if (opts.preyPair && !opts.preyPair.every(id=>world.living.has(id)))
      throw Error('Both animals must be alive at the start of the prey replay.');
    const prey=opts.preyPair && (await import('/observatory/preyTrial.mjs'))
      .preyTrial(world,...opts.preyPair,opts.preyMode);
    const sight=opts.sightPair ? (await import('/observatory/sightFilm.mjs'))
      .sightFilm(canvas,world,opts.sightPair,opts.muteBodyInput,opts.bearing) : null;
    let kin;
    const contact = opts.touch ? await import('/observatory/touchFilm.mjs') : null;
    let sampleTouch;
    if (contact) {
      contact.checkTouchWorld(world);
      overlay = contact.touchOverlay(canvas, opts.follow);
    }
    let trial;
    if (opts.brace || opts.tip) {
      if (remote || !opts.resumed || world.buffers || typeof world.step !== 'function')
        throw new Error('Growth trials require a private copy of a saved world.');
    }
    if (opts.tip) {
      if (opts.mature <= originTick || opts.mature > originTick + opts.start + (opts.frames-1)*opts.ticksPerFrame)
        throw new Error('--mature must fall after the save and no later than the final frame.');
      const { followTip, supportOverlay } = await import('/observatory/supportFilm.mjs');
      trial = followTip(world,opts.follow,opts.mature,opts.tip);
      overlay = supportOverlay(canvas,world,opts.follow,opts.tip);
    } else if (opts.brace) {
      const { prepareBrace } = await import('/observatory/braceExperiment.mjs');
      const { followBrace, braceOverlay } = await import('/observatory/braceFilm.mjs');
      trial = followBrace(world, prepareBrace(world,opts.follow,opts.brace));
      overlay = braceOverlay(canvas,world,opts.follow,opts.brace);
    }
    const family = opts.familyChild===undefined ? null : await import('/observatory/familyFilm.mjs');
    const child = family?.followChild(world,opts.follow,opts.partner,opts.familyChild);
    const pair = opts.partner === undefined ? null :
      (await import('/observatory/claspFilm.mjs')).gripFilm(canvas,world,opts.follow,opts.partner,opts.gripControl,opts.partnerMouth,opts.bites,originTick+opts.start);
    const wounds=[];
    if (pair && !remote) {
      const grid=world.state.spatialGrid;
      const named=(a,b)=>a.id===opts.follow && b.id===opts.partner || a.id===opts.partner && b.id===opts.follow;
      if(opts.gripControl==='apart')grid.omitClasp=named;
      if(opts.gripControl==='grip-only' || opts.gripControl==='unclean')grid.omitCleaning=named;
      if(opts.gripControl==='grip-only' || opts.gripControl==='closed')grid.omitExchange=named;
      const prior=grid.observePartnerWound;
      grid.observePartnerWound=(a,b,p,q,removed,credited,thorn)=>{
        prior?.(a,b,p,q,removed,credited,thorn);
        if(named(a,b) && world.tick>originTick+opts.start)
          wounds.push({tick:world.tick,attacker:a.id,target:b.id,removed,credited,thorn,
            from:a.massPoints.indexOf(p),to:b.massPoints.indexOf(q)});
      };
    }
    const biteLog = opts.bites ? await import('/observatory/biteFlow.mjs') : null;
    const lights = opts.bites && (await import('/observatory/biteLight.mjs')).biteLights;
    const biteMarks = opts.bites && await import('/observatory/biteMarks.mjs');
    const thornLog = opts.bites && !pair && await import('/observatory/thornHits.mjs');
    const guardLog = thornLog && await import('/observatory/interceptionMarks.mjs');
    if(guardLog && !remote)guardLog.startInterceptions(world);
    const selfLog = thornLog && await import('/observatory/selfHits.mjs');
    const thornDraw = thornLog && await import('/observatory/thornDraw.mjs');
    if(thornLog && !remote)thornLog.startThornHits(world);
    if(selfLog && !remote)selfLog.startSelfHits(world);
    const drawBites = biteMarks && biteMarks.bitePainter({contactsOnly:!!pair,frameTicks:opts.ticksPerFrame});
    let composed;
    if (drawBites) {
      if (world.rules < 104 || (!remote && !biteLog.startBiteFlow(world)))
        throw new Error('Bite feedback needs a world with living shells.');
      if (!pair) {
        const frame = document.createElement('canvas');
        frame.width = w; frame.height = h;
        composed = frame.getContext('2d');
      }
    }
    let followSurface;
    const backend = world.fluid.backend;
    if (!remote && !opts.resumed && gpu && backend !== 'WebGPU') throw new Error('WebGPU unavailable. Use --cpu to request CPU water.');
    if (!remote && !opts.resumed && world.scale !== scale) throw new Error('The requested physical world scale was not initialized');
    const fit = Math.min(w / world.width, h / world.height);
    const close = Math.max(fit, Math.min(w, h) / opts.span);
    const center = { x: world.width / 2, y: world.height / 2 };
    if (opts.site && (opts.site.x > world.width || opts.site.y > world.height)) {
      throw new Error('Recording site lies outside the world.');
    }
    const focus = { ...(opts.site ?? center) };
    let subject = null;
    function choose(previous) {
      // Prefer a surviving relative. Otherwise switch to a nearby living body.
      let best = null, score = Infinity;
      for (const b of world.population) {
        const p = b.getAveragePosition();
        const family = previous && (b.parentBodyId === previous.id || b.pollenParentId === previous.id ||
          b.id === previous.parentBodyId || b.id === previous.pollenParentId);
        const cost = Math.hypot(p.x - focus.x, p.y - focus.y) - b.massPoints.length * 5
                   - (family ? opts.span : 0);
        if (cost < score) { score = cost; best = b; }
      }
      return best;
    }
    function camera(i) {
      if (opts.camera === 'fit') return { ...center, w, h, z: fit };
      if (!i && opts.follow !== null) {
        subject = world.living.get(opts.follow);
        if (!subject && !trial) throw new Error('Requested body is absent at the start tick');
        if (tissue) followSurface = tissue.trackSurface(world, subject, opts.shell);
        if (contact) sampleTouch = contact.followTouch(world, opts.follow, opts.touch);
      }
      if (!opts.site && (!subject || !world.living.has(subject.id))) {
        // Do not silently transfer a requested individual's annotation to a relative.
        subject = overlay || pair || (drawBites && opts.follow !== null) ? null : choose(subject);
      }
      if (subject || trial) {
        const p = trial?.center() ?? pair?.center() ?? followSurface?.position() ?? subject.getAveragePosition();
        const ease = i === 0 ? 1 : 1 - Math.exp(-6 / opts.fps);
        focus.x += (p.x - focus.x) * ease;
        focus.y += (p.y - focus.y) * ease;
      }
      // Ease logarithmic zoom so each doubling of area has time to register.
      const t = Math.min(1, Math.max(0, (i / Math.max(1, opts.frames - 1) - 0.22) / 0.68));
      const f = opts.camera === 'reveal' ? t ** 3 * (10 - 15 * t + 6 * t ** 2) : 0;
      const z = close * (fit / close) ** f;
      // Pan in proportion to the visible extent. Panning by the logarithmic
      // zoom fraction would push off-centre subjects out of the shot early.
      const pan = close > fit ? (close / z - 1) / (close / fit - 1) : 1;
      const limit = (p, mid, pixels) => {
        const extent = Math.max(0, mid - pixels / (2 * z));
        return mid + Math.max(-extent, Math.min(extent, (p - mid) * (1 - pan)));
      };
      if (pair || trial) return { x:focus.x,y:focus.y,z,w,h };
      return { x: limit(focus.x, center.x, w), y: limit(focus.y, center.y, h), z, w, h };
    }
    window.captureFrame = async i => {
      const target = originTick + opts.start + i * opts.ticksPerFrame;
      if (remote) await remote.advanceTo(target);
      else while (world.tick < target) {
        sight?.prepare();
        world.step();
        // Every physics tick consumes the completed previous water field.
        // Fast or slow encoding never changes the number of solver passes.
        if (backend === 'WebGPU') await world.fluid.settled();
        if (opts.parallel && (world.state.drift.stats.workers !== lanes || world.fluid.solver?.closed))
          throw Error('Worker loss at tick '+world.tick);
        trial?.observe();
        if (i && world.tick < target) pair?.observe();
      }
      if (world.tick !== target || world.fluid.backend !== backend) throw new Error('Tick or backend changed');
      if (opts.kinPair && !i) kin=(await import('/observatory/kinFilm.mjs'))
        .kinFilm(canvas,world,opts.kinPair,opts.kinCell,opts.flipKin);
      const exchange = pair?.observe();
      if (exchange && !remote) exchange.strikes=wounds.splice(0);
      const view = camera(i);
      const growth = film?.growthSample(world, subject, opts.growthSite);
      const command = sampleCommand?.(world, subject);
      const joint = sampleJoint?.(world, subject);
      const shell = followSurface?.sample();
      const touch = sampleTouch?.();
      const brace = opts.brace ? trial.sample() : undefined;
      const tip = opts.tip ? trial.sample() : undefined;
      if (i === opts.frames - 1) followSurface?.stop();
      const recent = drawBites ? (remote ? world.biteFlow : biteLog.snapshotBiteFlow(world)) ?? null : undefined;
      const thornHits = thornLog
        ? (remote ? world.thornHits : thornLog.snapshotThornHits(world))?.filter(hit=>
          opts.follow==null || hit.a===opts.follow || hit.b===opts.follow)
        : undefined;
      const interceptions = guardLog
        ? (remote ? world.interceptions : guardLog.snapshotInterceptions(world))?.filter(hit=>
          opts.follow==null || hit.a===opts.follow || hit.b===opts.follow)
        : undefined;
      const selfHits = selfLog
        ? (remote ? world.selfHits : selfLog.snapshotSelfHits(world))?.filter(hit=>
          opts.follow==null || hit.a===opts.follow)
        : undefined;
      const biteFlow = pair && recent ? biteMarks.encounterBites(recent,exchange) : recent;
      renderer.draw(world, view, 0, overlay && !shell && !trial ? subject : null, touch?.pin ?? joint?.pin ?? command?.pin ?? growth?.pin,
        null, 0, false, false, lights ? lights(world.tick, biteFlow) : null);
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('WebGL failed at tick ' + target);
      // Read while this exact draw is still the current WebGL drawing buffer.
      let surface = overlay ? overlay(touch ?? tip ?? brace ?? shell ?? joint ?? command ?? growth, target, view) : canvas;
      const encounter=(sight??kin)?.draw(view);
      if (encounter) surface=(sight??kin).canvas;
      if (pair) surface = pair.draw(view,exchange,biteFlow,drawBites);
      if (child) {
        exchange.child=child();
        family.drawChild(world,renderer,canvas,surface,exchange.child,
          opts.gripControl || exchange.mouth || exchange.children || opts.bites);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('Child view failed at tick '+target);
      }
      if (composed) {
        composed.drawImage(canvas, 0, 0);
        drawBites(composed, world, view, biteFlow, opts.follow);
        if(thornHits?.length)thornDraw.drawThornHits(composed,world,view,thornHits,null,opts.follow);
        if(interceptions?.length)guardLog.drawInterceptions(composed,world,view,interceptions,null,opts.follow);
        if(selfHits?.length)thornDraw.drawSelfHits(composed,world,view,selfHits,opts.follow);
        surface = composed.canvas;
      }
      if (drawBites && !remote && i === opts.frames - 1) biteLog.stopBiteFlow(world);
      const image = surface.toDataURL('image/png').split(',')[1];
      if (!image) throw new Error('Frame capture failed');
      const sample = prey || remote || overlay || pair || drawBites || encounter || i % opts.fps === 0 || i === opts.frames - 1 ? {
        encounter, prey:prey && {...prey,paid:prey.paid.splice(0)},
        growth, command, joint, shell, brace, tip, touch, biteFlow, thornHits, interceptions, selfHits, exchange, counts: remote?.counts, published: world.fluid.published, changed: world.changed,
        commands: opts.parallel ? world.state.drift.cells.stats.commandBodies : undefined,
        commandMisses: opts.parallel ? world.state.drift.cells.stats.commandMisses : undefined,
        frame: i, tick: target, view, subject: subject?.id ?? null, population: world.population.length,
        births: world.births, deaths: world.deaths, maxGeneration: world.maxGeneration,
        dispersal: world.dispersal?.stats, branches: world.divergence?.branches,
        region: subject?.observation.regionId, grips: subject?.reefGrips,
        learning: subject?.brain?.brainNode?.neuronData?.learningUpdates,
      } : null;
      return { image, sample };
    };
    return { hardware, backend, bodyWorkers:lanes, dt: DT, worldWidth: world.width, worldHeight: world.height, bracePlan: trial?.plan,
      grid: world.fluid.size, founders: world.founders, initialPopulation: world.population.length,
      controller: world.controller ?? 'neural', rules: world.rules, seed: world.seed, habitat: world.habitat, scale: world.scale, bodyScale: world.bodyScale, spawnEyes: world.spawnEyes, dyes: world.dyes, fieldOrgans: world.fieldOrgans, planKinds: world.planKinds, gpu: backend === 'WebGPU', originTick };
  }, { ...options, token });

  const log = (...args) => { if (!values.quiet) console.log(...args); };
  const report = { ...options, ...info, chrome: browser.version(), seconds: frames / fps,
    playbackRate: ticksPerFrame * fps * info.dt, samples: [] };
  log(`${info.worldWidth}×${info.worldHeight}, ${info.initialPopulation} living at tick ${info.originTick}, ${info.backend}, ${report.playbackRate}× playback`);
  encoder = spawn(ffmpeg, [
    '-loglevel', 'error', '-y', '-framerate', String(fps), '-f', 'image2pipe', '-c:v', 'png', '-i', 'pipe:0',
    '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p',
    '-vf', 'scale=out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709',
    '-color_trc', 'bt709', '-movflags', '+faststart', temp,
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  async function* capture() {
    for (let i = 0; i < frames; i++) {
      const { image, sample } = await page.evaluate(index => window.captureFrame(index), i);
      const png = Buffer.from(image, 'base64');
      if (sample) {
        if (values.watch && values.metadata) sample.pngSHA256 = createHash('sha256').update(png).digest('hex');
        if (values.metadata) report.samples.push(sample);
        log(`Frame ${i + 1}/${frames}, tick ${sample.tick}, ${sample.population} alive`);
      }
      yield png;
    }
  }
  // Stream with backpressure; long recordings never retain all rasters.
  const [[code]] = await Promise.all([once(encoder, 'close'), pipeline(capture(), encoder.stdin)]);
  if (code !== 0) throw new Error('ffmpeg failed with exit code ' + code);
  await rename(temp, out);
  if (values.metadata) {
    await mkdir(dirname(resolve(values.metadata)), { recursive: true });
    await writeFile(values.metadata, JSON.stringify(report, null, 2) + '\n');
  }
  log(out);
} finally {
  if (encoder && encoder.exitCode === null) encoder.kill();
  await browser.close();
  await rm(temp, { force: true });
}
