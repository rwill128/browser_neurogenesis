import { showFlow, showAffinity } from './affinityDraw.mjs';
import { showClasps, canvasClasps, canvasArmor } from './claspDraw.mjs';
import { recentSevers, showSevers } from './severView.mjs';
import { compactLinkColor, linkColors, showLinks, showLinkTissue } from './linkDraw.mjs';
import { frayPose, canvasFray } from './frayDraw.mjs';
import { remnantPose, canvasRemnant } from './remnantDraw.mjs';
import { canvasEmbedded } from './embeddedDraw.mjs';
import { canvasReservoir, reservoirOpacity } from './reservoirDraw.mjs';
import { reservoirsFor } from './reservoirView.mjs';
import { canvasNectar, nectarOpacity } from './nectarDraw.mjs';
import { nectarFor } from './nectarView.mjs';
import { displayedPower, canvasPower } from './powerView.mjs';
import { filterGeometry, beadOffset, canvasFilter, canvasFouling } from './filterView.mjs';
import { showTeeth, canvasTooth, canvasSocket, canvasVenom, thornCharge } from './toothView.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { thornColor } from './tissues.mjs';
import { FANG_CONTROL_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { canvasShell } from './shellDraw.mjs';
import { packShellFlash } from './shellPacket.mjs';
import { DEFENSE, LOSS, cellLight, lightColors, wideStrikes } from './biteLight.mjs';
import { markPadding, motionLayer, particleMark, driftTint } from './particleMark.mjs';
import { TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { chart, images } from './viewImages.mjs';
import { SEED_SIGHT_RULES, seedPigment } from '../full-sim/js/classes/seedPigment.mjs';
import { markedDiet, matchCoat } from './seedDietView.mjs';
import { terrainEpoch } from './terrainEpoch.mjs';
import { lightByte, lightPercent, skyRaster, waterDimmer } from './mapLight.mjs';
import { climateFor } from './regionalClimate.mjs';
import { makeContactSkin } from './contactSkin.mjs';
import { showImpacts } from './impactView.mjs';
import { showDyeEffects, dyeTints, showBoundDye, stainInk, stainHeight, canvasStain } from './chemistryView.mjs';
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { shellByte, shellFlash, pinnedCoatCell } from './surfaceView.mjs';
import { pinnedSegment } from './segmentView.mjs';
import { ARC_RULES, SECTORS } from '../full-sim/js/classes/shellRing.mjs';
import { gains } from './dyeField.mjs';
import { makeShapeReader, visitDrift } from './displayGeometry.mjs';
import { ABUNDANCE_LAYER, abundance, leadingSource, matchesAbundance, gripBank, paintAbundance, abundanceOverview, sparseMembers } from './abundance.mjs';
import { LIGHT_FOOD_LAYER, foodDensity, lightFoodRaster, liveLight } from './lightFoodLayer.mjs';
import { routeColors, routeTint } from './recordedRoutes.mjs';
import { jointColor } from './buildConnections.mjs';
import { armColors } from './braceView.mjs';
import { siteMarks, phaseColors, siteColors } from './growthSites.mjs';
import { responseMarks } from './responseView.mjs';
import { CENSUS_LAYER, censusColors, censusGroup } from './censusMap.mjs';
import { motorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { dischargeArrow, dischargeBearing, pinnedMotor } from './motorView.mjs';
import { pinnedBend, restMark } from './hingeTrace.mjs';
import { pinnedFeeder } from './feedingWatch.mjs';
import { pinnedNeuron } from './neuralView.mjs';
import { inspectMuscles, tissueColor } from './development.mjs';
import { hasShelves } from './dimensions.mjs';
import { groundAt, plantedFoot } from '../full-sim/js/engine/land.mjs';
import { paintShore, shoreTexture, footArrow, canvasFoot, canvasFootArrow } from './shoreDraw.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { vertex, fragment, TRACE_LAYER, traceRamp } from './shaders.mjs';
import { palette, formColor } from './pigment.mjs';

const coreTint = [0, 0, 0], seedTint = [0.61, 1, 0.68], pollenTint = [1, 0.61, 0.85];
const responseColor = { sensor: '#ffc26b', received: '#ff9382', muted: '#c7aff4', direct: '#87ccff', actual: '#75f1c3' };
const diet = { unknown: '#9ba9bf', light: '#bde978', food: '#ffd376', prey: '#ff8d78' };
const dietTints = [diet.unknown, diet.light, diet.food, diet.prey];
const mapTints = [...dietTints, diet.unknown, responseColor.direct, diet.food, responseColor.actual];
const rgb = new Map(
  [...palette, ...linkColors, ...lightColors, ...dyeTints, ...driftTint, jointColor, ...armColors, ...phaseColors, ...siteColors, ...Object.values(diet), ...Object.values(censusColors), ...Object.values(routeColors), ...Object.values(responseColor)].map((hex) => [
    hex,
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
  ]),
);
const white = [0.7, 0.96, 1],
  amber = [1, .74, .32],
  food = [0.96, 0.82, 0.47];

// Only mark the actual source position. A velocity tail on this map
// could be mistaken for part of the measured plume.
function traceHead(p, z, mark) {
  mark.dx = mark.dy = mark.span = 0;
  mark.kind = p.remains || p.detritusEnergy !== undefined ? 1 : 0;
  mark.radius = Math.max(1.05/z, p.size);
  mark.opacity = .7 + .3*p.life;
  return true;
}

// Resolve the coating at colony scale. Skip the shell texture uploads
// altogether in the overview and on maps with their own color key.
function shellDetail(world, layer, zoom) {
  if (layer !== 0 || !(world.rules >= SURFACE_RULES)) return 0;
  const t = Math.min(1, Math.max(0, (zoom - .34) / .38));
  return t*t*(3 - 2*t);
}

// At basin scale even a whole animal can be smaller than a pixel. Put
// a fixed-size dot at each confirmed location after the last body batch.
function markRoutes(world, trace, z, draw) {
  if (!trace || z >= .5) return;
  for (const body of world.population) {
    const color = routeTint(trace, body.id);
    if (color !== routeColors.other) draw(body.getAveragePosition(), color);
  }
}

/** Group by measured lifetime intake even after a single founding line dominates. */
function tintFor(body, layer, world, trace, group) {
  if (layer === ABUNDANCE_LAYER && group >= gripBank)
    return matchesAbundance(world,body,group) ? mapTints[group] : diet.unknown;
  if (trace) return routeTint(trace, body.id);
  if (layer === CENSUS_LAYER) {
    const flags = body.ancestryStatus ?? world.ancestralRegions?.status(body);
    return flags == null ? censusColors.original : censusColors[censusGroup(flags)];
  }
  return layer === 4 || layer === ABUNDANCE_LAYER ? dietTints[leadingSource(body)] : formColor(body);
}

// Keep the full-world spring buffer unchanged. Draw just the exposed
// portion of each muscle on the selected organism, between the two cells.
function showMuscles(world, focus, zoom, pin, stroke) {
  if (!focus || (zoom < 1.5 && !pin)) return;
  const muscles = world.buffers
    ? world.selectedId === focus.id && world.development?.muscles
    : inspectMuscles(focus);
  if (!muscles) return;
  for (const { edge, activation, key } of muscles) {
    const link = focus.springs[edge];
    if (!link) continue;
    const { p1, p2 } = link;
    const dx = p2.pos.x - p1.pos.x,
      dy = p2.pos.y - p1.pos.y;
    const length = Math.hypot(dx, dy);
    const a = p1.radius * 1.04,
      b = p2.radius * 1.04;
    const pinned = !!pin && key === pin;
    if (pinned) stroke(p1.pos.x, p1.pos.y, p2.pos.x, p2.pos.y, activation, link);
    if (pinned || length <= a + b) continue;
    stroke(
      p1.pos.x + (dx * a) / length,
      p1.pos.y + (dy * a) / length,
      p2.pos.x - (dx * b) / length,
      p2.pos.y - (dy * b) / length,
      activation,
    );
  }
}

// A zero fraction means no measured bearing. Positive fractions use
// [1/8, 7/8] so neither end of the angular range changes the role.
function cellCode(p, rules) {
  const type = p.nodeType;
  if (type === 6) return p.seesTarget ? type + .5 + p.nearestTargetDirection * (.375 / Math.PI) : type;
  if (type === NodeType.FOOT) {
    const a = p.footActuation;
    // A commanded bearing can span several turns of the oscillator.
    return a?.magnitude > 0 ? type + .5 + Math.atan2(Math.sin(a.angle),Math.cos(a.angle)) * (.375 / Math.PI) : type;
  }
  if (type === 5 || type === 7) {
    const flow = motorFlow(p);
    return flow && (flow.x || flow.y) ? type + .5 + dischargeBearing(flow, rules) * (.375 / Math.PI) : type;
  }
  if (rules >= 61 && (type === 0 || type === 1)) return p.fedLastTick ? type + .999 : type;
  if (type === 3) return type + (p.neuronData?.isBrain ? .75 : 0);
  return type + Math.min(.999, Math.max(0, p.currentExertionLevel || 0));
}

// Reef normals face out of the rock. Draw only the occupied side of a
// real grip, even when the detail and the latest frame arrive separately.
function showGrips(world, focus, zoom, draw) {
  if (!focus?.reefGrips || zoom <= 1 || (world.buffers && world.selectedId !== focus.id)) return;
  for (let i = 0; i < focus.massPoints.length; i++) {
    const p = focus.massPoints[i];
    if (!p.reefContact?.gripped) continue;
    const c = world.buffers ? world.anchors?.find((a) => a.index === i) : p.reefContact;
    if (Number.isFinite(c?.nx) && Number.isFinite(c?.ny) && (c.nx || c.ny)) draw(p, c.nx, c.ny);
  }
}

// The fringe of a beach can support a closed gripper weakly. Brightness
// tracks the ground fraction, without claiming that it prevented slip.
function padOpacity(fluid, p) {
  return .26 + .74 * Math.sqrt(groundAt(fluid, p.pos.x, p.pos.y));
}

function fieldVersion(world) {
  return (
    world.version ??
    [world.tick, world.paintVersion, world.controls.light, world.fluid.solver?.published].join('/')
  );
}

/** One persistent instance stream for the background, plankton, springs,
 * flagella, organisms and birth rings. Coordinates stay in world units. */
export function makeRenderer(canvas, fallbackSurface) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return simpleRenderer(canvas);
  const shapeFor = makeShapeReader();
  function link(source) {
    const program = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, source],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  }
  const program = link(fragment);
  const skin = makeContactSkin(gl, link, program);
  const uniform = (key) => gl.getUniformLocation(program, key);
  const camera = uniform('camera'),
    screen = uniform('screen'),
    time = uniform('time'),
    mode = uniform('layer'),
    enhance = uniform('enhanceDye');
  const periodic = uniform('periodic');
  const hasFoodTrace = uniform('hasFoodTrace');
  const dimmer = uniform('waterDimmer'), localSky = uniform('localSky');
  const sky = skyRaster();
  let skySize;
  function uploadSky(pixels, n) {
    gl.activeTexture(gl.TEXTURE0 + 7);
    if (n === skySize)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      skySize = n;
    }
  }
  let frame, repeating = false;
  const tidelands = uniform('tidelands');
  let lastLand;
  const tank = uniform('tank'), archipelago = uniform('archipelago');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  let batch = new Float32Array(12 * 8192),
    offset = 0;
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  function texture(slot, name, filter) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(uniform(name), slot);
  }
  // Give each sampler a complete texture even before the first use of its layer.
  for (const [slot, name] of [[0, 'ecology'], [2, 'chemistry'], [3, 'abundanceMap'], [7, 'skyMap'], [8, 'shoreMap']]) {
    texture(slot, name, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  const dietGroup = uniform('dietGroup'), detailMap = uniform('detailMap');
  let lastMap, mapVersion;
  texture(1, 'cells', gl.NEAREST);
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE),
    stride = 32,
    // Keep a complete rim row within the device limit even on small
    // virtual devices. A normal WebGL2 device uses one scanline per body.
    stripWidth = Math.min(stride*SECTORS, 2**Math.floor(Math.log2(limit))),
    stripHeight = stride*SECTORS / stripWidth,
    rows = Math.max(1,Math.min(2048, Math.floor(limit/stripHeight))),
    cells = new Float32Array(stride * rows * 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, stride, rows, 0, gl.RGBA, gl.FLOAT, null);
  // Keep fractional bearings and widths in the close-up header. A width
  // below one bin must not truncate to zero, the no-ring sentinel. Only
  // damaged rows need a second upload of the 32 byte-sized map averages.
  const shellScale = uniform('shellScale'), shells = new Float32Array(stride * rows * 4);
  texture(5, 'shells', gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, stride, rows, 0, gl.RGBA, gl.FLOAT, null);
  texture(6, 'coatings', gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, stripWidth, rows*stripHeight, 0, gl.RED, gl.UNSIGNED_BYTE, null);
  let field, chemistry, lastField, lastTerrain, lastWorld, lastSize;
  // A shape near the chart cut can be visible at both ends. Duplicate
  // only those instances, never the scene or the texture upload.
  function quad(kind, x, y, w, h, col, alpha = 1, angle = 0, a = 0, b = 0) {
    if (!frame || !kind) return emit(kind, x, y, w, h, col, alpha, angle, a, b);
    const { width, height, left, top, right, bottom } = frame;
    const rx = angle ? w + h : w, ry = angle ? w + h : h;
    const first = x + Math.ceil((left - x - rx) / width) * width;
    const upper = y + Math.ceil((top - y - ry) / height) * height;
    for (let j = 0; j < 3; j++) {
      const v = upper + j * height;
      if (v > bottom + ry) break;
      for (let i = 0; i < 3; i++) {
        const u = first + i * width;
        if (u > right + rx) break;
        emit(kind, u, v, w, h, col, alpha, angle, a, b);
      }
    }
  }
  function emit(kind, x, y, w, h, col, alpha, angle, a, b) {
    if (offset + 12 > batch.length) {
      const expanded = new Float32Array(batch.length * 2);
      expanded.set(batch);
      batch = expanded;
    }
    batch[offset++] = x;
    batch[offset++] = y;
    batch[offset++] = w;
    batch[offset++] = h;
    batch[offset++] = col[0];
    batch[offset++] = col[1];
    batch[offset++] = col[2];
    batch[offset++] = alpha;
    batch[offset++] = kind;
    batch[offset++] = angle;
    batch[offset++] = a;
    batch[offset++] = b;
  }
  let fallback, failedSize;
  function supportsWater(n, heat) {
    if (n > limit || n === failedSize) return false;
    if (heat || n === lastSize) return true;
    lastWorld = null;
    for (const slot of [gl.TEXTURE2, gl.TEXTURE0]) {
      gl.activeTexture(slot);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    // Even a legal size can exhaust device memory. Check only at allocation.
    if (gl.getError() !== gl.NO_ERROR) {
      lastSize = undefined;
      failedSize = n;
      return false;
    }
    lastSize = n;
    return true;
  }
  function uploadWater(world, fluid, state, depthOnly) {
    gl.activeTexture(gl.TEXTURE0);
    if (!world.textures && field?.length !== fluid.size ** 2 * 4) {
      field = new Uint8ClampedArray(fluid.size ** 2 * 4);
      chemistry = new Uint8ClampedArray(field.length);
    }
    // Abundance can skip water uploads for many frames. Compare with the
    // last epoch actually on the device, not the latest packet received.
    const epoch = terrainEpoch(world);
    if (depthOnly && lastWorld === world && lastTerrain === epoch) return;
    // Paused camera changes never repack the entire ocean.
    const fieldKey = fieldVersion(world);
    if (lastField !== fieldKey || lastWorld !== world || lastTerrain !== epoch) {
      lastWorld = world;
      lastTerrain = epoch;
      // A depth upload alone cannot satisfy a later request for live water.
      lastField = depthOnly ? undefined : fieldKey;
      if (!world.textures && depthOnly) {
        for (let i = 0, j = 3; j < chemistry.length; i++, j += 4)
          chemistry[j] = (state.depthField?.[i] ?? 0.5) * 255;
      } else if (!world.textures) {
        const plume = world.rules >= TRACE_RULES && fluid.foodTrace;
        const light = lightPercent(world), climate = climateFor(world);
        for (let i = 0, j = 0; i < state.lightField.length; i++) {
          chemistry[j] = fluid.densityR[i];
          chemistry[j + 1] = fluid.densityG[i];
          chemistry[j + 2] = fluid.densityB[i];
          chemistry[j + 3] = (state.depthField?.[i] ?? 0.5) * 255;
          field[j++] = lightByte(state.lightField, i, light, climate);
          field[j++] = state.nutrientField[i] * 155;
          field[j++] = plume ? 255 * Math.sqrt(Math.sqrt(plume[i]))
            : fluid.densityR[i] + fluid.densityG[i] + fluid.densityB[i];
          field[j++] = Math.sqrt(fluid.Vx[i] ** 2 + fluid.Vy[i] ** 2) * 430;
        }
        world.reefs?.light?.shadeTexture(field, state.lightField, light, fluid, climate);
      }
      if (!depthOnly) gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        fluid.size,
        fluid.size,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        world.textures?.field ?? field,
      );
      gl.activeTexture(gl.TEXTURE2);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        fluid.size,
        fluid.size,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        world.textures?.chemistry ?? chemistry,
      );
    }
  }
  function draw(world, view, layer, focus = null, pin = null, trace = null, group = 0, boost = false, waterOnly = false, lights = null) {
    const heat = layer === ABUNDANCE_LAYER;
    const { x, y, z, w, h } = view,
      { fluid, state, tick } = world;
    if (!supportsWater(fluid.size, heat)) {
      if (!fallback) {
        const reason = fluid.size > limit
          ? `This ${fluid.size} × ${fluid.size} map exceeds the WebGL limit of ${limit} per side.`
          : `WebGL could not allocate a ${fluid.size} × ${fluid.size} map.`;
        // A recorder reads the original canvas and must fail before capture.
        if (!fallbackSurface) throw new Error(reason);
        const surface = fallbackSurface(reason);
        fallback = { surface, renderer: simpleRenderer(surface) };
        lastWorld = lastMap = null;
      }
      const { surface, renderer } = fallback;
      if (surface.width !== canvas.width) surface.width = canvas.width;
      if (surface.height !== canvas.height) surface.height = canvas.height;
      return renderer.draw(world, view, layer, focus, pin, trace, group, boost, waterOnly, lights);
    }
    if (fallback) {
      fallback.surface.remove();
      fallback = null;
    }
    const hw = w / (2 * z),
      hh = h / (2 * z);
    frame = chart(world, view);
    if (!!frame !== repeating) {
      repeating = !!frame;
      gl.uniform1i(periodic, Number(repeating));
      for (const slot of [0, 2, 3, 7, 8]) {
        gl.activeTexture(gl.TEXTURE0 + slot);
        const wrap = repeating ? gl.REPEAT : gl.CLAMP_TO_EDGE;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      }
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(tank, world.width, world.height);
    gl.uniform4f(camera, x, y, z, (z * canvas.width) / w);
    gl.uniform2f(screen, w, h);
    gl.uniform1f(time, tick / 60);
    if (layer === 0) {
      gl.uniform1f(dimmer, waterDimmer(world));
      gl.uniform1i(localSky, Number(sky(world, uploadSky)));
    }
    gl.uniform1i(mode, layer);
    gl.uniform1i(hasFoodTrace, world.rules >= TRACE_RULES ? 1 : 0);
    const shore = layer === 0 && !!fluid.land;
    gl.uniform1i(archipelago, hasShelves(world.habitat) ? 1 : 0);
    gl.uniform1i(tidelands, shore ? 1 : 0);
    if (lastLand !== fluid.land && (shore || !fluid.land)) {
      // The island fields never change within a run. Drop the allocation
      // when switching to an ocean, including after a recording closes.
      const n = shore ? fluid.size : 2;
      gl.activeTexture(gl.TEXTURE0 + 8);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, n, n, 0, gl.RG, gl.UNSIGNED_BYTE, shore ? shoreTexture(fluid) : null);
      lastLand = fluid.land;
    }
    if (layer === 5) gl.uniform1i(enhance, boost ? 1 : 0);
    const comparison = layer === LIGHT_FOOD_LAYER;
    const plume = layer === TRACE_LAYER && world.rules >= TRACE_RULES;
    const movingFood = comparison && motionLayer(world), mark = {};
    const pad = movingFood ? markPadding : plume ? 4 + 3/z : 4;
    const overview = (heat || comparison) && abundanceOverview(world, view);
    if (!heat) uploadWater(world, fluid, state, layer === 6 || layer === CENSUS_LAYER);
    if (heat || comparison) {
      if (lastWorld !== world) lastWorld = null;
      const map = heat ? abundance(world, group) : foodDensity(world);
      gl.uniform1i(dietGroup, heat ? group : map.energy && group === 1 ? 1 : 0);
      gl.uniform1i(detailMap, overview ? 0 : 1);
      if (lastMap !== map || mapVersion !== map.version) {
        gl.activeTexture(gl.TEXTURE3);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, map.width, map.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, map.pixels);
        lastMap = map;
        mapVersion = map.version;
      }
    }
    const surface = shellDetail(world, layer, z);
    gl.uniform1f(shellScale, surface);
    const close = skin.begin(canvas, view, layer);
    let row = 0, pending, strips;
    offset = 0;
    quad(0, x, y, hw + 1, hh + 1, white);
    if (overview) {
      if (heat && group % gripBank) {
        const points = sparseMembers(world, group);
        const tint = rgb.get(mapTints[group]);
        for (let i = 0; i < points.length; i += 2)
          quad(16, points[i], points[i + 1], 3 / z, 3 / z, tint);
      }
      return flush();
    }
    let unsupported;
    const caught = [];
    if (layer === 0 && !waterOnly) unsupported = showTeeth(world, view, frame, shapeFor, focus, lights,
      (pos, length, tip, angle, alpha, glow, fouling, wear, charge, shaft) => {
        const pad = tip + 1/z;
        quad(shaft ? 33 : 20, pos.x + .5*length*Math.cos(angle), pos.y + .5*length*Math.sin(angle),
          .5*length + pad, pad, [charge === undefined ? wear : -1-charge, glow, fouling], alpha, angle, shaft ?? length, tip);
      }, caught);
    for (const r of frame ? world.rocks : world.reefs.visible(x - hw, y - hh, x + hw, y + hh)) {
      const pad = r.radius * 1.28;
      quad(6, r.x, r.y, pad, pad, r.fixed ? [0.26, 0.36, 0.43] : [0.3, 0.43, 0.47], 1, 0, r.id, r.grips);
    }
    if (waterOnly) return flush();
    if (!heat && layer !== CENSUS_LAYER) visitDrift(world, (m) => {
      const seed = m.kind === 'seed';
      const r = seed ? 3.2 : 1.65;
      const pigment = seed && world.rules >= SEED_SIGHT_RULES && Number.isFinite(m.coat);
      quad(
        seed ? 8 : 7,
        m.x,
        m.y,
        r,
        r,
        pigment ? seedPigment(m.coat, coreTint) : seed ? seedTint : pollenTint,
        Math.min(1, m.life ?? 1),
        Math.atan2(m.vy, m.vx),
        Number(m.landed),
        Number(pigment),
      );
    }, (p) => {
      if ((comparison || plume) && !(p.life > 0)) return;
      if (plume ? traceHead(p, z, mark) : movingFood && particleMark(p, z, mark)) {
        const { span, radius, dx, dy, opacity, kind } = mark;
        const edge = radius + 2 / z;
        quad(18, p.pos.x - dx/2, p.pos.y - dy/2, span/2 + edge, edge, rgb.get(driftTint[kind]),
          opacity, Math.atan2(dy, dx), radius, span);
        return;
      }
      const r = Math.max(1.3 / z, p.size * 1.28);
      quad(1, p.pos.x, p.pos.y, r, r, food, (0.42 + 0.52 * p.life) * Math.min(1, z * 1.3));
      if (layer === 0 && p.remnant !== undefined) {
        const scrap = remnantPose(p, z);
        if (scrap) {
          const extent = scrap.r + 1/z;
          quad(30, scrap.x, scrap.y, extent, extent, rgb.get(scrap.color), scrap.alpha,
            scrap.angle, scrap.r, scrap.fresh);
        }
      }
    }, x, y, hw + pad, hh + pad);
    // Draw complete batches. The device texture height never limits world population.
    // The common case uses one upload for both passes. If a magnified
    // viewport spans multiple batches, keep the full ones until every
    // neighboring surface has contributed, even across a batch boundary.
    function upload(points, count, quads, film, rings) {
      gl.activeTexture(gl.TEXTURE1);
      if (count) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, stride, count, gl.RGBA, gl.FLOAT, points);
      if (surface && count) {
        gl.activeTexture(gl.TEXTURE5);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, stride, count, gl.RGBA, gl.FLOAT, film);
        if (rings) {
          gl.activeTexture(gl.TEXTURE0 + 6);
          for (const [y, samples] of rings)
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y*stripHeight, stripWidth, stripHeight, gl.RED, gl.UNSIGNED_BYTE, samples);
        }
      }
      gl.bufferData(gl.ARRAY_BUFFER, quads, gl.DYNAMIC_DRAW);
    }
    function paint(size) {
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, size / 12);
    }
    function flush(more = false) {
      upload(cells, row, batch.subarray(0, offset), shells, strips);
      paint(offset);
      if (close) {
        if (more) {
          (pending ??= []).push({ points: cells.slice(), quads: batch.slice(0, offset), film: surface ? shells.slice() : null, strips });
        } else {
          skin.finish();
          if (pending) {
            for (const part of pending) {
              upload(part.points, rows, part.quads, part.film, part.strips);
              paint(part.quads.length);
            }
            upload(cells, row, batch.subarray(0, offset), shells, strips);
          }
          paint(offset);
        }
      }
      strips = undefined;
      row = offset = 0;
    }
    // The observed animal draws last, including across GPU batch boundaries.
    // Keep the population in its original physical and traversal order.
    const n = world.population.length;
    const severs = layer === 0 && z > .48 && recentSevers(world);
    const showFray = layer === 0 && z > .48;
    const showTissue = showLinkTissue(layer,z,world.rules);
    const anatomy = z >= .94 && !heat && layer !== 4 && layer !== CENSUS_LAYER;
    for (let slot = 0; slot < n + (focus ? 1 : 0); slot++) {
      const b = slot === n ? focus : world.population[slot];
      if (slot < n && b === focus) continue;
      const box = b.getBoundingBox();
      const pad = frame ? 96 : 20;
      const dx = Math.abs((box.minX + box.maxX) / 2 - x), dy = Math.abs((box.minY + box.maxY) / 2 - y);
      if (frame ? Math.min(dx, frame.width - dx) > hw + pad + box.width / 2 ||
                  Math.min(dy, frame.height - dy) > hh + pad + box.height / 2 :
        box.minX > x + hw + 20 ||
        box.maxX < x - hw - 20 ||
        box.minY > y + hh + 20 ||
        box.maxY < y - hh - 20
      )
        continue;
      const { massPoints, springs } = shapeFor(b);
      const tint = rgb.get(tintFor(b, layer, world, trace, group));
      const light = layer === 0 && lights?.get(b.id);
      const background = !light && b !== focus && ((focus && layer === 0) || (heat && group && !matchesAbundance(world,b,group)));
      for (const p of massPoints) {
        if (p.reefContact?.gripped)
          quad(5, p.pos.x, p.pos.y, p.radius + 1.5, p.radius + 1.5, white, 0.92, 0, p.radius * 1.35);
        if (p.nodeType !== 5 && p.nodeType !== 7) continue;
        const flow = motorFlow(p);
        if (!flow || (!flow.x && !flow.y)) continue;
        // Both are drawn in the direction of the input to the water.
        // For a swimmer this is opposite its applied force on the body.
        const a = dischargeBearing(flow, world.rules);
        const strength = Math.min(1, Math.hypot(flow.x, flow.y) / 0.18);
        const jet = p.nodeType === 7;
        const len = p.radius * (jet ? 1.6 + 4.1 * strength : 2 + 3.2 * strength);
        quad(
          jet ? 12 : 2,
          p.pos.x + Math.cos(a) * len,
          p.pos.y + Math.sin(a) * len,
          len,
          jet ? p.radius * 1.85 : 3.2,
          tint,
          (background ? 0.42 : 1) * Math.min(1, Math.sqrt(strength * 2.8)),
          a,
          b.id * 1.37,
          strength,
        );
      }
      let frayed;
      for (const s of springs) {
        const pose = showFray && s.fray > 0 && frayPose(s, z);
        if (pose) (frayed ??= []).push(pose);
        if (showTissue && s.girth !== undefined) continue;
        const p = s.p1.pos,
          q = s.p2.pos;
        const color = layer === 0 && !showTissue && compactLinkColor(s);
        quad(
          3,
          (p.x + q.x) / 2,
          (p.y + q.y) / 2,
          Math.hypot(p.x - q.x, p.y - q.y) / 2,
          Math.min(1.5, Math.max(.68, .76 * Math.min(s.p1.radius, s.p2.radius))),
          color ? rgb.get(color) : tint,
          background ? 0.42 : 0.9,
          Math.atan2(p.y - q.y, p.x - q.x),
          pose ? pose.alpha * pose.amount : 0,
        );
      }
      if (layer === 0 && z >= .48 && b.filterWeb) {
        const shift = [beadOffset(b.filterWeb),0,0];
        filterGeometry(b.filterWeb,massPoints,(ax,ay,bx,by,integrity,load,miter) => {
          shift[1] = miter;
          quad(22, (ax+bx)*.5, (ay+by)*.5, Math.hypot(bx-ax,by-ay)*.5+2, 1.25 + 1/z,
            shift, background ? .47 : 1, Math.atan2(by-ay,bx-ax), integrity, load);
        });
      }
      const power = surface && z >= .84 && displayedPower(world,b);
      const glands = layer === 0 && z >= .84 && reservoirsFor(world, b);
      const nectar = layer === 0 && z >= .84 && nectarFor(world,b);
      if (!frame) membrane(0, 0);
      else images(frame, box.minX - 9, box.minY - 9, box.maxX + 9, box.maxY + 9, membrane);
      if (showTissue) showLinks(springs, z, tick, tint, background ? .47 : 1, quad);
      // The soft envelope can completely cover the link between nearby
      // cells. Open the sheath over that span, retaining the strand inside.
      if (frayed) for (const { x, y, angle, half, unit, amount, alpha } of frayed)
        quad(29, x, y, half, 2.1 * unit + 1/z, tint, alpha * (background ? .47 : 1), angle, unit, amount);
      if (severs && severs.has(b.id)) showSevers(severs.get(b.id), massPoints, tick, z, background ? .47 : 1, quad);
      if (showFlow(world,layer,z)) showAffinity(massPoints,tick,z,background ? .47 : 1,b === focus,quad);
      function membrane(dx, dy) {
        if (row === rows) flush(true);
        let i = row * stride * 4, bands;
        for (const p of massPoints) {
          if (surface) {
            const ring = p.ring;
            shells[i] = ring ? ring.start : shellByte(p)/255;
            shells[i+1] = packShellFlash(shellFlash(p, tick), ring);
            shells[i+3] = ring ? ring.count : 0;
            if (ring) {
              const angle = .5 + ring.angle / (2*Math.PI);
              shells[i+2] = world.rules >= ARC_RULES ? angle : Math.round(255 * angle)/255;
              if (!bands) (strips ??= new Map()).set(row,bands=new Uint8Array(stride*SECTORS));
              let k = (i/4 - row*stride)*SECTORS;
              for (const h of ring.thickness) bands[k++] = h ? Math.max(1, Math.round(255*h)) : 0;
            }
          }
          cells[i++] = p.pos.x + dx;
          cells[i++] = p.pos.y + dy;
          cells[i++] = p.radius;
          cells[i++] = layer===0 && isThorn(p) ? -.9+.75*thornCharge(p) : anatomy ? cellCode(p, world.rules) : p.nodeType;
        }
        const flash = Math.max(0, 1 - (tick - b.observation.lastMeal) / 14);
        emit(
          b === focus ? 9 : background ? 10 : 4,
          (box.minX + box.maxX) / 2 + dx,
          (box.minY + box.maxY) / 2 + dy,
          box.width / 2 + 9,
          box.height / 2 + 9,
          tint,
          flash,
          light?.code ?? 0,
          row++,
          massPoints.length,
        );
        if (shore && z >= 1) for (const p of massPoints) {
          if (p.nodeType === NodeType.FOOT && (b === focus || (!focus && z >= 1.6))) {
            const arrow = footArrow(p,z);
            if (arrow) {
              const { unit, start, length, angle } = arrow, center = start + length/2;
              emit(13,p.pos.x+dx+Math.cos(angle)*center,p.pos.y+dy+Math.sin(angle)*center,
                length/2+3*unit,9*unit,amber,1,angle,unit);
            }
          }
          if (!plantedFoot(fluid,p)) continue;
          const r = Math.max(p.radius, 2.4/z);
          emit(36,p.pos.x+dx,p.pos.y+dy,r,r*1.6,white,padOpacity(fluid,p)*(background ? .47 : 1),0,r);
        }
        if (showBoundDye(world,b,z,layer)) for (const p of massPoints) {
          const ink=stainInk(p);
          if (!ink) continue;
          const r=.75*p.radius, fade=Math.min(1,(r*z-2)/4);
          if (fade>0) emit(28,p.pos.x+dx,p.pos.y+dy,r+1/z,r+1/z,ink.rgb,
            fade*(background ? .47 : 1),0,r,stainHeight(p));
        }
        if (glands) for (let j=0; j<glands.length; j++) {
          const sac = glands[j];
          if (!sac) continue;
          const p = massPoints[j], r = p.radius * .75, opacity = reservoirOpacity(p,z);
          if (opacity > 0) emit(32,p.pos.x+dx,p.pos.y+dy,r,r,sac.rgb,
            opacity * (background ? .47 : 1),0,sac.fill,sac.torn);
        }
        if (power) for (let j=0; j<power.length; j++) {
          if (power[j] === 1) continue;
          const p = massPoints[j], r = p.radius * .75;
          emit(21, p.pos.x + dx, p.pos.y + dy, r, r, white, background ? .47 : 1, 0, power[j], 0);
        }
        if (nectar) for (let j=0; j<nectar.length; j++) {
          const mark = nectar[j];
          if (!mark) continue;
          const p = massPoints[j], pad = p.radius*1.2+1/z;
          const opacity = nectarOpacity(p,mark,z);
          if (opacity > 0) emit(35,p.pos.x+dx,p.pos.y+dy,pad,pad,white,
            opacity * (background ? .47 : 1),0,p.radius,mark/255);
        }
        const folded = unsupported?.get(b);
        if (layer === 0 && z >= .84 && (folded || b.weaponState || b.armorState || b.fangState?.length > 2 || b.fouledFangs || !world.buffers)) {
          for (let j=0; j<massPoints.length; j++) {
            const p = massPoints[j], amount = b.fouledFangs?.[j] ?? p.fouling;
            const r = p.radius + 1/z;
            if (p.reactionArmor > 0) {
              const bound = p.radius*1.2 + 1/z;
              emit(27,p.pos.x+dx,p.pos.y+dy,bound,bound,white,background ? .47 : 1,0,p.radius,p.reactionArmor);
            }
            if (p.venomLoad > 0)
              emit(25,p.pos.x+dx,p.pos.y+dy,r,r,white,background ? .47 : 1,0,p.radius,p.venomLoad);
            if (amount > 0) emit(23,p.pos.x+dx,p.pos.y+dy,r,r,white,background ? .47 : 1,0,p.radius,amount);
            if (p.nodeType !== 0) continue;
            if (world.rules >= FANG_CONTROL_RULES &&
                (folded?.[j] || p.fangExtension === 0 || p.edgeWear || p.rootStrain || p.toxinLoad))
              emit(24,p.pos.x+dx,p.pos.y+dy,r,r,[p.edgeWear ?? 0,p.rootStrain ?? 0,p.toxinLoad ?? 0],
                background ? .47 : 1,0,p.radius,folded?.[j] ? -1 : p.fangExtension ?? 1);
          }
        }
      }
    }
    if (layer === 0) showClasps(world,z,focus,(x,y,angle,half,size,alpha,tension,phase,cleanStart,cleanEnd) => {
      quad(26,x,y,half+size*4,size*4,[tension,+cleanStart,+cleanEnd],alpha,angle,half,phase);
    });
    for (const { x, y, angle, alpha, unit, color, depth, shaft, chord } of caught) {
      const pad = shaft ? 2.4*unit : 2.15*unit + 1/z;
      quad(shaft ? 34 : 31, x, y, pad, pad, rgb.get(color), alpha, angle, shaft ?? unit, chord ?? depth);
    }
    showMuscles(world, focus, z, pin, (x1, y1, x2, y2, activation, pinned) => {
      if (pinned) {
        for (const p of [pinned.p1, pinned.p2]) {
          const radius = p.radius * 1.48 + 0.25;
          quad(5, p.pos.x, p.pos.y, radius + 1, radius + 1, [1, 0.98, 0.8], 0.95, 0, radius);
        }
      }
      const dx = x2 - x1,
        dy = y2 - y1;
      quad(
        11,
        (x1 + x2) / 2,
        (y1 + y2) / 2,
        Math.hypot(dx, dy) / 2,
        1.05,
        pinned ? [1, 0.985, 0.78] : [1, 0.46, 0.36],
        pinned ? 1 : 0.65 + activation * 0.35,
        Math.atan2(dy, dx),
        activation,
      );
    });
    if (layer === 0) wideStrikes(world, lights, z, shapeFor, (cx, cy, r, bearing, color, alpha) => {
      const size = r + 3 / z;
      quad(19, cx, cy, size, size, rgb.get(color), alpha, bearing + .12 * Math.PI, r, .38);
    });
    showDyeEffects(world, focus, z, layer, pin, (pos, r, color, loss) => {
      const size = r + 3 / z;
      quad(19, pos.x, pos.y, size, size, rgb.get(color), 1, 0, r, loss);
    }, (x1, y1, x2, y2, color) => {
      const dx = x2 - x1, dy = y2 - y1;
      quad(15, x1 + dx / 2, y1 + dy / 2, Math.hypot(dx, dy) / 2 + 5 / z, 5 / z,
        rgb.get(color), 1, Math.atan2(dy, dx), 1 / z);
    }, (x, y, color) => quad(16, x, y, 5 / z, 5 / z, rgb.get(color)));
    if (layer === 0) showImpacts(focus, z, (pos, r, alpha) => {
      const size = r + 3 / z;
      quad(17, pos.x, pos.y, size, size, [1, .63, .34], alpha, 0, r);
    });
    if (layer === 0) showGrips(world, focus, z, (p, nx, ny) => {
      const size = Math.max(.82 * p.radius, 6 / z);
      quad(14, p.pos.x - nx * p.radius, p.pos.y - ny * p.radius, size, size * .64,
        [1, .93, .61], 1, Math.atan2(nx, -ny), size);
    });
    const hinge = pinnedBend(world, focus, pin);
    if (hinge) {
      const mid = hinge.pivot.pos;
      const rest = restMark(hinge);
      if (rest) {
        const x = rest.x - mid.x, y = rest.y - mid.y;
        quad(15, mid.x + x / 2, mid.y + y / 2, Math.hypot(x, y) / 2 + 5 / z, 5 / z,
          [.57, .79, 1], 1, Math.atan2(y, x), 1 / z);
      }
      for (const { pos } of [hinge.a, hinge.b]) {
        const x = pos.x - mid.x, y = pos.y - mid.y;
        quad(15, mid.x + x / 2, mid.y + y / 2, Math.hypot(x, y) / 2 + 5 / z, 5 / z,
          [1, .9, .6], 1, Math.atan2(y, x), 1 / z);
      }
    }
    if (pin?.startsWith('growth-')) siteMarks(world, focus, pin, (pos, r, color) => {
      quad(5, pos.x, pos.y, r + 1, r + 1, rgb.get(color), 1, 0, r);
    }, (x1, y1, x2, y2, color) => {
      const dx = x2 - x1, dy = y2 - y1;
      quad(15, x1 + dx / 2, y1 + dy / 2, Math.hypot(dx, dy) / 2 + 5 / z, 5 / z,
        rgb.get(color), 1, Math.atan2(dy, dx), 1 / z);
    });
    if (pin?.startsWith('response-') || pin?.startsWith('growth-')) responseMarks(world, focus, pin, z, (p, r, kind) => {
      quad(5, p.x, p.y, r + 1, r + 1, rgb.get(responseColor[kind]), 1, 0, r);
    }, (x, y, ux, uy, len, kind) => {
      quad(13, x + ux * len / 2, y + uy * len / 2, len / 2 + 3 / z, 9 / z,
        rgb.get(responseColor[kind]), 1, Math.atan2(uy, ux), 1 / z);
    });
    const dietMark = layer === 0 && markedDiet(world, pin);
    if (dietMark) visitDrift(world, m => {
      if (!matchCoat(dietMark, m)) return;
      const r = Math.max(4.5 / z, 3.4);
      quad(5, m.x, m.y, r + 1, r + 1, [1, 0.83, 0.39], 1, 0, r);
    }, null, x, y, w / (2 * z) + 6 / z + 4, h / (2 * z) + 6 / z + 4);
    const feeder = pinnedFeeder(world, focus, pin);
    const organ = feeder?.point ?? pinnedCoatCell(world, focus, pin) ?? pinnedSegment(focus, pin) ?? hinge?.pivot ?? pinnedNeuron(world, focus, pin) ?? pinnedMotor(world, focus, pin);
    if (organ) {
      const r = organ.radius * 1.48 + 0.25 + (feeder ? 5 / z : 0);
      quad(5, organ.pos.x, organ.pos.y, r + 1, r + 1, [1, 0.98, 0.8], 1, 0, r);
      const arrow = dischargeArrow(organ, z, world.rules);
      if (arrow) {
        const { x, y, ux, uy, length } = arrow;
        quad(13, x + ux * length / 2, y + uy * length / 2,
          length / 2 + 3 / z, 9 / z, hinge ? [.5, 1, .88] : [1, .98, .8], 1, Math.atan2(uy, ux), 1 / z);
      }
    }
    if (!heat && layer !== CENSUS_LAYER) for (const ring of world.ripples) {
      const f = (tick - ring.tick) / 48,
        r = ring.birth ? 7 + 16 * f : 9 * (1 - f);
      quad(5, ring.x, ring.y, r + 1, r + 1, rgb.get(palette[ring.birth ? 0 : 1]), 0.65 * (1 - f), 0, r);
    }
    markRoutes(world, trace, z, (pos, color) => quad(16, pos.x, pos.y, 3 / z, 3 / z, rgb.get(color)));
    flush();
  }
  return { get backend() { return fallback?.renderer.backend ?? 'WebGL2'; }, draw };
}

// RGB endpoints of the diagnostic ramps in shaders.mjs. The fourth byte
// of chemistry stores bathymetry, never the opacity of the rendered dye.
const ramps = {
  1: [8, 9, 28, 128, 92, 26],
  2: [8, 4, 20, 5, 89, 74],
  3: [5, 8, 19, 46, 120, 201],
  6: [8, 69, 69, 7, 7, 28],
};
const dye = (value) => Math.max(0, Math.min(255, value));
const traceColors = new Uint8ClampedArray(256 * 3);
for (let v = 0, i = 1; v <= 255; v++) {
  const t = v / 255;
  while (t > traceRamp[i][0]) i++;
  const a = traceRamp[i-1], b = traceRamp[i], f = (t-a[0])/(b[0]-a[0]);
  for (let c = 0; c < 3; c++) traceColors[v*3+c] = a[c+1] + (b[c+1]-a[c+1]) * f;
}
function paintMap(world, layer, pixels, boost, group) {
  const { fluid, state, textures } = world;
  const chemistry = textures?.chemistry;
  if (layer === TRACE_LAYER) {
    const packed = textures?.field;
    for (let i = 0, j = 0; j < pixels.length; i++, j += 4) {
      // Use the raster itself for the same Uint8Clamped rounding as packView.
      if (!packed) pixels[j] = 255 * Math.sqrt(Math.sqrt(fluid.foodTrace[i]));
      const k = 3 * (packed ? packed[j + 2] : pixels[j]);
      pixels[j] = traceColors[k];
      pixels[j+1] = traceColors[k+1];
      pixels[j+2] = traceColors[k+2];
      pixels[j+3] = 255;
    }
    return;
  }
  if (layer === 5) {
    for (let i = 0, j = 0; j < pixels.length; i++, j += 4) {
      const r = chemistry ? chemistry[j] : dye(fluid.densityR[i]);
      const g = chemistry ? chemistry[j + 1] : dye(fluid.densityG[i]);
      const b = chemistry ? chemistry[j + 2] : dye(fluid.densityB[i]);
      const gain = boost ? gains[Math.round(Math.max(r, g, b))] : 0.92;
      pixels[j] = 6 + r * gain;
      pixels[j + 1] = 9 + g * gain;
      pixels[j + 2] = 18 + b * gain;
      pixels[j + 3] = 255;
    }
    return;
  }
  const compare = layer === LIGHT_FOOD_LAYER ? lightFoodRaster(world, group) : null;
  if (compare) layer = 1; // Reuse the exact Light calculation including reef shadows.
  const [r, g, b, endR, endG, endB] = ramps[layer];
  const packed = layer === 6 ? chemistry : textures?.field;
  const light = !packed && layer === 1 ? lightPercent(world) : null;
  const climate = light === null ? null : climateFor(world);
  const channel = layer === 1 ? 0 : layer === 2 ? 1 : 3;
  for (let i = 0, j = 0; j < pixels.length; i++, j += 4) {
    let v;
    if (packed) v = packed[j + channel] / 255;
    else if (layer === 1) v = liveLight(world, i, light, climate);
    else if (layer === 2) v = (state.nutrientField[i] * 155) / 255;
    else if (layer === 3) v = (Math.sqrt(fluid.Vx[i] ** 2 + fluid.Vy[i] ** 2) * 430) / 255;
    else v = state.depthField?.[i] ?? 0.5;
    v = Math.max(0, Math.min(1, v));
    if (compare) {
      compare(i, v, pixels, j);
      continue;
    }
    pixels[j] = r + (endR - r) * v;
    pixels[j + 1] = g + (endG - g) * v;
    pixels[j + 2] = b + (endB - b) * v;
    pixels[j + 3] = 255;
  }
}

/** Emergency display for browsers with hardware acceleration disabled. */
function simpleRenderer(canvas) {
  const shapeFor = makeShapeReader();
  const ctx = canvas.getContext('2d');
  let map, surface, image, lastWorld, lastLayer, lastVersion, lastGroup, lastBoost, lastLand, frame;
  const sky = skyRaster();
  let clouds, wash, opacity;
  function uploadSky(pixels, n) {
    if (!clouds || clouds.width !== n) {
      clouds = canvas.ownerDocument?.createElement('canvas') ?? new OffscreenCanvas(n, n);
      clouds.width = clouds.height = n;
      wash = clouds.getContext('2d');
      opacity = wash.createImageData(n, n);
    }
    opacity.data.set(pixels);
    wash.putImageData(opacity, 0, 0);
  }
  function drawMap(world, layer, group, boost = false) {
    const heat = layer === ABUNDANCE_LAYER ? abundance(world, group) : null;
    const n = heat?.width ?? world.fluid.size;
    const h = heat?.height ?? n;
    if (!map || map.width !== n || map.height !== h) {
      map = canvas.ownerDocument?.createElement('canvas') ?? new OffscreenCanvas(n, h);
      map.width = n;
      map.height = h;
      surface = map.getContext('2d', { alpha: false });
      image = surface.createImageData(n, h);
      lastWorld = null;
    }
    // Pan and zoom reuse the raster between changes of relief.
    const version = layer === 0 || layer === 6 ? terrainEpoch(world) : heat?.version ?? fieldVersion(world);
    const land = layer === 0 && world.fluid.land;
    if (world !== lastWorld || land !== lastLand || layer !== lastLayer || version !== lastVersion ||
        group !== lastGroup || boost !== lastBoost) {
      lastLand = land;
      if (heat) paintAbundance(heat, group, image.data);
      else if (layer === 0) {
        paintMap(world, 6, image.data);
        paintShore(world.fluid, image.data);
      } else paintMap(world, layer, image.data, boost, group);
      lastBoost = boost;
      lastGroup = group;
      surface.putImageData(image, 0, 0);
      lastWorld = world;
      lastLayer = layer;
      lastVersion = version;
    }
    drawRaster(world, map, n, h);
  }
  function drawRaster(world, raster, n, h) {
    if (!frame) return ctx.drawImage(raster, 0, 0, world.width, world.height);
    // A repeating pattern filters across the map seam instead of drawing
    // two separately antialiased tile edges with a gap between them.
    const sx = world.width / n, sy = world.height / h;
    ctx.save();
    ctx.scale(sx, sy);
    ctx.fillStyle = ctx.createPattern(raster, 'repeat');
    ctx.fillRect(frame.left / sx - 1, frame.top / sy - 1,
      (frame.right - frame.left) / sx + 2, (frame.bottom - frame.top) / sy + 2);
    ctx.restore();
  }
  function draw(world, view, layer, focus = null, pin = null, trace = null, group = 0, boost = false, waterOnly = false, lights = null) {
    const heat = layer === ABUNDANCE_LAYER;
    const { x, y, z, w, h } = view;
    const surface = shellDetail(world, layer, z);
    const d = canvas.width / w;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = '#091521';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(z, z);
    ctx.translate(-x, -y);
    frame = chart(world, view);
    if (frame) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
      ctx.clip();
    }
    function at(pos, r, draw) {
      images(frame, pos.x - r, pos.y - r, pos.x + r, pos.y + r, draw, pos);
    }
    function marker(dx, dy, p) {
      ctx.moveTo(p.x + dx + 1.7 / z, p.y + dy);
      ctx.arc(p.x + dx, p.y + dy, 1.7 / z, 0, Math.PI * 2);
    }
    const comparison = layer === LIGHT_FOOD_LAYER;
    const plume = layer === TRACE_LAYER && world.rules >= TRACE_RULES;
    const movingFood = comparison && motionLayer(world), mark = {};
    const pad = movingFood ? markPadding : plume ? 4 + 3/z : 4;
    if (heat || comparison) {
      const overview = abundanceOverview(world, view);
      ctx.globalAlpha = overview ? 1 : heat ? .35 : .4;
      drawMap(world, layer, group);
      ctx.globalAlpha = 1;
      if (overview) {
        if (heat && group % gripBank) {
          const points = sparseMembers(world, group);
          ctx.beginPath();
          for (let i = 0; i < points.length; i += 2) {
            at({ x: points[i], y: points[i + 1] }, 1.7 / z, marker);
          }
          ctx.fillStyle = mapTints[group];
          ctx.fill();
        }
        if (frame) ctx.restore();
        return;
      }
    } else if (layer === 0 && world.fluid.land) drawMap(world, 0);
    else if (layer === 0 && hasShelves(world.habitat)) drawMap(world, 6);
    else if (plume || layer === 5 || ramps[layer]) drawMap(world, layer, undefined, layer === 5 && boost);
    else lastWorld = null;
    // A wash over cached relief keeps the depth raster reusable at dusk.
    const dim = layer === 0 && waterDimmer(world);
    if (dim) {
      ctx.fillStyle = `rgba(0,0,0,${dim})`;
      ctx.fillRect(x - w/(2*z), y - h/(2*z), w/z, h/z);
    } else if (layer === 0 && sky(world, uploadSky)) {
      drawRaster(world, clouds, clouds.width, clouds.height);
    }
    function disk(item, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, 2 * Math.PI);
      ctx.fill();
    }
    function rock(dx, dy, r) {
      disk({ x: r.x + dx, y: r.y + dy }, r.radius, r.fixed ? '#304551' : '#4b656e');
    }
    let unsupported;
    const caught = [];
    if (layer === 0 && !waterOnly) unsupported = showTeeth(world, view, frame, shapeFor, focus, lights,
      (...args) => canvasTooth(ctx, at, ...args), caught);
    for (const r of world.rocks) at(r, r.radius, rock);
    if (waterOnly) {
      if (frame) ctx.restore();
      return;
    }
    if (!heat && layer !== CENSUS_LAYER) {
      const hw = w / (2 * z) + pad, hh = h / (2 * z) + pad;
      let foodStarted = false;
      function drift(dx, dy, m) {
        const pos = { x: m.x + dx, y: m.y + dy };
        if (m.kind !== 'seed') return disk(pos, 0.8, '#ffabe4');
        disk(pos, 2.2, '#98ffc2');
        if (world.rules >= SEED_SIGHT_RULES && Number.isFinite(m.coat) && z >= 0.7) {
          const [r, g, b] = seedPigment(m.coat, coreTint);
          disk(pos, 1.65, '#142735');
          disk(pos, 1.35, `rgb(${Math.round(r*255)},${Math.round(g*255)},${Math.round(b*255)})`);
        }
      }
      function plankton(dx, dy, pos) {
        if (!foodStarted) ctx.fillStyle = '#ffe19a';
        foodStarted = true;
        ctx.fillRect(pos.x + dx, pos.y + dy, 0.7, 0.7);
      }
      function fragment(dx, dy, scrap) {
        canvasRemnant(ctx, dx, dy, scrap);
      }
      function moving(dx, dy, pos) {
        const px = pos.x + dx, py = pos.y + dy;
        ctx.save();
        ctx.globalAlpha = mark.opacity;
        const color = driftTint[mark.kind];
        if (mark.span * z > 1) {
          const x0 = px - mark.dx, y0 = py - mark.dy;
          const fade = ctx.createLinearGradient(x0, y0, px, py);
          fade.addColorStop(0, color + '00');
          fade.addColorStop(1, color + 'd0');
          ctx.strokeStyle = fade;
          ctx.lineWidth = Math.max(1.35/z, mark.radius * .54);
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(px, py); ctx.stroke();
        }
        disk({ x:px, y:py }, mark.radius + .75/z, '#142437');
        disk({ x:px, y:py }, mark.radius, color);
        ctx.restore();
      }
      visitDrift(world, m => at(m, 2.2, drift), p => {
        if ((comparison || plume) && !(p.life > 0)) return;
        if (plume ? traceHead(p, z, mark) : movingFood && particleMark(p, z, mark)) {
          at(p.pos, mark.span + mark.radius + 1/z, moving);
        } else {
          at(p.pos, .7, plankton);
          if (layer === 0 && p.remnant !== undefined) {
            const scrap = remnantPose(p, z);
            if (scrap) at(scrap, scrap.r + 1/z, fragment);
          }
        }
      }, x, y, hw, hh);
    }
    // The observed animal draws last, including across GPU batch boundaries.
    // Keep the population in its original physical and traversal order.
    const n = world.population.length;
    const severs = layer === 0 && z > .48 && recentSevers(world);
    for (let slot = 0; slot < n + (focus ? 1 : 0); slot++) {
      const b = slot === n ? focus : world.population[slot];
      if (slot < n && b === focus) continue;
      const box = b.getBoundingBox?.();
      if (frame && box) {
        images(frame, box.minX - 96, box.minY - 96, box.maxX + 96, box.maxY + 96, paintBody, b);
        continue;
      }
      if (box && (box.minX > x + w / (2 * z) + 20 || box.maxX < x - w / (2 * z) - 20 ||
          box.minY > y + h / (2 * z) + 20 || box.maxY < y - h / (2 * z) - 20)) continue;
      paintBody(0, 0, b);
    }
    function paintBody(dx, dy, b) {
      if (dx || dy) ctx.translate(dx, dy);
      const light = layer === 0 && lights?.get(b.id);
      if (heat && group % gripBank) ctx.globalAlpha = b !== focus && !matchesAbundance(world,b,group) ? .24 : 1;
      else if (focus) ctx.globalAlpha = !light && b !== focus && layer === 0 ? 0.47 : 1;
      const { massPoints, springs } = shapeFor(b);
      const tint = tintFor(b, layer, world, trace, group);
      if (z >= 0.6) for (const p of massPoints) {
        if (p.nodeType !== 5 && p.nodeType !== 7) continue;
        const flow = motorFlow(p);
        if (!flow || (!flow.x && !flow.y)) continue;
        const strength = Math.min(1, Math.hypot(flow.x, flow.y) / 0.18);
        const jet = p.nodeType === 7;
        const length = 2 * p.radius * (jet ? 1.6 + 4.1 * strength : 2 + 3.2 * strength);
        const a = dischargeBearing(flow, world.rules);
        const u = length * Math.cos(a), v = length * Math.sin(a);
        const { x, y } = p.pos;
        ctx.beginPath();
        ctx.moveTo(x, y);
        if (jet) ctx.lineTo(x + u, y + v);
        else ctx.bezierCurveTo(x + u * .4 - v * .3, y + v * .4 + u * .3,
          x + u * .6 + v * .3, y + v * .6 - u * .3, x + u, y + v);
        ctx.strokeStyle = jet ? '#8eeaff' : tint;
        ctx.lineWidth = .23 + .65 * strength;
        ctx.stroke();
      }
      ctx.strokeStyle = ctx.fillStyle = tint;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let frayed;
      const showTissue = showLinkTissue(layer,z,world.rules);
      let strand = tint;
      for (const s of springs) {
        if (layer === 0 && s.fray > 0) {
          const pose = frayPose(s, z);
          if (pose) {
            (frayed ??= []).push(pose);
            continue;
          }
        }
        if (showTissue && s.girth !== undefined) continue;
        const color = (layer === 0 && !showTissue && compactLinkColor(s)) || tint;
        if (strand !== color) {
          ctx.stroke();
          ctx.beginPath();
          ctx.strokeStyle = strand = color;
        }
        ctx.moveTo(s.p1.pos.x, s.p1.pos.y);
        ctx.lineTo(s.p2.pos.x, s.p2.pos.y);
      }
      ctx.stroke();
      ctx.strokeStyle = tint;
      if (layer === 0 && z >= .48 && b.filterWeb) canvasFilter(ctx,b.filterWeb,massPoints,z);
      const power = surface && z >= .84 && displayedPower(world,b);
      const stained = showBoundDye(world,b,z,layer);
      const glands = layer === 0 && z >= .84 && reservoirsFor(world, b);
      const nectar = layer === 0 && z >= .84 && nectarFor(world,b);
      for (let j=0; j<massPoints.length; j++) {
        const p = massPoints[j];
        // Canvas has no surface buffer. Keep a fine rim around the
        // physical disk at inspection scale so it cannot bury a neighbor.
        const rim = layer === 0 && !(surface && p.shell > 0)
          ? Math.min(.35 * p.radius, 1.25 / z) : .35 * p.radius;
        let block = 0, loss = 0;
        disk(p.pos, p.radius + rim, tint);
        if (light && massPoints[light.index]) {
          const alpha = ctx.globalAlpha;
          const flash = cellLight(p, massPoints[light.index], light);
          if (j === light.index && light.role === DEFENSE) block = flash;
          if (j === light.index && light.role === LOSS) loss = flash;
          ctx.globalAlpha *= light.role === DEFENSE || light.role === LOSS ? flash * (1 - .8*surface) : flash;
          disk(p.pos, p.radius + rim, lightColors[light.role]);
          ctx.globalAlpha = alpha;
        }
        if (b === focus) {
          ctx.lineWidth = 1.4 / z;
          ctx.strokeStyle = '#effffb';
          ctx.stroke();
        }
        if (surface || (layer === 0 && z > 1.3)) {
          const r = p.radius;
          const alpha = ctx.globalAlpha;
          if (surface) ctx.globalAlpha = alpha * surface;
          disk(p.pos, r, '#0c2238');
          disk(p.pos, .76 * r, isThorn(p) ? thornColor(p) : p.nodeType === 0 ? '#ff4055' : tissueColor(p.nodeType));
          if (p.nodeType === 1) disk(p.pos, (p.fedLastTick ? .55 : .41) * r, '#060c19');
          if (p.nodeType === NodeType.FOOT && r*z*d > 3.6) canvasFoot(ctx,p);
          if (isThorn(p)) {
            ctx.fillStyle = '#352547';
            ctx.beginPath();
            ctx.moveTo(p.pos.x,p.pos.y-r*.54);
            ctx.lineTo(p.pos.x-r*.32,p.pos.y);
            ctx.lineTo(p.pos.x,p.pos.y+r*.54);
            ctx.lineTo(p.pos.x+r*.32,p.pos.y);
            ctx.fill();
          } else if (p.nodeType === 0 && r*z*d > 3.6) {
            disk(p.pos, (p.fedLastTick ? .35 : .18)*r, p.fedLastTick ? '#fff7dc' : '#ff9192');
          }
          if (p.nodeType === 6) {
            const dx = p.seesTarget ? Math.cos(p.nearestTargetDirection) * .26 * r : 0;
            const dy = p.seesTarget ? Math.sin(p.nearestTargetDirection) * .26 * r : 0;
            disk({ x: p.pos.x + dx, y: p.pos.y + dy }, .41 * r, '#041527');
          }
          if (stained) canvasStain(ctx,p,z);
          if (glands?.[j]) canvasReservoir(ctx,p,glands[j],z);
          if (power && power[j] < 1) canvasPower(ctx, p, power[j], z);
          if (p.venomLoad > 0 && z >= .84) canvasVenom(ctx,p,z);
          const fouling = b.fouledFangs?.[j] ?? p.fouling;
          if (fouling > 0) canvasFouling(ctx,p,fouling,z);
          if (p.nodeType === 0 && z >= .84 && world.rules >= FANG_CONTROL_RULES) {
            const folded = unsupported?.get(b)?.[j];
            if (folded || p.fangExtension === 0 || p.edgeWear || p.rootStrain || p.toxinLoad)
              canvasSocket(ctx,p,folded,z);
          }
          if (surface && (p.shell > 0 || p.shellHit !== undefined || loss))
            canvasShell(ctx,p,world.tick,z*d,alpha*surface,block,loss);
          ctx.globalAlpha = alpha;
        }
        if (stained && !surface && layer !== 0) canvasStain(ctx,p,z);
        if (nectar?.[j]) canvasNectar(ctx,p,nectar[j],z);
        if (layer === 0 && z >= .84 && p.reactionArmor > 0) canvasArmor(ctx,p,z);
        if (layer === 0 && p.nodeType === NodeType.FOOT && z >= 1 && (b === focus || (!focus && z >= 1.6))) {
          const arrow = footArrow(p,z);
          if (arrow) canvasFootArrow(ctx,p,arrow);
        }
        if (layer === 0 && world.fluid.land && z >= 1 && plantedFoot(world.fluid,p)) {
          const r = Math.max(p.radius, 2.4/z), alpha = ctx.globalAlpha;
          ctx.globalAlpha = alpha * padOpacity(world.fluid,p);
          ctx.lineWidth = .104*r;
          for (let j=-1; j<=1; ++j) {
            disk({ x:p.pos.x + j*.52*r, y:p.pos.y + (1.21-.14*Math.abs(j))*r }, .18*r, '#fff1bf');
            ctx.strokeStyle = '#422d26';
            ctx.stroke();
          }
          ctx.globalAlpha = alpha;
        }
      }
      if (showTissue) showLinks(springs, z, world.tick, tint, ctx.globalAlpha, null, ctx);
      if (frayed) for (const pose of frayed) canvasFray(ctx, pose, z, tint);
      if (severs && severs.has(b.id)) showSevers(severs.get(b.id), massPoints, world.tick, z, ctx.globalAlpha, null, ctx);
      if (showFlow(world,layer,z)) showAffinity(massPoints,world.tick,z,ctx.globalAlpha,b === focus,null,ctx);
      if (dx || dy) ctx.translate(-dx, -dy);
    }
    ctx.globalAlpha = 1;
    if (layer === 0) canvasClasps(ctx,frame,world,z,focus);
    for (const pose of caught) canvasEmbedded(ctx,frame,pose);
    if (layer === 0) wideStrikes(world, lights, z, shapeFor, (cx, cy, r, bearing, color, alpha) => {
      ctx.globalAlpha = alpha;
      at({ x: cx, y: cy }, r + 3/z, (dx, dy) => {
        ctx.beginPath();
        ctx.arc(cx+dx, cy+dy, r, bearing - .38*Math.PI, bearing + .38*Math.PI);
        ctx.lineWidth = 4/z;
        ctx.strokeStyle = '#101421';
        ctx.stroke();
        ctx.lineWidth = 2/z;
        ctx.strokeStyle = color;
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    });
    function paintPins(dx, dy) {
      if (dx || dy) ctx.translate(dx, dy);
      showMuscles(world, focus, z, pin, (x1, y1, x2, y2, activation, pinned) => {
        if (pinned) {
          ctx.lineWidth = 1.6 / z;
          ctx.strokeStyle = '#fff7cf';
          for (const p of [pinned.p1, pinned.p2]) {
            ctx.beginPath();
            ctx.arc(p.pos.x, p.pos.y, p.radius * 1.48 + 0.25, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.lineWidth = 0.55 + activation * 0.8;
        ctx.strokeStyle = pinned ? '#fff7cf' : 'rgba(255, 139, 110, ' + (0.62 + activation * 0.38) + ')';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });
      const dyeStroke = color => {
        ctx.strokeStyle = '#0b1120';
        ctx.lineWidth = 4.2 / z;
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 / z;
        ctx.stroke();
      };
      showDyeEffects(world, focus, z, layer, pin, (pos, r, color, loss) => {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, -Math.PI / 2, 2 * Math.PI * loss - Math.PI / 2);
        dyeStroke(color);
      }, (x1, y1, x2, y2, color) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        dyeStroke(color);
      }, (x, y, color) => {
        ctx.beginPath();
        ctx.arc(x, y, 4 / z, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = '#0b1120';
        ctx.lineWidth = 1.2 / z;
        ctx.stroke();
      });
      if (layer === 0) showImpacts(focus, z, (pos, r, alpha) => {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, 0, 2 * Math.PI);
        ctx.strokeStyle = 'rgba(15,13,20,' + alpha + ')';
        ctx.lineWidth = 4.2 / z;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,161,87,' + alpha + ')';
        ctx.lineWidth = 2 / z;
        ctx.stroke();
      });
      if (layer === 0) showGrips(world, focus, z, (p, nx, ny) => {
        const a = Math.atan2(-ny, -nx);
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.radius, a - .62, a + .62);
        const thickness = Math.max(2 / z, .16 * p.radius);
        ctx.lineWidth = thickness + 2 / z;
        ctx.strokeStyle = '#091521';
        ctx.stroke();
        ctx.lineWidth = thickness;
        ctx.strokeStyle = '#ffe79b';
        ctx.stroke();
      });
      const hinge = pinnedBend(world, focus, pin);
      if (hinge) {
        const [a, mid, b] = [hinge.a.pos, hinge.pivot.pos, hinge.b.pos];
        const rest = restMark(hinge);
        if (rest) {
          ctx.beginPath();
          ctx.moveTo(mid.x, mid.y);
          ctx.lineTo(rest.x, rest.y);
          ctx.strokeStyle = ctx.fillStyle = '#91caff';
          ctx.lineWidth = 2 / z;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(rest.x, rest.y, 3 / z, 0, 2 * Math.PI);
          ctx.fill();
        }
        for (const [pixels, color] of [[4.5, '#071726'], [2, '#ffe69b']]) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mid.x, mid.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = ctx.fillStyle = color;
          ctx.lineWidth = pixels / z;
          ctx.stroke();
          for (const p of [a, mid, b]) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, (.5 * pixels + 1.7) / z, 0, 2 * Math.PI);
            ctx.fill();
          }
        }
      }
      if (pin?.startsWith('growth-')) siteMarks(world, focus, pin, (pos, r, color) => {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 / z;
        ctx.stroke();
      }, (x1, y1, x2, y2, tint) => {
        for (const [pixels, color] of [[4.5, '#071726'], [2, tint]]) {
          ctx.strokeStyle = ctx.fillStyle = color;
          ctx.lineWidth = pixels / z;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          for (const [x, y] of [[x1, y1], [x2, y2]]) {
            ctx.beginPath();
            ctx.arc(x, y, (pixels / 2 + 1.7) / z, 0, 2 * Math.PI);
            ctx.fill();
          }
        }
      });
      if (pin?.startsWith('response-') || pin?.startsWith('growth-')) responseMarks(world, focus, pin, z, (p, r, kind) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = responseColor[kind];
        ctx.lineWidth = 2 / z;
        ctx.stroke();
      }, (x, y, ux, uy, len, kind) => {
        const tx = x + ux * len, ty = y + uy * len;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(tx, ty);
        ctx.lineTo(tx - (ux - uy) * 5 / z, ty - (uy + ux) * 5 / z);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - (ux + uy) * 5 / z, ty - (uy - ux) * 5 / z);
        ctx.strokeStyle = '#091521';
        ctx.lineWidth = 4 / z;
        ctx.stroke();
        ctx.strokeStyle = responseColor[kind];
        ctx.lineWidth = 2 / z;
        ctx.stroke();
      });
      const feeder = pinnedFeeder(world, focus, pin);
      const organ = feeder?.point ?? pinnedCoatCell(world, focus, pin) ?? pinnedSegment(focus, pin) ?? hinge?.pivot ?? pinnedNeuron(world, focus, pin) ?? pinnedMotor(world, focus, pin);
      if (organ) {
        ctx.strokeStyle = '#fff7cf';
        ctx.lineWidth = 1.6 / z;
        ctx.beginPath();
        ctx.arc(organ.pos.x, organ.pos.y, organ.radius * 1.48 + 0.25 + (feeder ? 5 / z : 0), 0, 2 * Math.PI);
        ctx.stroke();
        const arrow = dischargeArrow(organ, z, world.rules);
        if (arrow) {
          const { x, y, ux, uy, length } = arrow;
          const tx = x + ux * length, ty = y + uy * length;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(tx, ty);
          ctx.moveTo(tx - (ux - uy) * 5 / z, ty - (uy + ux) * 5 / z);
          ctx.lineTo(tx, ty);
          ctx.lineTo(tx - (ux + uy) * 5 / z, ty - (uy - ux) * 5 / z);
          ctx.strokeStyle = '#091521';
          ctx.lineWidth = 4 / z;
          ctx.stroke();
          ctx.strokeStyle = hinge ? '#80ffe0' : '#fff7cf';
          ctx.lineWidth = 2 / z;
          ctx.stroke();
        }
      }
      if (dx || dy) ctx.translate(-dx, -dy);
    }
    if (!frame) paintPins(0, 0);
    else if (focus) {
      const box = focus.getBoundingBox(), margin = 96 + 96 / z;
      images(frame, box.minX - margin, box.minY - margin, box.maxX + margin, box.maxY + margin, paintPins);
    }
    const dietMark = layer === 0 && markedDiet(world, pin);
    if (dietMark) {
      ctx.strokeStyle = '#ffd464';
      ctx.lineWidth = 1.5 / z;
      const r = Math.max(4.5 / z, 3.4);
      function ring(dx, dy, m) {
        ctx.beginPath();
        ctx.arc(m.x + dx, m.y + dy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      visitDrift(world, m => {
        if (matchCoat(dietMark, m)) at(m, r, ring);
      }, null, x, y, w / (2 * z) + 6 / z + 4, h / (2 * z) + 6 / z + 4);
    }
    markRoutes(world, trace, z, (pos, color) => at(pos, 2.4 / z, (dx, dy) => {
      const p = { x: pos.x + dx, y: pos.y + dy };
      disk(p, 2.4 / z, '#051420');
      disk(p, 1.65 / z, color);
    }));
    if (frame) ctx.restore();
  }
  return { backend: 'Canvas 2D', draw };
}
