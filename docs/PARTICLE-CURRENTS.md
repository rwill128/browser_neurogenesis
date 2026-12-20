# Did the animal find the food?

In the 8× Archipelago at seed 7319, #890 saw three plankton particles and caught them 15, 15 and 29 ticks later. **All three meals happened on exactly the same ticks when we hid each particle from its controller.** We also reversed the bearing, rotated it a quarter turn each way and separately disabled the animal’s direct thrust. Every branch still captured its target at tick 4,951, 4,954 or 4,995 respectively.

![Gold particles approaching animal 890 under Light and food](images/particle-drift.jpg)

Each test restored the whole world just before the first sighting of that particular particle. The other animals, water, muscles, physical contact and feeding kept running. The tests leave earlier behavior intact. They show that the animal did not need the last visual cue or direct thrust during those particular encounters. The 14.38 energy from the three meals was all it took in during its 110 ticks of life.

## One water velocity

In rules 107, loose food sampled the nearest grid cell and treated one unit of water velocity as 100 world units per second in either direction. Floating seeds sampled four cell centers and converted the water’s velocity to 600 horizontal or 440 vertical units per second on this grid. In rules 108 both use the [same interpolation and conversion](../sim-server/public/full-sim/js/engine/currentAt.mjs). [Food](../sim-server/public/full-sim/js/classes/Particle.js) keeps its own drag, launch impulse, random motion and decay. Old worlds keep their rules. No new food source was added at depth.

Zoom in under **Light & food**. Gold heads mark plankton and coral heads mark remains. The stroke behind each shows the distance it would cover in eight ticks at its present velocity, up to 18 world units or 54 pixels. The direction comes from a single sample. The viewer never guesses which dot in an earlier frame was the same object. Live packets and recordings add [two bytes per particle](../sim-server/public/observatory/foodMotion.mjs), with 256 directions, 128 logarithmic speeds up to 800 units per second, and one bit for remains. The solver keeps its full precision. Older films without velocity show ordinary dots.

## What reached deep water?

Three matched 8× Archipelagos ran through tick 9,600 with native WebGPU water. Offshore means depth at least 0.82. The [audit](../scripts/audit-currents.mjs) starts following each object when it first becomes available for feeding. An entry counts once, including changes in the underlying relief. A partial bite leaves the object in the water. All six terminal state hashes matched an independent observer.

| Across seeds 1321, 2015 and 7319 | Rules 107 | Rules 108 |
| --- | ---: | ---: |
| Plankton first observed outside the offshore band | 117,944 | 117,943 |
| Later observed offshore | 27,749 (23.5%) | 84,806 (71.9%) |
| Plankton supplying energy to an offshore mouth | 76 | 539 |
| Gross plankton energy at offshore mouths | 864.8 | 7,589.5 |
| Gross plankton energy everywhere | 207,115 | 459,208 |
| Direct children born offshore | 20 | 20 |
| Those children eating loose food anywhere | 1 | 7 |
| Those eating with body center still offshore | 1 | 5 |
| Those eating anywhere in their first 100 ticks | 1 | 3 |
| Direct births to a parent born and continuously resident offshore | 0 | 0 |

The mouth and body-center measurements answer different questions. #904 was born offshore but gained 811.46 of its 875.04 loose-food energy on the shelf. Body shapes, exposure times and populations diverged. Rules 108 ended with 332, 231 and 179 animals respectively, compared with 244, 145 and 85. These are small birth cohorts in changing populations. Extending seed 7319 from tick 4,894 through 19,200 yielded 53 direct offshore births during that interval. None had a parent born offshore during observation that had remained there continuously.

For remains, the audit also balances the finite stock. Of 111,777.2 units observed in rules 108, mouths gained 7,580.1, conversion at contact lost 6,528.2, expiry lost 75,329.9 and 22,339.0 remained. Ordinary plankton yield depends on local conditions and the consumer, so it has no equivalent fixed stock.

## A second animal ate in darkness

In seed 1321, #981 lived 826 ticks entirely offshore with four mouths, a particle eye and a controller. All 16 plankton meals and one scrap of tissue entered the eye’s range 23–62 ticks before contact. Across 699 in-range samples of those objects, the brightest raw signal reached 0.00861. Detection requires 0.03 even before shade and obstructions. Its eye had seen other particles earlier. For all 17 meals, movement of the food closed more of the gap than movement of the mouth.

The ordinary animal gained 355.74 from loose food. Blanking all loose-food sightings from birth yielded 280.84, reversing their bearings yielded 235.64, and suppressing direct thrust yielded 139.96. Early cues and movement affected this life even though the eye never detected any of the objects eventually eaten in the ordinary run.

Did its first 90 ticks of learning help? At age 90, before its first meal, we preserved the physical world and recurrent state and compared its acquired weights with its weights at birth. Both branches withheld further training. Over the next 300 ticks with accurate bearings, the acquired weights averaged **14.03** energy against **34.21** across six paired exploration keys. Acquired weights averaged 16.26 with scrambled bearings and 24.68 with blank input. The ordinary online replay matched the recorded final state at tick 6,801. These are repeated continuations of one animal. They do not establish learned pursuit or a general disadvantage of learning.

[The follow-up study](DIM-VISION.md) gives eyes heritable sensitivity and measures both gains in dim water and losses in bright water. It follows 15 meals through whole-world replays with individual sightings hidden or redirected.

## Timing and limits

In four alternating runs at 8× with seed 1321, the mean per step over ticks 61–240 was 13.19 and 13.66 ms under rules 107 and 13.12 and 13.16 ms under rules 108. Each measured window processed 1,174,137 cell updates. These timings cover the early headless world. More survivors can cost more later.

Mouth checks precede the particle movement step. A separate 4× CPU study at seed 1321 through tick 1,800 found two glancing passes with both endpoints outside a mouth among 4,872,501 live particle movements under rules 108. One was eaten next tick. Of 384 filtered entries ending inside an available mouth, 43 were outside that mouth at the next check. A second contact check would change feeding order. This study held mouths fixed during the particle step and did not test a moving mouth passing over a particle.

## Reproduction

Use the [native runner setup](HEADLESS.md) and fresh output paths. For each three-meal replay, the arguments after the particle key give the fork tick and duration.

```sh
for rule in 107 108
do
  for seed in 1321 2015 7319
  do
    node scripts/audit-currents.mjs --native-gpu --scale 8 --rules "$rule" --seed "$seed" --ticks 9600 > "$rule-$seed.json"
  done
done

node scripts/audit-surfaces.mjs --rules 108 --scale 8 --seed 7319 --native-gpu --ticks 4894 --save child.ngz
node scripts/audit-particle-encounters.mjs --resume child.ngz --id 890 --ticks 115 --native-gpu
while read -r key start ticks
do
  node scripts/replay-particle.mjs --resume child.ngz --id 890 --particle "$key" --start "$start" --ticks "$ticks" --native-gpu > "$key.json"
done <<'MEALS'
4936491095165132 4935 74
8371094238586748 4938 71
1401425549762472 4965 44
MEALS
node scripts/audit-depth.mjs --resume child.ngz --native-gpu --ticks 14306 --id 890

node scripts/audit-surfaces.mjs --rules 108 --scale 8 --seed 1321 --native-gpu --ticks 6411 --save newborn.ngz
node scripts/audit-particle-encounters.mjs --resume newborn.ngz --id 981 --ticks 840 --native-gpu
node scripts/replay-foraging.mjs --resume newborn.ngz --id 981 --ticks 900 --native-gpu
node scripts/audit-surfaces.mjs --resume newborn.ngz --ticks 90 --every 90 --save age90.ngz --native-gpu
node scripts/replay-foraging.mjs --resume age90.ngz --birth newborn.ngz --id 981 --native-gpu --ticks 300 --repeats 6
```
