import test from 'node:test';
import assert from 'node:assert/strict';
import { retainReading } from '../../sim-server/public/observatory/panels.mjs';

function inspector() {
  const rows = new Map();
  const parentElement = { scrollTop: 400, getBoundingClientRect:()=>({top:100,bottom:500}) };
  const pane = {parentElement,querySelector:selector=>rows.get(selector.split(' ')[0])};
  function place(section,field,key,y) {
    rows.set(section, {dataset:{[field]:key},getBoundingClientRect:()=>({top:y,bottom:y+24})});
  }
  return {pane,place,scroll:()=>parentElement.scrollTop};
}

test('the coating table stays in sight across growth and releases on scrolling or selecting another animal',()=>{
  const {pane,place,scroll}=inspector();
  place('#coatCells','owner','0',244);
  const restore=retainReading(pane,null,null,0);
  place('#coatCells','owner','0',966);
  restore();
  assert.equal(scroll(),1122);
  assert.equal(retainReading(pane,null,null,0),undefined);
  place('#coatCells','owner','0',244);
  const switchAnimal=retainReading(pane,'coat-0-0-3-1',null,0);
  place('#coatCells','owner','21',380);
  switchAnimal();
  assert.equal(scroll(),1122);
});

test('visible command keeps its height as earlier observations enter or leave', () => {
  const {pane,place,scroll}=inspector();
  place('#sensoryHistory','response','response-jet',235);
  let restore=retainReading(pane,'response-jet');
  place('#sensoryHistory','response','response-jet',581);
  restore();
  assert.equal(scroll(),746);
  place('#sensoryHistory','response','response-jet',235);
  restore=retainReading(pane,'response-jet');
  place('#sensoryHistory','response','response-jet',5);
  restore();
  assert.equal(scroll(),516);
});

test('anchor only the feeding button in view and release it on scrolling away, loss or replacement', () => {
  const {pane,place,scroll}=inspector();
  place('.feed-map','feed','feed-2',20);
  place('.feeding-watch','feed','feed-2',99);
  const restore=retainReading(pane,'feed-2');
  place('.feeding-watch','feed','feed-2',110);
  restore();
  assert.equal(scroll(),411);
  const lost=retainReading(pane,'feed-2');
  place('.feeding-watch','feed','feed-3',170);
  lost();
  assert.equal(scroll(),411);
  assert.equal(retainReading(pane,'feed-2'),undefined);
  place('.feeding-watch','feed','feed-2',502);
  assert.equal(retainReading(pane,'feed-2'),undefined);
  assert.equal(retainReading(pane,null),undefined);
});
