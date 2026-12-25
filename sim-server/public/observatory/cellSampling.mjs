import { ExchangeLane } from './parallelExchange.mjs';
import { CourseBatch, searchCourses } from './courseSampling.mjs';
import { CellDispatch, readOpening, readLight } from './cellDispatch.mjs';
import { SweepSamples, searchSweeps } from './sweepSampling.mjs';
import { lightFrame } from './bodyOwners.mjs';
import { supportsOwnerRules } from './ownerBudget.mjs';
import { groundAt } from '../full-sim/js/engine/land.mjs';
import { readsGeometryOnly } from './geometryObservers.mjs';
import { transportFor, MeshBatch, commitMesh, sampleMeshes, restoreWater, stageMotion, settleTurn, metabolicRates } from './meshSampling.mjs';
import { BodyMotion, PARALLEL_WATER_RULES, publishContact, rigidShare, TOTALS,
  WaterContact, waterSettings } from '../full-sim/js/classes/waterContact.mjs';

// Terrain rows store x, y, grid X/Y, wrapped index and bilinear land cover.
// Water rows append previous x/y, mobile mass, rigidity, movement, then the
// updated previous position, drag force and wake. Keep doubles throughout.
const TERRAIN = 6;
const WATER = 17;
// Body offsets, entrainment, current strength, coupling, seven motion values,
// then the contact measurements. The next offset ends the current body.
const BODY = 11 + TOTALS;

function terrain(field, v, j) {
  const x = v[j], y = v[j+1];
  const gx = v[j+2] = Math.floor(x / field.scaleX);
  const gy = v[j+3] = Math.floor(y / field.scaleY);
  v[j+4] = field.IX(gx, gy);
  v[j+5] = groundAt(field, x, y);
}

function sampleWater(field, { values: v, meta: b, mesh, from, to, Vx, Vy, settings, order }) {
  const frame = new BodyMotion(), contact = new WaterContact();
  for (let row = from; row < to; row += BODY) {
    const k = order ? order[row / BODY] * BODY : row;
    const first = b[k], end = b[k+BODY];
    if (mesh) restoreWater(mesh,k/BODY,v,first,end,WATER);
    frame.reset();
    for (let j = first; j < end; j += WATER) {
      terrain(field, v, j);
      if (v[j+8]) frame.add(v[j+8], v[j], v[j+1], v[j+6], v[j+7]);
    }
    frame.center();
    for (let j = first; j < end; j += WATER)
      if (v[j+8]) frame.rotate(v[j+8], v[j], v[j+1], v[j+6], v[j+7]);
    frame.finish();
    b[k+4] = frame.cx;
    b[k+5] = frame.cy;
    b[k+6] = frame.dx;
    b[k+7] = frame.dy;
    b[k+8] = frame.inverseMass;
    b[k+9] = frame.inverseInertia;
    b[k+10] = frame.turn;
    contact.reset(settings, b[k+1], b[k+2], b[k+3], frame);
    for (let j = first; j < end; j += WATER) {
      const index = v[j+4];
      const wet = field.land?.[index] === 1 ? 0 : 1 - v[j+5];
      if (!wet || !v[j+10]) {
        v[j+15] = v[j+16] = 0;
        continue;
      }
      const vx = Vx[index], vy = Vy[index];
      contact.sample(v[j], v[j+1], v[j+6], v[j+7], v[j+9], v[j+10], wet,
        Number.isFinite(vx) ? vx : 0, Number.isFinite(vy) ? vy : 0);
      v[j+11] = contact.px;
      v[j+12] = contact.py;
      v[j+13] = contact.fx;
      v[j+14] = contact.fy;
      v[j+15] = contact.wx;
      v[j+16] = contact.wy;
    }
    b.set(contact.totals, k+11);
  }
}

// Only one cell job can be outstanding per lane. Retain the worker's
// views of shared memory for the command pass. It needs only a signal,
// even if the intervening messages were particle, eye or light jobs.
const lanes = new WeakMap();
const mealViews = new WeakMap();

// The motion command binds the opening food grid once per worker, including
// after a resize. In subsequent ticks only the changing particle offset n
// travels over the channel. The sight pool owns the read lease.
function mealView(field, job) {
  if (job.food) {
    let views = mealViews.get(field);
    if (!views) mealViews.set(field, views=[]);
    views[job.lane] = job.food;
  }
  if (job.foodOffset === undefined) return;
  const view = mealViews.get(field)[job.lane];
  view.n = job.foodOffset;
  return view;
}

export function sampleCells(field, job) {
  if (job.courses) return searchCourses(field,job);
  if (job.motion) {
    const current = lanes.get(field)?.[job.lane];
    if (current?.mesh?.generation !== job.generation || current.mesh.step !== job.step)
      throw Error('Out of order motion command');
    readLight(field,job);
    if (job.from!==undefined) {
      current.from=job.from;
      current.to=job.to;
    }
    current.motion = true;
    current.owners = job.owners;
    if (current.owners) current.owners.data = current.mesh.data;
    current.food = mealView(field,job);
    try {
      sampleMeshes(field,current,WATER,BODY);
    } finally {
      if (current.food) Atomics.sub(current.food.remaining,0,1);
    }
    if (job.sweep) searchSweeps(field,current,job.sweep,WATER,BODY);
    Atomics.sub(current.remaining,0,1);
    return;
  }
  job=readOpening(field,job);
  if (job.lane !== undefined) {
    let pending = lanes.get(field);
    if (!pending) lanes.set(field, pending = []);
    pending[job.lane] = job.mesh ? job : undefined;
  }
  if (job.meta) sampleWater(field, job);
  else for (let j = job.from; j < job.to; j += TERRAIN) terrain(field, job.values, j);
  if (job.mesh) sampleMeshes(field, job, WATER, BODY);
  Atomics.sub(job.remaining, 0, 1);
}

const mobileMass = p => !p.isFixed && p.invMass > 0 ? p.mass : 0;
const movement = p => p.isFixed ? 0 : p.movementType;

// Only one body is integrated at a time. Reuse a cursor rather than
// allocating a view per creature or attaching worker state to its cells.
class CellSamples {
  starts = [];
  values = null;
  // In the synchronous owner turn, the command phase has already
  // checked this exact pose. Foreign fields still invalidate the proof.
  // Plain at() remains a complete check for all other callers.
  turn(slot, points, plan) {
    if (plan?.verified && plan===this.owners[slot] && plan.points===points && plan.n===points.length &&
        plan.verified===this.mesh.step) {
      this.stats.reusedPoses++;
      return this.select(slot,this.starts[slot]);
    }
    return this.at(slot,points);
  }
  at(slot, points) {
    this.checked = this.committedGeometry = null;
    const start = this.starts[slot];
    if (this.starts[slot + 1] !== start + this.stride * points.length) return;
    // Surgery and earlier contacts can change the mesh before its turn.
    // Any mismatch leaves the entire body on the original sampling path.
    const rows = this.values;
    for (let i = 0, j = start; i < points.length; i++, j += this.stride) {
      const { x, y } = points[i].pos;
      if (x !== rows[j] || y !== rows[j + 1]) return;
    }
    return this.select(slot,start);
  }
  select(slot,start) {
    this.checked = this.committedGeometry = null;
    this.start = start;
    this.slot = slot;
    this.offset = slot * BODY;
    return this;
  }
  // Test again after joint counts are current. Changes to mass, momentum
  // or grip can invalidate the motion frame without changing positions.
  matches(body) {
    if (!this.settings) return;
    const v = this.values, b = this.meta, k = this.offset;
    if (b[k+1] !== body.fluidEntrainment || b[k+2] !== body.fluidCurrentStrength ||
        b[k+3] !== (body.waterCoupling ?? 1)) return;
    for (let i = 0, j = this.start; i < body.massPoints.length; i++, j += WATER) {
      const p = body.massPoints[i];
      if (p.prevPos.x !== v[j+6] || p.prevPos.y !== v[j+7] || mobileMass(p) !== v[j+8] ||
          rigidShare(p) !== v[j+9] || movement(p) !== v[j+10]) return;
    }
    return this;
  }
  motion(frame) {
    const k = this.offset, b = this.meta;
    frame.cx = b[k+4];
    frame.cy = b[k+5];
    frame.dx = b[k+6];
    frame.dy = b[k+7];
    frame.inverseMass = b[k+8];
    frame.inverseInertia = b[k+9];
    frame.turn = b[k+10];
  }
  // A held rhythm uses translation alone. The water pass already measured
  // it with the same mass weighting. New cells and pins have different
  // sensory semantics, and an intervening impulse can edit prevPos.
  translation(points, out) {
    if (!this.settings) return false;
    const rows = this.values;
    for (let i = 0, j = this.start; i < points.length; i++, j += WATER) {
      const p = points[i];
      if (p.ageTicks === 0 || p.isFixed || !(p.mass > 0) || p.mass !== rows[j+8] ||
          p.prevPos.x !== rows[j+6] || p.prevPos.y !== rows[j+7]) return false;
    }
    out[0] = this.meta[this.offset+6];
    out[1] = this.meta[this.offset+7];
    return true;
  }
  apply(i, p, fluid, x, y, index) {
    const j = this.start + i * WATER, v = this.values;
    p.prevPos.x = v[j+11];
    p.prevPos.y = v[j+12];
    p.force.x += v[j+13];
    p.force.y += v[j+14];
    if (v[j+15] || v[j+16]) fluid.addVelocity(x, y, v[j+15], v[j+16], index);
  }
  integrate(body, fluid, dt, dyeState) {
    return this.mesh && commitMesh(this, body, fluid, WATER, dt, dyeState);
  }
  maintenance(body, dt) {
    return this.mesh && metabolicRates(this, body, dt);
  }
  publish(body) {
    this.stats.coupled += body.massPoints.length;
    publishContact(body, this.meta, this.offset + 11);
  }
  gridX(i) { return this.values[this.start + this.stride * i + 2]; }
  gridY(i) { return this.values[this.start + this.stride * i + 3]; }
  index(i) { return this.values[this.start + this.stride * i + 4]; }
  ground(i) { return this.values[this.start + this.stride * i + 5]; }
}

function packWater(batch, population, mesh, fields) {
  if (!batch.meta || batch.meta.length < BODY * (population.length + 1))
    batch.meta = new Float64Array(new SharedArrayBuffer(8 * BODY * (population.length + 256)));
  const v = batch.values, b = batch.meta;
  let k = 0, j = 0;
  for (const body of population) {
    b[k] = j;
    b[k+1] = body.fluidEntrainment;
    b[k+2] = body.fluidCurrentStrength;
    b[k+3] = body.waterCoupling ?? 1;
    if (mesh && mesh.pack(body, k / BODY, fields)) j += body.massPoints.length * WATER;
    else for (const p of body.massPoints) {
      v[j] = p.pos.x;
      v[j+1] = p.pos.y;
      v[j+6] = p.prevPos.x;
      v[j+7] = p.prevPos.y;
      v[j+8] = mobileMass(p);
      v[j+9] = rigidShare(p);
      v[j+10] = movement(p);
      j += WATER;
    }
    k += BODY;
  }
  b[k] = j;
  return b;
}

// While the world builds its spatial index, the drift workers can read the
// published water bank. Only the world thread ever writes the next bank.
export function cellPool(field, workers, pool, minimum = 512, fields) {
  const { land, size, scaleX, scaleY, IX } = field;
  const remaining = new Int32Array(new SharedArrayBuffer(4));
  const batch = new CellSamples();
  const mesh = new MeshBatch();
  const sweeps = new SweepSamples();
  batch.owners = mesh.owners;
  batch.transportFor = (body,slot) => transportFor(batch,body,slot);
  batch.settle = (slot,plan,field,dt,cells) => settleTurn(batch,slot,plan,field,dt,cells);
  // A force field needs a living target. A successful birth
  // edits shared maps, so first close every remaining bill against the
  // opening field. Use a separate cursor to keep the attacker's samples.
  const target = Object.create(batch);
  batch.beforeContact = body => {
    const plan = mesh.plans.get(body);
    if (!plan || batch.prepared[plan.slot] !== plan) return;
    if (plan.due)
      settleTurn(batch,plan.slot,plan,batch.fluid,batch.settings.dt,target.turn(plan.slot,body.massPoints,plan));
    // The field can select this cell even when the bill was settled by
    // a previous field or by reproduction. Recheck forces on its turn.
    plan.verified=0;
  };
  batch.beforeBirth = () => {
    if (batch.flushed) return;
    batch.flushed = true;
    for (let i=batch.prepared.length-1; i>=0; --i) {
      const plan = batch.prepared[i];
      if (plan?.due)
        settleTurn(batch,i,plan,batch.fluid,batch.settings.dt,target.turn(i,plan.points,plan));
    }
  };
  const jobs = [];
  const lanes = new BodyLanes(workers.length);
  const mealBindings = [];
  let seedBuffer;
  const dispatch = pool.retainBuffers && new CellDispatch();
  batch.prepareMotion = (population, field, dt, draws, tick, sight) => {
    if (!batch.mesh || !mesh.pending) return;
    const prepared = batch.prepared ??= [];
    prepared.length = population.length;
    prepared.fill(null);
    // Send the first animals due to move, then overlap their integration
    // with preparing the other lane. No barrier on the world thread.
    // A body without collectors can work even when the world has too
    // few leaves for the solar job or the sky has not arrived yet.
    const light = mesh.own && (lightFrame(field) ?? { count:0, lightField:field.lightField });
    if (light && stats.ownerBills === undefined) Object.assign(stats, {
      ownerBills:0, ownerPoints:0, ownerSolved:0, ownerSolvedPoints:0, ownerMotors:0,
      muscleBills:0,transportBodies:0,transportPoints:0,
      ownerLate:0, ownerRejected:0, ownerSeeds:0, ownerCarried:0,
      commandBodies:0,commandPoints:0,commandMisses:0,foodSearches:0,seedSearches:0,
    });
    const cfg = mesh.settings;
    const grid=population[0]?.spatialGrid;
    const ordinary=readsGeometryOnly(grid);
    batch.verifyOnce = !!(dispatch && light && ordinary && !grid.omitFieldForce &&
      !cfg.PHOTOSYNTH_NEUTRALIZE_NON_PHOTOSYNTH_NEIGHBORS);
    const canSearch = light && sight?.foodGrid?.stride && !sight.oversize && ordinary &&
      sight.size===cfg.GRID_CELL_SIZE && sight.cols===cfg.GRID_COLS &&
      sight.cols===Math.ceil(cfg.WORLD_WIDTH/sight.size) && Atomics.load(sight.indexed,0);
    batch.foodParticles = canSearch ? sight.particles : null;
    batch.foodSignals = canSearch ? sight.foodSignals : null;
    // A new batch cannot start while a motion lane still holds its lease.
    batch.seedSignals = batch.foodSignals && grid?.seedCourse?.snapshot?.(seedBuffer);
    if (batch.seedSignals) seedBuffer=batch.seedSignals;
    batch.fluid = light ? field : null;
    batch.flushed = false;
    batch.courses = ordinary && courses.active ? courses : null;
    batch.sweeps = null;
    // Each worker gets the bodies due first while the rest are still
    // being prepared. A lane owns both slices and processes them FIFO.
    // Partition by turn rank, so compaction and unequal lane loads
    // never send an urgent creature behind a later range.
    const waves=dispatch && light && jobs.length>=3 && population.length>=96 &&
      cfg.PARALLEL_WAVES !== false && typeof DedicatedWorkerGlobalScope !== 'undefined' ? 2 : 1;
    const boundary=Math.floor(population.length*.56);
    for (let wave=0; wave<waves; wave++) for (let i=jobs.length-1; i>=0; i--) {
      const active=jobs[i];
      let job=active;
      if (waves>1) {
        let split=active.to;
        while (split>active.from && active.order[split/BODY-1]>=boundary) split-=BODY;
        job=wave ? {...active,to:split} : {...active,from:split};
        if (job.to<=job.from) continue;
      }
      const owners=light ? { light } : undefined;
      if (!stageMotion(job,BODY,batch,prepared,population,field,dt,draws,tick,owners)) continue;
      if (!pool.stats.workers) continue;
      if (owners?.seeds) stats.ownerSeeds += owners.seeds.length;
      Atomics.add(remaining,0,1);
      try {
        const { generation, step } = job.mesh;
        let sweep;
        // The last lane to receive its commands usually finishes after
        // the others. No barrier is needed for outstanding bodies.
        if (i === 0 && wave===waves-1 && mesh.own && mesh.settings.PARALLEL_COLLISIONS !== false) {
          if (stats.sweepPairs === undefined) Object.assign(stats,{
            sweepReady:0, sweepLate:0, sweepOverflow:0, sweepPairs:0, sweepUsed:0, sweepHits:0,
          });
          sweep = sweeps.begin(mesh.settings,population,batch);
          batch.sweeps = sweeps;
        }
        const command = {cells:true, motion:true, lane:i, generation, step, owners, sweep};
        if (waves>1) {
          command.from=job.from;
          command.to=job.to;
        }
        if (canSearch) {
          const {xy, n, remaining, size, foodSignals:signals, foodGrid:{heads,next,ranks}}=sight;
          const prev=mealBindings[i];
          const width=cfg.WORLD_WIDTH, height=cfg.WORLD_HEIGHT;
          if (!pool.retainBuffers || prev?.heads!==heads || prev.xy!==xy || prev.signals!==signals || prev.seeds!==seedBuffer ||
              prev.width!==width || prev.height!==height || prev.size!==size || prev.remaining!==remaining) {
            command.food=mealBindings[i]={xy,heads,next,ranks,width,height,size,remaining,signals,seeds:seedBuffer};
          }
          command.foodOffset=n;
          // The next sight pass cannot recycle this grid or opening xy
          // until every dispatched motion lane has finished its searches.
          Atomics.add(remaining,0,1);
        }
        if (dispatch) dispatch.motion(command,stats);
        workers[i].postMessage(command);
      } catch {
        pool.close();
      }
    }
    // Hold the rate and stock rows until this lane finishes. Bootstrap
    // turns, observer experiments and legacy worlds use the direct ledger.
    const exchange=grid?.nutrientExchange;
    if (market && batch.verifyOnce && exchange?.active && !exchange.observer && !exchange.watch &&
        !exchange.count && pool.stats.workers && cfg.PARALLEL_EXCHANGE !== false) {
      market.begin(batch.mesh.data,fields.nutrientField,batch.starts[population.length]/batch.stride,dt,exchange.perUnit);
      exchange.lane=market;
    }
    batch.courses = null;
    return prepared;
  };
  const stats = batch.stats = { batches: 0, missed: 0, predicted: 0 };
  if (dispatch) Object.assign(stats,{openingBindings:0,boundOpenings:0,skyBindings:0,boundSkies:0,reusedPoses:0,verifiedSolves:0});
  const market = dispatch && fields?.nutrientField && typeof DedicatedWorkerGlobalScope !== 'undefined'
    ? new ExchangeLane(workers[workers.length-1],remaining,stats) : null;
  const courses = new CourseBatch(pool, workers, stats);
  let launched = 0;
  function compatible() {
    return pool.stats.workers && field.solver && field.periodic && field.land === land &&
      field.size === size && field.scaleX === scaleX && field.scaleY === scaleY && field.IX === IX;
  }

  function launch(population, dt, config, stage = false) {
    launched = 0;
    courses.active = false;
    mesh.owners.length = 0;
    if (batch.prepared) batch.prepared.length = 0;
    if (!compatible() || Atomics.load(remaining, 0)) return;
    const settings = dt > 0 && config?.EVOLUTION_RULES >= PARALLEL_WATER_RULES &&
      field.solver.worker && field.Vx.buffer instanceof SharedArrayBuffer &&
      field.Vy.buffer instanceof SharedArrayBuffer && config.MAX_SWIMMER_OUTPUT_MAGNITUDE > 0 &&
      config.MAX_JET_OUTPUT_MAGNITUDE > 0 && !(Number(config.SWIMMER_TO_FLUID_FEEDBACK) < 0)
      ? waterSettings(config, field, dt) : null;
    batch.settings = settings;
    const stride = batch.stride = settings ? WATER : TERRAIN;
    const starts = batch.starts;
    let length = 0;
    for (let i = 0; i < population.length; i++) {
      starts[i] = length;
      length += population[i].massPoints.length * stride;
    }
    starts[population.length] = length;
    const n = length / stride;
    if (n < minimum) return;
    if (!batch.values || batch.values.length < length) {
      const capacity = Math.ceil(n / 2048) * 2048;
      batch.values = new Float64Array(new SharedArrayBuffer(8 * stride * capacity));
    }
    const values = batch.values;
    let j = 0, meta;
    batch.mesh = null;
    if (settings) {
      stats.coupled ??= 0;
      const predict = config.PARALLEL_MESH !== false && config.IS_WORLD_WRAPPING &&
        !config.FORCE_ALL_SPRINGS_RIGID && !config.PHOTOSYNTH_FORCE_RIGID_CONNECTED_SPRINGS;
      const own = stage && config.PARALLEL_OWNERS !== false && supportsOwnerRules(config.EVOLUTION_RULES) &&
        fields?.nutrientField && fields.depthField === field.depthField &&
        field.lightField?.buffer instanceof SharedArrayBuffer;
      if (predict) mesh.begin(population, config, stage, !!own);
      meta = packWater(batch, population, predict && mesh, fields?.depthField === field.depthField && fields);
      if (predict) batch.mesh = mesh.job(stats);
      batch.Vx = field.Vx;
      batch.Vy = field.Vy;
    } else for (const body of population) for (const point of body.massPoints) {
      values[j] = point.pos.x;
      values[j + 1] = point.pos.y;
      j += TERRAIN;
    }
    const rows = settings ? population.length : n;
    const unit = settings ? BODY : TERRAIN;
    const count = Math.min(workers.length, rows);
    const order = batch.mesh && mesh.own ? lanes.partition(population,count) : null;
    jobs.length = count;
    if (dispatch && batch.mesh) dispatch.begin(settings,field.solver.front);
    Atomics.store(remaining, 0, count);
    try {
      for (let i = 0; i < count; i++) {
        const from = (order ? lanes.start[i] : Math.floor(rows * i / count)) * unit;
        const to = (order ? lanes.start[i+1] : Math.floor(rows * (i+1) / count)) * unit;
        const job = { cells: true, lane:i, values, from, to, remaining, order };
        if (settings) Object.assign(job, { meta, settings, Vx: field.Vx, Vy: field.Vy });
        if (batch.mesh) job.mesh = batch.mesh;
        jobs[i] = job;
        workers[i].postMessage(dispatch && batch.mesh ? dispatch.opening(job,stats) : job);
      }
    } catch {
      pool.close();
      return;
    }
    launched = n;
    stats.batches++;
  }

  function collect(allowRetry = false) {
    const count = launched;
    if (allowRetry && count && Atomics.load(remaining, 0)) return;
    launched = 0;
    if (!count || !compatible()) return;
    if (Atomics.load(remaining, 0) ||
        (batch.settings && (field.Vx !== batch.Vx || field.Vy !== batch.Vy))) {
      stats.missed++;
      return;
    }
    stats.predicted += count;
    return batch;
  }
  // A terrain-only batch, failed opening or ineligible mesh never issues
  // commands against the shared grid. Leave both spare lanes available.
  return { launch, collect, stats, get courses() {
    return launched && batch.mesh && mesh.own && mesh.pending ? courses : undefined;
  } };
}

// Numeric slots compact whenever a body dies. Preserve the identity of
// each surviving worker assignment. New bodies go to the lightest lane,
// measured in points, with no change to world or interaction order.
class BodyLanes {
  home = new WeakMap();
  constructor(count) {
    this.load = new Uint32Array(count);
    this.start = new Uint32Array(count+1);
    this.cursor = new Uint32Array(count);
  }
  partition(population,count) {
    const { home, load, start, cursor } = this;
    if (!(this.order?.length >= population.length)) {
      const n=population.length+256;
      this.order = new Int32Array(new SharedArrayBuffer(4*n));
      this.assigned = new Int32Array(n);
    }
    const {order, assigned}=this;
    load.fill(0);
    start.fill(0);
    for (let i=0; i<population.length; i++) {
      const lane = home.get(population[i]);
      if (lane < count) {
        assigned[i] = lane;
        load[lane] += population[i].massPoints.length;
        start[lane+1]++;
      } else assigned[i] = -1;
    }
    // Commands go to the highest lane first, while lane zero also
    // prepares collisions. Give the earliest lane a modestly larger
    // share. Use normalized cell counts and never migrate a survivor.
    for (let i=population.length-1; i>=0; i--) if (assigned[i] < 0) {
      let lane=count-1;
      for (let k=lane-1;k>=0;k--)
        if (load[k]*(count+1+lane) < load[lane]*(count+1+k)) lane=k;
      home.set(population[i],lane);
      assigned[i]=lane;
      load[lane] += population[i].massPoints.length;
      start[lane+1]++;
    }
    for (let k=0; k<count; k++) {
      cursor[k]=start[k];
      start[k+1]+=start[k];
    }
    for (let i=0; i<population.length; i++) order[cursor[assigned[i]]++]=i;
    return order;
  }
}
