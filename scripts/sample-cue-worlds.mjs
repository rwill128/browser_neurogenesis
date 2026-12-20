// A second set of seeds for the same enrollment and outcome rules.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { survey } from './sensory-families.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const directory=process.argv[2];
assert.ok(directory,'Usage: node scripts/sample-cue-worlds.mjs EMPTY_DIRECTORY');
await mkdir(directory,{recursive:true});
const gpu=await nativeFlowProvider();
for (const seed of [38173,60499,97213])
  await survey(directory,seed,139,gpu,row=>console.log(JSON.stringify(row)),4200);
