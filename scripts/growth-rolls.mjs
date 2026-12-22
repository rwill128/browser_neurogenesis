// What would the same draw have done under the supplier's multiplier?
// Unmodified R163 only. Match the complete final archive before reporting.
import { startChrome } from './webgpu-world.mjs';
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createGunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

async function inBrowser(w, options) {
  const {observeRolls} = await import('./observatory/growthRolls.mjs');
  return observeRolls(w,options);
}

async function digest(stream){
  const h=createHash('sha256');
  for await(const chunk of stream)h.update(chunk);
  return h.digest('hex');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [resume,to,expected,out]=process.argv.slice(2);
  if(!out)throw Error('Expected START.ngz END_TICK END.ngz OUT.json');
  const host=await startChrome({resume},{intervene:inBrowser});
  try {
    const r=await host.intervene({until:Number(to)});
    r.digest=await digest(host.stream(false));
    assert.equal(r.digest,await digest(createReadStream(expected).pipe(createGunzip())));
    await writeFile(out,JSON.stringify(r),{flag:'wx'});
    console.log(r.seed,r.births,r.matched,r.rows.length,r.rows.filter(x=>x.draws).length,
      r.rows.filter(x=>x.flips).length,r.digest);
  } finally {await host.dispose()}
}
