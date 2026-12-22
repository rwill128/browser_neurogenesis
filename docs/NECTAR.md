# A leaf can feed a neighbor and clog a weapon

![The orange animal's mouth takes the beads from the blue animal's upper chloroplast while the lower leaf still has its store](images/nectar-332.jpg)

Look at the gold beads around the upper green cell. One mouth on #332 emptied the whole store in 23 payments, taking 20.31 energy. Other cells on the same animal still had their own stores. That gold dot inside the mouth appears only on a tick when a payment went through.

From rules 174, a chloroplast can retain a sticky layer of sugar on its surface. Only excess energy after the producer has paid its running costs and filled its internal reserves is available. The light falling on each active leaf sets its share. The existing inherited mucus trait governs what fraction sticks and how much it can hold. A leaf in darkness can still carry an old deposit. It cannot refill there.

A working mouth can collect the layer through contact. The grazer's local power, amber inhibition, transport at this depth, mouth size and storage room limit the meal. A narrow mouth can make many small payments on a long visit. The grazer's ordinary food sensor receives the amount. A body cannot eat its own coating. Its liquid reserves, shell and joints remain untouched by grazing itself.

There is a reason this could matter to the producer. A fang or thorn scrapes off some of the same material. What sticks to it interferes with later strikes. A mouth could expose a leaf to a second attacker or to a fang on its own body. Neither cooperation nor a feeding strategy is assigned in advance.

## What changed in the world?

Each trial used the same 4× Tidal Basin, seed 1351, adaptive rhythms, CPU water with the parallel worker. The comparison starts with the same complete checkpoint in each branch. Each intervention affects one ordered pair.

* **A grazing visit.** Between ticks 789 and 1,671, one mouth on #332 collected 98.32 from one leaf on #235 in 208 payments. Through 1,300 the grazer took 529.44 from plankton and 55.76 from nectar. In a branch that blocked only this pair's grazing it obtained 953.52 from plankton. #332's first child arrived 48 ticks later with grazing and #235's arrived 46 ticks earlier. All four animals were living in both versions at 1,800. The other food encounters changed along with their trajectories. This comparison does not establish a lasting reproductive advantage.
* **A sticky defense.** #270's thorn scraped #338's leaf 11 times. We let the sugar come off in both versions. Allowing it to bind delayed the first damaging puncture from tick 640 to 656. Energy lost to the weapon through 704 fell from 130.93 to 87.56, a 33% drop. The thorn received none of that energy. #338 also sent 5.86 through a separate grip.
* **A second pair.** #295 took 15.61 from #4 across three leaves. The pair also exchanged energy through grips. Blocking just this grazing changed the direction of net exchange. Both versions admitted #295's child at tick 734. Neither a two-way flow nor a meal alone establishes mutual benefit.

```sh
node scripts/replay-nectar.mjs
node scripts/replay-nectar.mjs --actor 270 --host 338 --from 636 --to 704 --disable binding
node scripts/replay-nectar.mjs --actor 295 --host 4 --from 437 --to 1250
```

## Early Archipelago runs

These 12× adaptive worlds started with 1,584 living individuals and ran for 4,200 full ticks with WebGPU water. Counts of injured, rebuilding and feeding animals include individuals that later died. A single animal can both produce nectar and take it. A lost link can leave the body intact.

| Seed | Living | Births | Lost tissue | Started regrowing | Different grazers | Different producers grazed | Nectar taken |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1321 | 519 | 526 | 15 | 6 | 10 | 11 | 114.01 |
| 1338 | 511 | 530 | 19 | 6 | 27 | 24 | 413.85 |
| 1351 | 453 | 463 | 25 | 13 | 32 | 31 | 341.49 |

No removals for unstable physics were reported. Most surface sugar went uneaten. These short runs tell us that the new interactions occur in ordinary Archipelagos. Later generations may have quite different diets and anatomy.
