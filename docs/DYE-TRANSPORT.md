# Cells that move dye

Checkpoint 465 introduces rules 184 in new worlds. Old worlds keep their existing rules. In **Find an organism → Dye movement**, choose **Drew dye in** or **Pushed dye away** for a recent event. Choose **Attracts blue**, for example, to find the inherited ability even in clear water. Zoom in on **Natural** or **Dye**. Inward and outward arrows show which colors the cell moved in the past 24 ticks. A short bar on a selected animal shows an idle trait. **Organism → Dye movement** lists strength, last movement and upkeep. Recordings preserve those events. A saved simulation resumes with its genes and fluid intact and an empty visual history.

## The same eight tips in three worlds

![Three simulations of organism 108 with blue attraction, no response and repulsion. White circles locate the tips over the measured blue field.](images/blue-tips.png)

In 4× Tidelands seed 1321, all eight outer cells of #108 were born with 57% blue attraction. The left panel shows the ordinary run. In the other runs only the eight live responses to blue changed. The center sets them to zero and the right reverses their sign. The top row uses the enhanced Dye view. The lower row shows each underlying water sample on a fixed scale. The number is mean blue at the eight white circles, measured as the excess of blue over the stronger of red and green.

At tick 150 the means were 50.6, 41.9 and 31.4. By tick 238 they were 29.9, 29.5 and 28.7. Over all 120 frames they averaged 36.6, 30.4 and 23.0. The response changes what collects near these surfaces. Movement, currents, fresh emissions and the energy available to the cells still matter. The two signed treatments have identical upkeep. The neutral one pays none.

## What moves

Each living cell has independent signed strengths for red, amber, green, cyan, blue and violet. Most initial sites are neutral. A repeated row shares its initial draw, with a 15% chance of one nonzero response. A mutation can tune, lose or add a band across matching copies, or change just one. Pollen can transfer an organ's responses. Growth copies the anchor's traits. Regrowth restores the lost site's recipe. Dormant embryos carry their own plan.

A fully tuned band costs 0.12 energy per simulated second, charged through the local reserve and the animal's existing maintenance budget. Cost scales with squared strength, even in clear water. This is a tuning choice. Low energy, venom and temporary hardening reduce transport. No command, brain or gland is required. It moves pigment without directly accelerating the animal or the water.

The fluid stores RGB. A sample with 10 red, 110 green and 60 blue contains 10 gray, 50 cyan and 50 excess green. A cyan pull moves equal amounts of green and blue from that sample. It leaves gray and excess green behind. Colors already mixed into gray cannot be separated. The existing chemistry, eyes and visibility all read the resulting water. A nearby animal can encounter dye another animal pushed away.

A cell distributes its signed influence over four water samples by position. The difference across an adjacent pair drives transport. Pressures on the same face sum before any withdrawal. Each donor shares a finite supply. Each receiver shares its remaining capacity across bands, keeping both components of a secondary color together. A transfer cannot spend dye that arrived in the same pass. The pass conserves each RGB channel to floating point precision. Existing emission, mixing and fading still operate.

The CPU evaluates local transfers over occupied neighborhoods before the water step. In WebGPU worlds it includes pending deposits and writes back through the existing GPU queue, preserving velocity inputs. No extra GPU readback is required. The arrows credit cells that contributed to the winning direction after cancellation and capacity limits. Gross transfers can count the same dye repeatedly. They do not identify who emitted it.

## Cyan exposure

Three fresh copies of the same 4× world received one cyan pulse at the starting location of every feeding fang. All 142 fangs survived the 60 ticks in each run. Thorns were excluded. The only intervention besides the pulse was setting each fang's live cyan response. Values are means across those fangs.

| Cyan response | Cyan in the water at tick 60 | Bound dose | Function retained against dye |
| --- | ---: | ---: | ---: |
| Full repulsion | 0.252 | 0.036 | 95.5% |
| Neutral | 0.568 | 0.087 | 89.1% |
| Full attraction | 1.115 | 0.128 | 83.9% |

Function here is the multiplier from bound dye alone. This trial measured neither bites won nor lifetime offspring. Altering every fang also changes what its neighbors encounter. A separate controlled two-fang test showed that repelling cyan reduced impairment at one fang while increasing it at the neighbor.

## Unmodified Tidelands

Seed 1321 started with 327 of 2,124 cells expressing a response. By tick 1,200 all six colors had moved in both directions somewhere in the world. At tick 12,000 there were 196 animals with 2,405 living cells. Of those cells, 815 had some affinity and ten had more than one. The starting population had no multi-color cells. The shift could reflect expansion of a successful lineage carrying the trait. More seeds and matched descendants with the response suppressed would help separate incidental inheritance from an advantage.

One example appears at tick 3,600. The second cell of #244, a swimmer, retained the 54% amber repulsion of the corresponding site in parent #64 and acquired 69% violet attraction. Violet impairs swimmers. No rule guarantees an advantageous response. In the same animal, a fang repelled red and a jet attracted red. The plan shows the capacity to move those colors. Actual transport requires pigment within reach.

## Performance and replication

On this Mac in headless Chrome, the 8× Tidelands comparison used WebGPU and three workers, seed 1321, 100 warmup ticks and 320 timed ticks in alternating blocks of 20. Rules 183 averaged 49.0 ticks/s and rules 184 averaged 44.8 ticks/s, an 8.5% reduction. The runs averaged about 7,621 and 7,618 cells, respectively. Both ended with 517 animals and no removals for unstable physics. This short comparison does not measure the cost in mature populations or the viewer. Profile the sparse face pass under dense plumes before expanding its range.

The studies below use private Chrome processes with hardware WebGPU. The comparison produces three synchronized frame sequences. In the benchmark, BASE is a checkout of d3155ce4. Load the tick 110 world to see #108 and the tick 3,600 world to see #244.

```sh
node scripts/study-dye-transport.mjs --out artifacts/dye --ticks 0,120,600,1200,3600,6000,12000
node scripts/study-dye-transport.mjs --out artifacts/dye --challenge
node scripts/study-dye-transport.mjs --out artifacts/dye/worlds --ticks 110,3600 --save
node scripts/compare-dye-tips.mjs artifacts/dye/frames
ffmpeg -framerate 15 -i artifacts/dye/frames/0-%03d.png -framerate 15 -i artifacts/dye/frames/1-%03d.png -framerate 15 -i artifacts/dye/frames/2-%03d.png -filter_complex 'hstack=inputs=3' -frames:v 120 -crf 17 -pix_fmt yuv420p -movflags +faststart artifacts/dye/blue-tips.mp4
node scripts/bench-creature-workers.mjs BASE . --base-rules 183 --rules 184 --scale 8 --warmup 100 --ticks 320 --block 20
node --test node-harness/tests/{dyeTransport,dyeAffinityGenes,affinityView}.test.mjs
```
