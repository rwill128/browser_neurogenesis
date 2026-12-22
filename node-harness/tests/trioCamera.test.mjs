import assert from 'node:assert/strict';
import test from 'node:test';
import { createCamera } from '../../sim-server/public/observatory/camera.mjs';
import { RecordedBody } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { wrap, wrapDelta } from '../../sim-server/public/full-sim/js/engine/topology.mjs';

const basin = { width: 14400, height: 10560, rules: 168 };

function setup(t, width = 1200, height = 800) {
  const buttons = {}, canvas = { clientWidth: width, clientHeight: height, addEventListener() {} };
  let resize, stops = 0;
  globalThis.document = { querySelector: key => buttons[key] ??= {} };
  globalThis.devicePixelRatio = 2;
  globalThis.ResizeObserver = class { constructor(cb) { resize = cb; } observe() {} };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.devicePixelRatio;
    delete globalThis.ResizeObserver;
  });
  const camera = createCamera(canvas, { unfollow() { stops++; } }, basin);
  return { camera, buttons, canvas, resize, stops: () => stops };
}

function body(id,x,y,rx,ry) {
  const b = new RecordedBody(id, {}, 0, 0);
  b.bounds = Object.freeze({
    minX: x-rx, maxX: x+rx, minY: y-ry, maxY: y+ry, width: rx*2, height: ry*2,
  });
  return b;
}

function checkCorners(camera, bodies) {
  const { w, h } = camera.view;
  for (const b of bodies) {
    const {minX,maxX,minY,maxY} = b.bounds;
    for (const x of [minX,maxX]) for (const y of [minY,maxY]) {
      const p = camera.screenPos({ x, y });
      assert.ok(Math.abs(p.x-w/2) <= .29*w+1e-8 && Math.abs(p.y-h/2) <= .29*h+1e-8);
    }
    assert.equal(b.shape, null);
  }
}

test('a two-edge chain crosses both seams in any tracking order without decoding meshes', t => {
  const {camera,stops} = setup(t);
  const {width:w, height:h} = basin;
  const a = body(0,w-24,h-7.5,12,11.5);
  const b = body(1,0,5,15,12);
  const c = body(2,25,11,15,9);
  for (const bodies of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,b,a],[c,a,b]]) {
    camera.frameTrio(...bodies,true);
    assert.equal(camera.view.x,2);
    assert.equal(camera.view.y,.5);
    assert.equal(camera.view.z,.58*(1200/76));
    checkCorners(camera,bodies);
  }
  assert.equal(stops(),0);
});

test('new samples moving through the corner keep the same local view and manual zoom', t => {
  const { camera, buttons, canvas, resize } = setup(t,330,740);
  let previous, manual;
  for (let step=-20;step<=20;step++) {
    const trio=[-1,0,1].map(i => body(i+1,wrap(step+24*i,basin.width),wrap(-step+16*i,basin.height),14,10));
    camera.frameTrio(...trio,step===-20);
    if (previous) {
      assert.equal(wrapDelta(camera.view.x-previous.x,basin.width),1);
      assert.equal(wrapDelta(camera.view.y-previous.y,basin.height),-1);
      assert.equal(camera.view.z,manual);
    } else {
      buttons['#minus'].onclick();
      manual = camera.view.z;
    }
    checkCorners(camera,trio);
    previous = {...camera.view};
  }
  canvas.clientWidth=740;
  canvas.clientHeight=330;
  resize();
  const stretched = [body(0,400,200,20,110),body(1,400,300,12,20),body(2,400,337,13,13)];
  camera.frameTrio(...stretched,false);
  assert.ok(camera.view.z<manual);
  checkCorners(camera,stretched);
});

test('a long limb crossing the middle of the chart stays intact as the world size changes', t => {
  const { camera } = setup(t,620,170);
  // The largest gap between corners lies inside the second body. A cut
  // there would put the third body on the wrong side of the first.
  camera.setWorld({width:600,height:440,rules:168});
  const trio=[body(0,593,210,17,10),body(1,205,210,200,10),body(2,407.5,210,7.5,10)];
  camera.frameTrio(...trio,true);
  assert.equal(camera.view.x,195.5);
  checkCorners(camera,trio);
});

test('pair framing agrees when the third box is contained, including before world wrapping', t => {
  const { camera } = setup(t);
  const a=body(0,12,1250,10,14), b=body(1,14382,1250,12,14), c=body(2,10,1250,5,6);
  for (const rules of [168,85]) {
    camera.setWorld({...basin,rules});
    camera.framePair(a,b,true);
    const original = {...camera.view};
    // At Fit, legacy worlds center their whole letterboxed extent.
    assert.equal(original.x,rules===168?14396:basin.width/2);
    camera.frameTrio(a,b,c,true);
    assert.deepEqual(camera.view,original);
  }
});
