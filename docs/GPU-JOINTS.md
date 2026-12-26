# Articulated limbs in the resident GPU world

Pause the GPU preview. In **Live cell types**, select **Swivels** and cycle through the individuals. A copper joint has a pointer along its moving arm. Mint means it is tracking a local target. **Find extensible links** starts with the largest commanded extension. The [two collars on a telescoping link](images/joints-extension.jpg) turn mint as its resting length increases. A collision can compress the actual spring.

## What grew

These three observations come from ordinary 4× Tidelands worlds at tick 12,000. The corresponding starting plans had no swivel, including in their dormant growth stages.

- [#3091, generation 3](images/joints-fangs.jpg) had eight swivels in a ring. Seven branches ended in fangs, the eighth in a gut. The gut was exposed and this individual had no recorded children.
- [#1406, generation 2](images/joints-thorns.jpg) had two swivels on branches ending in thorns and two children. The two copper cells are above and below the central chloroplast.
- [#1874, generation 6](images/joints-mouth.jpg) had a swivel connected through a swimmer to a mouth, and two children. The mouth sits at the far right of the central arm. In this frame the joint was tracking a food particle.

The first two used seed 1467904446 and the third used 1321. Individual IDs identify these runs only. A body can inherit a repeated shape and acquire multiple swivels in a single change of tissue. These snapshots do not establish a sequence of improvements, coordinated pincers or a fitness advantage.

## How the arms work

The first population uses a separate deterministic random stream per body. About 20% of plans try a swivel at a supported site, sometimes repeated on matching arms. This preserves the mesh, fangs, thorns and at least one mouth or chloroplast if present. About 5.5% of eligible spring loci start extensible. The existing birth mutation gate still applies. Inside it, a change can add or lose a swivel, change motor settings, or switch telescoping on or off. Corresponding sites can change together or separately. The originating animals need neither feature for their descendants to evolve it.

A swivel uses an inner support and an outer arm selected from its living neighbors in the inherited mesh. It follows an outward chain to a fork or working tip. Growth, tissue loss and repair can change which branch it controls. Multiple bearings can act along a chain. They apply opposing forces to support, pivot and arm. A braced arm can resist movement, and a weak base can rotate. Rotation range, resting bias, slew, strength, signed response, prediction time, precision, caution and tissue preferences vary independently. A negative response turns away.

A telescoping spring changes its own resting length in the elastic solver. Its reach, extend and return rates, trigger distance, alignment and stiffness are heritable. The original length stays in the birth plan. Starting a strike requires alignment and proximity. The solver handles contact and recoil. Both motors debit local reserves. Extending a link between passive plates draws on live tissue in that body. A higher precision setting pays a larger ongoing cost.

A pursuing animal shares its prey choice with the limbs. Without a choice a limb can find a nearby acceptable animal. A satiated hunter stops aiming. A fang can favor leaves, mouths, guts or an exposed stretch of a link. It accounts for the live blade angle. Precision allows one to three attempts to find an unobstructed surface on that animal. Armor, poison, thorns and ordinary tissue can obstruct the path. The check uses the current pose before applying velocity lead. It does not predict every possible obstruction by rocks or other animals. Actual collisions still decide the outcome. Armor and poison can orient toward incoming fangs, thorns can also respond to mouths, and feeding arms can lead moving grains. These are inherited responses. No training or jaw animation is involved.

## Controlled encounters

[Watch the same target with and without active joints](images/joints-fang-control.mp4). The target starts 14 units away at 25°. The articulated hunter feeds on tick 23. The other hunter never reaches it in the 72-tick trial.

Each setup used the same 54 initial offsets, six distances from 12 to 22 units and nine angles from −60° to 60°. The three-cell hunters had no propulsion, current or alternative food. Locking disables active rotation and freezes commanded spring length while preserving passive dynamics. Usable energy below sums the hunters’ final reserves after ordinary metabolism, digestion and actuator charges. Raw meals in the gut are excluded.

| Active movement | Kills out of 54 | Motor cost | Final usable energy |
|---|---:|---:|---:|
| Locked | 4 | 0.0 | 7,981.9 |
| Swivel | 8 | 15.2 | 8,046.3 |
| Extension | 12 | 17.6 | 8,113.6 |
| Both | 22 | 50.7 | 8,246.5 |

[First kill tick at each offset](data/gpu-joint-reach.csv) uses zero for no kill. All 22 successful combined arms had retracted by tick 72. Maximum first-tick drift of the three-cell center before contact was below 0.00003 units in the distant cases.

Replacing the fang with a mouth let the combined arms reach **34 of 54** drifting grains versus **7** with locked joints. Final reserves were 8,179.2 versus 7,909.7. In the opposite role, a moving blue tip could expose the body. With the incoming hunter accepting all prey profiles, **36 of 54** defenders were eaten with aggressive forward tracking versus **24** locked and **24** with a negative swivel response. The timing and direction that worked for offense were costly on this defensive shape.

## Ordinary populations

Each world started with 176 organisms. The [population samples](data/gpu-joint-worlds.csv) count living carriers. New carriers are descendants whose starting ancestor lacked the feature anywhere in its plan. A parent is a living carrier with at least one recorded offspring. Multiple descendants can share one mutation.

| 4× world at tick 12,000 | Living | With swivels | With extensible links | Both | New swivel carriers (parents) | New link carriers (parents) |
|---|---:|---:|---:|---:|---:|---:|
| Tidelands 1467904446 | 1,805 | 315 | 401 | 169 | 8 (3) | 138 (69) |
| Tidelands 1321 | 1,322 | 264 | 246 | 23 | 6 (2) | 50 (20) |
| Archipelago 1467904446 | 637 | 22 | 236 | 14 | 4 (2) | 115 (50) |
| Archipelago 1321 | 580 | 23 | 118 | 2 | 1 (0) | 27 (13) |

The field samples count a body as tracking if any living swivel had a target, and stretched if any live link commanded over 5% extra length. No birth was blocked by storage. The two Archipelago populations each had fewer swivel carriers than they started with. A benefit for all forms or all environments would be a poor inference from the reach test.

### Replaying a crowded world

Two additional runs with seed 1467904446 each produced a save at tick 6,000. Each save was restored four times for 960 more ticks, alternating which condition ran first. Each replay either enabled all motors or locked them throughout the world, including prey. The [paired observations](data/gpu-joint-replay.csv) follow the same initial lifetime IDs across slot reuse. The feeding count includes only surviving members of the original articulated cohort with a live fang and gut at the start and a successful fang feeding mark at the end of the replay window.

| Save | Initial articulated hunters | Fed, active | Fed, locked | All kills, active | All kills, locked |
|---|---:|---:|---:|---:|---:|
| Tidelands | 57 | 17, 21 | 20, 18 | 60, 71 | 67, 66 |
| Archipelago | 86 | 21, 21 | 26, 22 | 82, 90 | 79, 80 |

The controlled reach advantage did not yield consistent improvements for the wild hunters. Whole-world kills include everyone, including new hunters. The two repeats share one initial state per habitat. A follow-up should isolate individual evolved arms and repeat encounters with different prey poses while leaving the other animal's motors on.

## Cost and storage

On hardware Chrome with rendering enabled, a new 32× Archipelago, seed 1469804446, started with 11,264 bodies, 142,899 living cells and 162,910 links. Against checkpoint 549, median throughput went from **61.7 to 58.5 ticks/s**. The median paired increase was **0.82 ms/tick (5.2%)**. The [timing log](data/gpu-joint-cost.csv) contains one warmup followed by ten alternating 64-tick rounds per build, drawing every eight ticks. These are simulation rates. The two populations diverged as they ran. This measures the feature including changed starting anatomy, with neither run blocked by capacity.

The nursery refreshes a compact list on the device every eight ticks. Indirect workgroups search per active limb, then one writer per animal adds forces and costs. No new per-tick CPU readback is required. At those opening capacities, the two persistent pools added 81.7 MiB, or 136.2 MiB including temporary spring settings, dispatch data, layout cache and inspection storage. Sparse storage for rare actuators would reduce this cost.

GPU save format 6 preserves motor genes, command state and extension through reload and arena growth. Supported earlier saves open without retrofitting joints into living creatures. They can acquire the traits through subsequent mutations. Newborns inherit resting anatomy and settings and begin with relaxed motors.

## Reproduction

```sh
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu*.test.mjs
node scripts/bench-gpu-joints.mjs tidelands 1467904446 6000 960 2
node scripts/bench-gpu-joints.mjs archipelago 1467904446 6000 960 2
```

The replay tool creates an isolated Chrome session and a temporary in-memory save. GPU contact order can vary between runs. The controlled fixtures cover the geometry, price, retraction, inheritance, repair, occlusion and save behavior independently of the population samples.
