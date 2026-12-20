# Feeding on contact

From rules 61, a mouth or fang works without a command, even on a body with no neurons. A resting animal can intercept a meal. Swimming, grasping, bending a limb, grooming the water with a jet or simply drifting can change what it meets. The model awards no points for approaching, facing or contacting prey.

- A mouth takes a live food particle when their disks meet. Food includes finite parcels of shed or dead tissue. A mouth takes only the share of the remaining material that fits its reserves. From rules 117, [plankton retains the energy it acquired at formation](FOOD-STOCK.md). Digestion and dye effects cannot lift the payout above the energy in the portion consumed.
- From rules 84, a mouth can also take energy from [seeds with compatible coats](SEED-FEEDING.md). Touching a resistant coat sends a contact signal without transferring energy.
- Since rules 104, a fang reaches the [first exposed cell](FANG-LOADS.md#what-moves) along a rounded projection. It can take energy from at most one foreign cell per tick. From rules 105 all fangs act on the same post-impact pose. A supporting joint can aim the projection up to 2.2 fang radii from the center. With no net support direction the fang uses only its own core.
- Through rules 103 the feeding range was 1.65 times the sum of the two cell radii. A fang could draw once per victim per tick. Until rules 67 this was also the soft repulsion range. From rules 68 the [mechanical impact](BODY-IMPACTS.md) occurs at solid cells or connecting struts.
- From rules 109, closing contact can wear down the coating. Friction can add wear when the rounded tip slips against a supported cell during impact. Sliding by itself cannot draw energy. A hard layer resists both sources of wear. Since rules 125 the [damage stays on the contacted part of the rim](LOCAL-COATING.md).
- From rules 110, the struck cell can supply only its own reserve. The inherited fang trait affects both tip diameter and how much of that reserve can be taken. The old rate of 1 to 2.7 energy per tick now sets a fraction after division by 2.7. Dye, coating on the fang and the work remaining after wear all affect the draw. The attacker needs room to store the meal. [Compare 20 versions of one bite](fang-746.html).
- A fang pushed into its own tissue can still injure its owner at the inner collision surface. A mouth pays no activation penalty for brushing another cell.
- A resting feeding organ still costs ordinary tissue upkeep. Its controller has no feeding action, command memory, cooldown decision or activation bill. A grip at the same location remains independent.

The opening widens during a positive transfer. The feeding cell’s **Contact** input is high at the next observation. Contact also reports a reef touch, so this signal alone cannot identify a meal. The energy input tracks net reserve change. From rules 116 each feeding cell also reports its [own actual intake](MEAL-FEEDBACK.md). Neither brain receives the attacker’s tip width, friction or a wound category. There is no feeding-specific learning reward.

## Follow one mouth or fang

Choose an organism, open **Energy** and select a feeding cell. The ring follows that cell in the water. **Energy in** means it took energy at the displayed tick. **Touch only** means a feeding cell made contact but took nothing. That includes a mouth meeting a particle, a fang meeting another animal, or either encountering a seed it cannot digest. **No contact** refers only to these feeding surfaces. A rock or a different part of the body can still be touching the cell.

The small card keeps the last intake it actually showed for up to six simulated seconds. It clears when you go backward, change cells or lose the pin. If a cell born at the same time disappears, the viewer releases the pin to avoid following a replacement. Events between samples can go unseen. **Unknown** means a contact check was unavailable, as with a new cell or an older recording. **Intake logged** in rules 61–65 can include overflow.

In a 4× CPU replay of seed 7319 under rules 66, #819 had no active brain. Its fourth cell kept a fang against #399 for all 94 ticks from 905 through 998. It took energy on the first 84, then stayed in contact with no space available. At tick 988 the card showed **Energy in**. At tick 989 it showed **Touch only**. A separate observer tracked the other animal's identity. The card alone cannot identify the food or prey.

## When a meal does not fit

From rules 66 a full animal still feels contact. Its mouth leaves a particle in place and its fang takes nothing from the other animal. A later tick can draw energy again as soon as there is room. Self-injury, physical repulsion and the independent grip remain active. Each feeding organ can work on contact without a decision.

Suppose a particle would yield 40 energy here and the animal has room for 10. A quarter of the material enters the animal. The other three quarters keep their position, velocity, age and identity. Area follows remaining material, so the radius is multiplied by the square root of 0.75. At another location or with another animal the yield of the remaining material can differ. If the next animal would get 20 from a whole particle, those three quarters give it at most 15. For detritus the original tissue energy ceiling shrinks in the same proportion.

One particle can now supply several small meals. A count of successful transfers can therefore rise even if fewer distinct particles are consumed. Food and prey intake counters measure energy actually accepted before later costs or transfers. They do not measure net reserve change.

Rules 61–65 retain their original gross intake accounting. In those worlds a full mouth can consume an entire particle and a full fang can still debit prey. Their contact reading reports positive transfers rather than all feeding contacts.

## Compare earlier worlds

Rules 60 and earlier keep the variable pickup range and commanded fang used by [the older bite experiment](A-LEARNED-BITE.md). The Bite decisions display works on those runs. The historical active-mouth assay defaults to rules 60 and rejects newer rules because the intervention no longer exists.

Run a full basin with regular checkpoints and an inspectable recording.

```sh
node scripts/run-world.mjs --out artifacts/feeding --scale 4 --seed 7319 --ticks 2400 --checkpoint-every 600 --keep 0 --review-every 120 --no-stdin
node --test node-harness/tests/contactFeeding.test.mjs node-harness/tests/contactCandidates.test.mjs node-harness/tests/intakeCapacity.test.mjs
```

The recording samples every 120 ticks. For a one-tick event, reopen the preceding save and step to the tick of interest. A later rule set can produce different individuals from that seed. Use a rules 61 save or the matching code checkpoint to reproduce this run.

## How much did the encounter leave each animal?

Under Energy, **Fang exchanges** shows energy received, energy taken by other animals, and the difference for the selected individual. All starts at birth or at the first observed frame, whichever came later. A second row identifies the largest recent exchange by total traffic in both directions. The rows can cover different intervals. Track both follows the same two IDs until one disappears. A pair's balance excludes all other animals, light, particle meals, costs and reproduction.

The observer begins on the first view or recording frame in rules 66 or later. It reads actual positive transfers on every subsequent tick, including ticks between samples. A weak map associates totals and a bounded history with each participant. Up to 64 distinct partner and tick combinations are retained. The recent interval covers at most 60 ticks and drops the entire oldest tick if any of its records have been lost. Session totals continue across evictions. The camera sends only the selected animal's summary. Recordings keep that summary for each participant. Raw checkpoints and controllers contain no observer state. Loading a checkpoint restarts observation.

For a measured example, replay rules 66, 4×, seed 7319, starting from tick 600. At tick 900, #26 was down 44.63 from all fang transfers since load. Across ticks 841 through 900 it gained 193.67 from offspring #1518 and lost 173.22 to that same animal. Both received energy on every tick in this interval. Net gain against this one animal was 20.45. The two intervals answer different questions.
