import test from 'node:test';
import assert from 'node:assert/strict';
import { NutrientExchange } from '../../sim-server/public/observatory/exchange.mjs';
import { ExchangeLane, runExchange } from '../../sim-server/public/observatory/parallelExchange.mjs';
import { budgetSize, commitBudget, initBudget, packBudget, runBudget }
  from '../../sim-server/public/observatory/ownerBudget.mjs';
import { NEXT_STOCK, RATE_STRIDE, REUSED } from '../../sim-server/public/full-sim/js/engine/metabolicRates.mjs';
import { validExchange } from '../../sim-server/public/full-sim/js/classes/recycling.mjs';

const dt = 1 / 60;
const ledger = size => new NutrientExchange(size, { offsets:[{weight:1}] });
const shared = (Type,n) => new Type(new SharedArrayBuffer(Type.BYTES_PER_ELEMENT*n));

function worker() {
  const remaining = shared(Int32Array,1), stats = {};
  const channel = {
    postMessage(message) {
      if (this.fail) throw Error('Worker closed');
      const job = structuredClone(message);
      assert.ok(job.exchange);
      if (this.defer) this.pending = job;
      else runExchange(job);
    },
  };
  return Object.assign(channel, { lane:new ExchangeLane(channel,remaining,stats), remaining, stats });
}

// Exercise the production budget encoder and commit path. Supply fixed
// quotes so we can distinguish a cached balance from a second computation.
function submitOwner(body, data, start, field, claims) {
  const points = body.massPoints, n = points.length;
  const stock = start + budgetSize(body), rateStart = stock + n;
  Object.assign(body, {currentMaxEnergy:100, creatureEnergy:70, tunedDepth:.3, energyGainedFromPhotosynthesis:0});
  for (const key of ['BaseNodes','PredatorNodes','EmitterNodes','EaterNodes','NeuronNodes','SwimmerNodes',
    'PhotosyntheticNodes','GrabbingNodes','EyeNodes','JetNodes','AttractorNodes','RepulsorNodes',
    'ActuationUpkeep','ActuationEvents']) body['energyCostFrom'+key] = 0;
  assert.ok(packBudget(body,data,start));
  const draft = { massPoints:points, _updateEnergyBudget() {
    const pool = this.spatialGrid.nutrientExchange;
    for (let i=0, row=rateStart; i<n; ++i, row+=RATE_STRIDE) {
      const [tile,fraction,opening,quote] = claims[i];
      data[row+2] = opening;
      data[row+REUSED] = quote === undefined ? NaN : fraction;
      data[row+NEXT_STOCK] = quote ?? NaN;
      data[stock+i] = points[i].reclaim ?? NaN;
      pool.request(this,pool,points[i],tile,dt,fraction,body.surfaceGenes.recycling,1,0,0,opening,0,quote);
    }
  }};
  initBudget(draft,{});
  assert.ok(runBudget(draft,data,start,{ nutrientField:field, lightField:[], depthField:[] },{rateStart},dt));
  commitBudget(body,data,start,dt,{stock,sites:points.slice()});
  return rateStart + n*RATE_STRIDE;
}

function mixed(pool, lane, reverse) {
  const field = shared(Float32Array,16).fill(.5);
  const data = shared(Float64Array,256).fill(NaN);
  pool.begin({});
  if (lane) {
    lane.begin(data,field,9,dt,pool.perUnit);
    pool.lane = lane;
  }
  const local = {id:0}, receipt = pool.startBody(local);
  const left = {reclaim:.07}, right = {};
  const a = {id:7, surfaceGenes:{recycling:.5}, spatialGrid:{nutrientExchange:pool}};
  const b = {id:5, surfaceGenes:{recycling:.8}, spatialGrid:a.spatialGrid};
  // Tile 0 was repriced. Tile 3 is contested, 4 is shared within a
  // single body, 5 is exhausted, and 6 is entirely supplied by reuse.
  const requests = [
    [a, [[0,.32,.1], [3,.25,.1,.13], [4,.1,.1,.13], [4,.3,.1,.13]]],
    [b, [[5,.22,.1,.14], [3,.1,.1,.14], [6,1,.1,.14]]],
  ];
  if (reverse) requests.reverse();
  const cells = [];
  let start = 3;
  for (const [body,claims] of requests) {
    if (body === a) pool.request(local,receipt,left,3,dt,.17,.4);
    body.massPoints = claims.map(([,,opening]) => ({reclaim:opening}));
    if (body === a) body.massPoints[2].reclaim = .02; // Renewal after pricing.
    cells.push(...body.massPoints);
    if (lane) start = submitOwner(body,data,start,field,claims);
    else {
      // Independent control. The direct ledger knows nothing about
      // encoded tile signs, tissue columns or batch boundaries.
      const bill = pool.startBody(body);
      claims.forEach(([tile,fraction,opening,quote],i) =>
        pool.request(body,bill,body.massPoints[i],tile,dt,fraction,body.surfaceGenes.recycling,1,0,0,opening,0,quote));
    }
  }
  pool.request(local,receipt,right,5,dt,0,.4);
  const [shed] = a.massPoints.splice(3,1,{reclaim:0});
  field[3] = dt*pool.perUnit/4; // A birth took most of the remaining supply.
  field[5] = field[6] = 0;
  const opening = field.slice(), draft = data.slice();
  lane?.launch();
  assert.deepEqual(field,opening);
  assert.equal(receipt.cells,0);
  assert.equal(shed.reclaim,.1);
  pool.finish(field,dt);
  assert.deepEqual(data,draft);
  assert.equal(pool.active,false);
  assert.equal(pool.lane,undefined);
  assert.equal(shed.reclaim,.13);
  assert.equal(a.massPoints[3].reclaim,0);
  assert.ok(a.massPoints[2].reclaim < .1);
  assert.equal(field[3],0);
  assert.equal(right.reclaim,0);
  assert.equal(b.massPoints[2].reclaim,.14);
  const receipts = [a.lastExchange, b.lastExchange, receipt];
  assert.deepEqual(receipts.map(r => r.shared),[1,2,2]);
  assert.ok(receipts.every(r => validExchange(r) && r.unmet > 0));
  return {field,receipts,cells,left,right};
}

test('ordered local and resident bills match the serial ledger exactly after renewal, shedding and births', () => {
  const {lane,stats,remaining} = worker(), pool = ledger(4), serial = ledger(4);
  for (const reverse of [false,true]) {
    assert.deepEqual(mixed(pool,lane,reverse),mixed(serial,null,reverse));
    assert.equal(Atomics.load(remaining,0),0);
    assert.ok(lane.sites.every(p => p === null) && lane.receipts.every(r => r === null));
    assert.equal(lane.field,null);
    assert.equal(lane.data,null);
  }
  assert.deepEqual(stats,{exchangeJobs:2,exchangeLate:0,exchangeBodies:4,exchangePoints:18});
});

test('a missed deadline or failed post settles exactly once and preserves other mesh leases', () => {
  const channel = worker(), {lane,remaining,stats} = channel;
  const pool = ledger(4), expected = mixed(ledger(4),null,false);
  Atomics.store(remaining,0,2);
  channel.defer = true;
  const settled = mixed(pool,lane,false);
  assert.deepEqual(settled,expected);
  assert.equal(Atomics.load(remaining,0),3);
  runExchange(channel.pending);
  assert.deepEqual(settled,expected);
  assert.equal(Atomics.load(remaining,0),2);
  channel.fail = true;
  assert.deepEqual(mixed(pool,lane,false),expected);
  assert.equal(Atomics.load(remaining,0),2);
  channel.defer = channel.fail = false;
  assert.deepEqual(mixed(pool,lane,false),expected);
  assert.deepEqual(stats,{exchangeJobs:2,exchangeLate:2,exchangeBodies:6,exchangePoints:27});
});

test('growing and reusing lane storage never replays stale sites, claims or receipts', () => {
  const channel = worker();
  function draw(size,count,lane) {
    const field = shared(Float32Array,size*size).fill(.5), pool = ledger(size);
    pool.begin({});
    if (lane) {
      lane.begin(shared(Float64Array,0),field,count,dt,pool.perUnit);
      pool.lane = lane;
    }
    const cells = [], receipts = [];
    for (let i=0; i<count; i++) {
      const body = {id:i}, point = {reclaim:i%7/100};
      const receipt = pool.startBody(body);
      pool.request(body,receipt,point,i%field.length,dt,i%7/10,.5);
      cells.push(point);
      receipts.push(receipt);
    }
    lane?.launch();
    pool.finish(field,dt);
    return {field,cells,receipts};
  }
  for (const fail of [false,true]) {
    channel.fail = fail;
    for (const [size,count] of [[2,2],[20,400],[20,1],[20,0],[2,19],[2,1]]) {
      assert.deepEqual(draw(size,count,channel.lane),draw(size,count));
    }
  }
  assert.equal(channel.stats.exchangePoints,846);
  assert.equal(Atomics.load(channel.remaining,0),0);
});
