# How far can feet move an animal?

[Watch seven paired replays](feet.html). Start with #161. Its seven arms each end in a foot. It crosses the shoreline in a few seconds, while a second run with the force from those feet removed leaves it on the bank. Try #183 for a very different strategy. A single pad at one end of a four-cell body moves it across dry ground.

## Where to look

Start a fresh Tidelands world and choose **Ecosystem → Watch feet push**. The first click favors strong pushes in similar directions on firm ground. Further clicks cycle through the animals applying force. The finder can also locate an idle foot. Select an amber split pad in **Organism → Land motion** to see the command, push and direction. A short arrow means little traction even when effort is high. The three ivory dots belong to a separate gripper.

For the opening scene, start 4× Tidelands, adaptive rhythms, seed 1321. Step once from pause and watch #161. The arrow at each pad disappears as its ground contact runs out. Rules 198 introduce this tissue. Earlier saves keep their own rules, grippers and muscles. Water-only worlds keep their previous tissue pool.

## What changed

Previously a gripper could hold the ground and a bending limb could crawl with well-timed releases. The grip itself could only resist motion. Now a foot can exert a directed force on its own mass point. The existing springs carry that load. Placement can turn the body, stretch it, drag another cell along or work against a neighboring foot.

- At a founder motor site, a foot has the same combined sampling weight as a jet and a swimmer. Other sites can draw feet too. There is no required foot or birthplace. Repeated arms and segmented rows can repeat the role. Individual exceptions, functional mutation, postnatal growth, pollen inheritance, damage and regrowth all apply.
- Genetic and adaptive controllers use inherited bearing, rhythm, site timing, steering, touch and sensory signals. A full neural controller has separate effort and direction outputs for each foot. No controller is given a route or a walking sequence.
- Terrain contact varies continuously across the shore. A submerged pad and a closed gripper on the same pad both prevent a stroke. Projected motion along the stroke reduces purchase, reaching zero at 60 world units per second. A fully engaged pad can supply 1,320 units per second squared before drag. These are initial tuning choices.
- Effort uses local reserves. The work rate at full purchase starts at four energy units per second, scaled by squared effective effort and the local maintenance price. Limited reserves reduce the force. Violet exposure, depletion, fouling and aging can weaken a pad. A submerged command adds no stroke cost. Ordinary tissue upkeep continues.
- Workers receive the same paid strokes as the serial solver. Water motors retain their separate wake and recoil handling. Recorded geometry uses the existing space for two motor values. The inspector and resumable saves retain the full values.

## Paired trials

Each animal appeared in a normal 4× WebGPU world with three workers. I chose visible trips after examining the runs. For each pair I restored the same checkpoint twice. Both branches run the normal controller and bill attempted strokes. In one, after billing and before integration, I set only the selected animal’s foot force to zero each tick. The next contact, speed, effort and bill can then differ. Other animals, currents and damage remain active.

| Animal | Seed | Start tick | Ticks | Feet | Net travel | Force removed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| #161 | 1321 | 1 | 180 | 7 | 70.66 | 0.80 |
| #150 | 1322 | 759 | 360 | 2 | 44.64 | 1.11 |
| #54 | 1323 | 163 | 240 | 4 | 32.46 | 3.31 |
| #183 | 1323 | 7,780 | 240 | 1 | 35.97 | 2.51 |
| #260 | 1322 | 3,578 | 240 | 1 | 44.45 | 1.66 |
| #184 | 1322 | 3,924 | 480 | 1 | 15.96 | 28.29 |
| #369 | 1322 | 6,867 | 240 | 1 | 35.45 | 5.85 |

Distances are straight-line changes in body center in world units, with periodic boundaries unwrapped. #150 and #183 kept the same cells entirely on dry land in both branches. In contrast, #161 reached water and continued moving. #184 turned back and lost a cell in the original branch. #369 lost a cell in the branch without traction. A loss can itself shift the center. The replay plots recorded positions every two ticks and includes the frame of #184’s loss.

## How often did descendants travel?

I sampled all live bodies every tick through tick 9,000. Each column counts unique animals born after tick zero. A firm-ground window requires at least two cells, a foot, no cell replacement, and at least 90% ground beneath every cell for 240 consecutive tick intervals. The strict travel column requires a push during the window and net displacement at least as large as the starting span across the outermost cell rims. External forces can also contribute to this measure.

| Seed | Born | Ever had feet | Ever pushed | Firm window | Pushed in window | Traveled one span |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 303 | 78 | 43 | 9 | 9 | 0 |
| 1322 | 346 | 279 | 54 | 22 | 18 | 1 |
| 1323 | 131 | 111 | 58 | 51 | 38 | 1 |
| Total | 780 | 468 | 155 | 82 | 65 | 2 |

Among 528 founders, 280 already had feet at the start. These runs demonstrate use and inheritance. They leave open whether a lineage evolves better gaits or benefits reproductively from carrying feet. Shore excursions, slower travel, growth and small bodies fall outside the strict screen. A useful follow-up is to compare parents and offspring at matched ground contact, separating displacement, energy spent, food acquired and eventual offspring.

## Reproducing the checks

Use a WebGPU-capable Chrome with the repository’s Playwright setup. Use a fresh path for each save.

```sh
for seed in 1321 1322 1323
do
  node scripts/survey-feet.mjs "$seed" 9000 > "feet-$seed.jsonl"
done
node scripts/replay-feet.mjs --seed 1323 --id 183 --from 7780 --ticks 240 --save feet-183.gz > feet-183.json
node scripts/replay-feet.mjs --seed 1323 --id 183 --from 7780 --ticks 240 --resume feet-183.gz > repeat-183.json
node --test node-harness/tests/foot*.test.mjs node-harness/tests/{landFootView,meshSampling,tractBirth}.test.mjs
```

The survey reports cumulative counts and the five largest displacements in each cohort every thousand ticks. Independent runs can diverge. Use the same save for both branches. The late save at tick 6,867 caught a reader that rejected two pollen crosses where one parent supplied a foot at a contested site. That save now resumes, records and restores inspector details.
