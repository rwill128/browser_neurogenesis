# What changes when an eye faces outward?

In Archipelago 6101, #784 has two food eyes on separate arms. At tick 2,515 they see two plankton 54.6 world units apart. Repeating the scan with equal sensitivity in every direction still yields two plankton. Eye 4 keeps the same one. Eye 13 switches to another one behind it.

![The measured light collection and two sight lines on #784 at tick 2515](images/eyes-784.jpg)

**Twenty ticks later the answer changes.** The two eyes see spots 61.7 units apart. At the same pose both all-around eyes select the same nearer plankton. In 41 consecutive samples from 2,495 through 2,535, the real eyes report separate particles 41 times. The all-around eyes report separate particles 22 times. These are repeated observations of one selected animal. It sampled no fresh jet or swimmer command in that interval.

In a new world under rules 115, open **Ecosystem → Find an organism → Eyes on different targets**. The finder looks for two food eyes or two body eyes reporting locations at least one world unit apart in the same scan. Body eyes can be looking at two cells on one animal. The inspector gives the separation for the first matching pair, accounting for the periodic seam. In Natural view, the blue rim is thickest in the most sensitive direction. The line ends at the spot detected when the eye last sampled. The animal and its target can have moved since then. No line means no detection.

## Why change the eyes?

In the [previous experiment](POSITION-MEMORY.md), a new source of food could displace one the animal had seen a tick earlier. We replayed the first loss of sight across 28 animals obtaining most of their energy from loose food and seven additional animals with posture memory. One animal died before we could observe a loss. In 29 of 34 observed losses, the last eye to see the original particle could still detect it through the real rock, light and dye fields. A nearer particle took its place. The median distance advantage was only 0.46 units. The median difference in bearing was 84°. In 13 cases the new target produced a weaker signal.

The controller receives one qualifying ray per eye. The direction an eye faces can now determine which ray that is. There is no new target ID, memory of unseen food or instruction to turn toward a particle.

## What is inherited?

* Each animal inherits one degree of directionality between zero and one. It can mutate and segregate separately from [sensitivity](DIM-VISION.md), including via pollen and dormant seeds. Each living eye still has its own pigment reserve.
* Every scan, each intact spring contributes a unit vector pointing from the supporting cell toward the eye. Multiply the sum by directionality and divide by the larger of one and the sum's length. A bending limb can turn the eye. Opposing supports cancel smoothly. An unsupported eye collects light equally from all directions.
* For a resulting axis of length *a*, a ray at angle θ from the axis gets the factor below. It averages one over a circle. A fully directional eye collects about 5.09 times as much light straight ahead and none directly behind it. A source at zero distance has no bearing and gets a factor of one.

```text
                       (1 + a cos θ)⁸
  ───────────────────────────────────────────────────
  1 + 14a² + 26.25a⁴ + 8.75a⁶ + (35/128)a⁸
```

This is a chosen [angular sensitivity curve](../sim-server/public/full-sim/js/classes/eyeAperture.mjs). The angular mean applies before saturation and detection. A directional eye can miss many targets. Rock shade, opaque intersections and dye extinction apply before the light response clips. Pigment still adapts once to local ambient light. If the fraction available falls below 3%, even a saturated eye cannot report a target. It updates its pose and pigment but skips the spatial search that tick. Range remains 52 units. Older saves keep their original optics.

## Does it influence a decision?

In three complete 8× worlds we replayed each scan from ticks 2,401–2,640 at the same pose and with the same available pigment. The [audit](../scripts/audit-aperture.mjs) checks that the original scan reproduces the input columns and network output. It then substitutes the all-around readings, including target color and body-relative position, using the original memory, weights and exploration draws. The alternate command never enters the running simulation. Both endpoints of each replay matched independent world hashes.

| Eye | Samples | Detected with all-around vision | Detected with inherited optics | Gained | Lost | Changed target |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Food | 50,064 | 31,078 | 28,842 | 107 | 2,343 | 7,426 |
| Other tissue | 55,433 | 31,558 | 26,082 | 6 | 5,482 | 4,222 |

Changed target means a different reported ray or kind while both scans detected something. Identical material in the same place can be indistinguishable. Among 47,754 decisions with eyes and at least one freshly sampled jet or swimmer, **5,066** changed a normalized effort vector by at least 0.05. In 2,648 of those the signal strength alone changed. The cutoff is a reporting choice. Of 17,702 decisions with unchanged eye inputs, none changed the command.

For example at tick 2,552, #759 in seed 4093 saw food 42.3 units away. An all-around scan chose food 30.0 units away. Swimmer 6 received near-full effort in either case, but the two commands pointed 162° apart. This is a large selected example. Muscle loads, fluid recoil and eventual intake are separate measurements.

## Does it help them feed?

We enrolled 23 individuals taking more than half of lifetime intake from loose food, including five feeding exclusively on it. Each had an eye, mouth, propulsion, recent learning and stable wiring. At the first sight of a newly available loose particle after a 240-tick history, we forked the entire world from the preceding tick. The ordinary continuation caught the particle in 4 of 23 cases. Each frozen intervention below used three matched sets of motor draws and 180 ticks of follow-up per animal. These 69 trials share 23 starting situations.

| Intervention | Caught the tracked particle | Ate any loose food | Loose food energy |
| --- | ---: | ---: | ---: |
| Weights at first sight | 13 | 48 | 4,101 |
| Weights from tick 2,400 | 13 | 47 | 4,252 |
| Later weights, scrambled bearings | 12 | 51 | 4,263 |
| Earlier weights, scrambled bearings | 13 | 48 | 4,401 |
| Later weights, hidden food | 14 | 52 | 4,280 |
| Earlier weights, hidden food | 16 | 50 | 4,553 |
| Later weights, no jet or swimmer recoil | 13 | 52 | 4,234 |

There is no reliable evidence of improved pursuit in this sample. These trials test dependence on perception, recent learning and propulsion in the new worlds. They do not compare whole trajectories with and without directional optics.

We chose three cases **after** seeing their first results. Animals #764 in seed 6101 and #706 in seed 8123 each caught one particle only with the later weights and true vision. Neither animal repeated the catch in any condition on 12 further sets of draws from its own starting pose.

### How much did animal 749 eat?

In seed 6101, eye 7 of #749 saw a new plankton particle at tick 2,701. The animal started with full reserves of 1,300. **It ate some other plankton on that first tick in every replay.** The highlighted particle was still present at tick 2,880 in every branch. A catch means at least one payment, even when only a small part was eaten.

In the first set of draws with the later weights, hiding **all loose food readings** let mouth 8 take 3.26 energy from this particle at tick 2,712 and 4.74 in four bites altogether. But that branch earned 74.91 from all loose food over 180 ticks, compared with 79.68 with normal vision. The [three-way replay](../scripts/compare-acquisition.html) separates the highlighted meal from other intake. New recordings show the running amounts and reserve fullness. Older ones show whole-trial totals and recorded reserve endpoints.

The catch columns separate the original three draws from the twelve additional draws. Energy columns are means across all fifteen. Each replay starts in the same world at tick 2,700 with the same recent memory. The earlier weights come from tick 2,400, before 23 further updates. Both sets of weights stay fixed during these trials.

| Weights and intervention | Catches in first 3 | Next 12 | Highlighted particle | Other loose food | Jet and swimmer cost | Change in reserves |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Later, intact | 0 | 0 | 0 | 77.18 | 2.95 | −3.12 |
| Later, loose food hidden | 3 | 9 | 3.65 | 73.45 | 3.20 | −5.83 |
| Later, bearings scrambled | 0 | 0 | 0 | 78.00 | 2.95 | −2.52 |
| Later, recoil suppressed | 0 | 0 | 0 | 77.92 | 2.79 | −0.26 |
| Earlier, intact | 0 | 0 | 0 | 62.03 | 3.49 | −20.38 |
| Earlier, loose food hidden | 3 | 11 | 4.41 | 44.97 | 3.73 | −35.90 |

With intact sight the later weights earned more loose food on 13 of 15 draws, including 10 of the 12 follow-ups. Scrambling bearings or suppressing recoil left average intake about as high. Recoil suppression still allows the motor to disturb water and incur costs. Full reserves also limit each payment. All branches survived and none transferred energy to offspring. This selected encounter gives little evidence that steering toward a particular target improved overall feeding.

### Which movements changed the outcome?

In a separate experiment the controller **kept learning** with the original motor draws. We hid only this particle when it won an eye's scan. Both full 180-tick replays matched independent endpoint hashes. With ordinary sight the particle never paid. With its image hidden it paid 3.27 at tick 2,712 and 4.61 over four bites. The two experiments differ in both the scope of the visual change and whether learning continues.

Eye 7 saw the object on all twelve ticks from 2,701 through 2,712 in both controls. The short tests below followed each branch through tick 2,716. Hiding any single reading left the animal without a payment by then. Hiding the first four readings also missed. Hiding the first five, six or seven brought the first payment forward to ticks 2,714, 2,713 and 2,712 respectively.

We then gave the animal with normal sight selected physical commands from the hidden run. Each replacement used the recorded effort and world angle after sampling and lasted until the ordinary next draw. Motor costs, recoil and water followed the applied command. The controller's feedback and learning record still represented its own intended action.

| Commands replaced in the first twelve ticks | First payment through tick 2,716 |
| --- | --- |
| Any one of 16 fresh commands, tested separately | None |
| All four commands to swimmer 4 | None |
| Any two of jet 10's commands at 2,701, 2,705 and 2,706 | None |
| All three of those jet commands | 3.50 at 2,713 |
| Those three plus the command at 2,704 or 2,707 | 3.06 or 3.09 at 2,712 |
| All twelve commands to jet 10 | 3.13 at 2,712 |

The reverse swap, giving the hidden branch all twelve ordinary jet commands, removed payment through tick 2,716. The jet changed **both trajectories**. At tick 2,711 the complete jet swap in the sighted animal shifted the particle 0.77 world units and the mouth 0.35 units relative to the ordinary replay. Those are end-of-tick positions. The feeding ledger establishes when energy changed hands. We chose these combinations after seeing the individual results. Other sequences may work too.

## Whole worlds

Each native GPU Archipelago started with 704 animals. The counts below are snapshots at tick 9,600. Births and income cover ticks 2,401–9,600 only. A sprout elsewhere means a seed germinated outside its source region. Establishing a reproducing population there is a separate question.

| Seed | Rules | Living | Highest living generation | Direct births | Sprouts | Sprouts elsewhere | Gross loose food energy |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4093 | 114 | 346 | 11 | 563 | 141 | 14 | 174,367 |
| 4093 | 115 | 327 | 13 | 544 | 110 | 17 | 115,344 |
| 6101 | 114 | 405 | 9 | 608 | 87 | 3 | 310,361 |
| 6101 | 115 | 537 | 10 | 692 | 165 | 21 | 366,719 |
| 8123 | 114 | 329 | 11 | 498 | 102 | 10 | 161,254 |
| 8123 | 115 | 525 | 10 | 709 | 172 | 23 | 210,305 |

Across the three new worlds, 1,946 of 2,066 births with sufficient follow-up reached age 600. The [fang contact ledger](FANG-LOADS.md#how-often-does-friction-matter-in-older-colonies) also tracks how often friction changed a feeding outcome during this interval.

The two rule sets diverge before the first measurement. Changes in who meets whom, which ancestors reproduce and how dense a patch becomes can influence all these counts. Do not infer an advantage for directional eyes from population totals.

For timing we ran seed 4093 at 8× with the native GPU fluid solver and both food and motor histories enabled, without drawing. After 60 warmup ticks, each pass measured 240 ticks. Two groups swapped the rule order, 115/114/114/115 then 114/115/115/114. Pooled costs were 3.01 and 3.03 microseconds per living cell per tick under 114 and 115 respectively. The first pass of each group ran at 73–76 ticks/s. The others ran at 48–52 ticks/s. The 95th percentile step took 24–32 ms. All four runs of each version yielded its own reproducible hash. The small average difference is well within the variation between passes.

## Reproduce the comparison

Use a new directory for each seed. Substitute 4093 and animal 759 at tick 2552 for the motor example. Use 8123 for the third world. The HTML report works offline and steps through every saved comparison.

```sh
node scripts/audit-surfaces.mjs --rules 115 --scale 8 --seed 6101 --native-gpu --ticks 2400 --save world.ngz
node scripts/audit-aperture.mjs --native-gpu --resume world.ngz --ticks 240 --track 784 > eyes.json
node scripts/aperture-report.mjs eyes.json 2535 > eyes.html
node scripts/audit-onset.mjs --native-gpu --resume world.ngz --out first --film
node scripts/summarize-acquisition.mjs first/*.jsonl > encounters.jsonl
node scripts/audit-onset.mjs --native-gpu --resume world.ngz --out extra --only 749 --repeats 15 --film
node scripts/summarize-acquisition.mjs --only 749 --html extra/749.jsonl > food.html
node scripts/audit-surfaces.mjs --native-gpu --resume world.ngz --ticks 7200 --every 1200 --save later.ngz
```

The optical audit also accepts `--expect` with a separately recorded ending digest. To repeat one encounter, give the onset audit a fresh directory and add `--only 764 --repeats 15`. The first three draws repeat the screening experiment. Use only the other twelve for follow-up.

For the online sequence test, use the same rules 115 seed 6101 save and the original onset header. The [sequence audit](../scripts/audit-command-sequence.mjs) verifies both controls, tests each individual sighting and each prefix of sightings, then swaps fresh commands individually, by cell and in the requested groups. Times are absolute ticks and cells are numbered from one. Only the controls run to tick 2,880.

```sh
node scripts/audit-strokes.mjs --native-gpu --resume world.ngz --study first/749.jsonl --controls-only > controls.jsonl
node scripts/audit-command-sequence.mjs --native-gpu --resume world.ngz --controls controls.jsonl \
  --through 2712 --until 2716 --swap 10:2701,2705 --swap 10:2701,2706 --swap 10:2705,2706 \
  --swap 10:2701,2705,2706 --swap 10:2701,2704,2705,2706 --swap 10:2701,2705,2706,2707 > sequence.jsonl
```
