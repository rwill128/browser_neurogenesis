# What can two neighbors do together?

Consider a drifting animal with a long, flexible arm. A cell at its tip grips another animal. If the arm can pull, a fang farther down might finally reach its prey. If the tip also conducts energy, a swimmer might spend its passenger's surplus to tow them both toward light. If one partner feeds and the other never pulls, the same structure can support a parasite.

These are possibilities for future worlds. **Checkpoint 370 keeps the simulation at rules 154.** The [offline experiment](../scripts/contact-study.mjs) gives a single selected pair a temporary capacity to exchange energy. They already stay in contact in the unmodified world.

## An eye receives energy on the tick its owner reproduces

![At tick 36,376 the blue animal's repulsor passes energy to the gold parent's eye. The plot compares their reserves with the original replay.](images/contact-reversal-1324.jpg)

In the 8× Archipelago, seed 1324, the gold animal (#5952) opened tick 36,000 with almost 1,300 out of 1,300 energy. The blue animal (#5980) had 305 out of 1,400. Both had lived on light. Over the next 600 ticks their bodies made contact on 538 ticks. Neither got a meal from the other or caused a thorn wound. I chose them because of this unusually long contact and the contrast in reserves.

Starting with that save, I let the first two cells that collided on each tick pass energy down the difference in **local** fullness. The rates are fractions of the transfer needed to equalize those two cells. Only the selected pair could do it. I added no adhesion, preference for relatives, payment for helping or special protection. Every run used the complete world with springs, water, growth, feeding and reproduction.

| Rate | Direct cell contact ticks | Gold to blue | Blue to gold | Gold at 36,600 | Blue at 36,600 |
|---|---:|---:|---:|---:|---:|
| Off | 477 | 0 | 0 | 1,116.3 | 559.2 |
| 0.2% | 478 | 38.0 | 0 | 1,110.0 | 593.0 |
| 1% | 447 | 136.6 | 0 | 1,099.5 | 673.5 |
| 5% | 444 | 300.3 | 7.8 | 1,118.0 | 822.6 |

At 5%, the first reversal came on **tick 36,376**. Gold had just paid for a child. Its eye at site 9 was about 9.6 percentage points less full than blue's repulsor at site 11. Blue returned 0.24 energy through that contact. Gold still had more energy overall. Across all 62 ticks of reverse flow, gold's whole-body fill fraction was higher than blue's. A rule comparing whole bodies would have missed all 62 reversals in those poses.

All four gold animals produced one child on the same tick. All four blue animals produced none. Gold spent much of the early interval close to its storage limit, so it could replenish some outflow while still collecting light. Each transfer conserved the two bodies' combined energy. Subsequent metabolism, light collection, contact opportunities and movement could change. The final differences include all these effects. A small return flow does not establish mutual benefit. The trial imposes exchange on a pair chosen after observing the control. No lineage evolved the trait here.

## Where would this matter?

Each sample covers 600 ticks. One pair counts once however often they meet. A physical contact includes a disk against a strut. The exchange trial requires two disks. For the last column, count pairs where at least one fang took positive energy or a thorn removed positive reserves from the other animal during the window. A fang can touch before the bodies collide, so the last column is restricted to pairs that also had body contact.

| Archipelago | Start tick | Distinct pairs touching | Touched on ≥60 ticks | ≥60 consecutive | Fang meal or thorn wound |
|---|---:|---:|---:|---:|---:|
| 4× 1321 | 9,000 | 479 | 80 | 5 | 45 |
| 4× 1322 | 9,000 | 939 | 255 | 65 | 56 |
| 8× 1324 | 36,000 | 1,241 | 373 | 87 | 37 |

The 8× sample contains 1,204 pairs without either measured outcome. They could still shove each other, tear a filter, wear a coating or alter each other's trajectories. The counts estimate opportunities for other interactions. They cannot establish an effect of world size because ages, regions and seeds differ.

## What to borrow from Color Mod

The [Biogenesis Color Mod guide](https://sourceforge.net/projects/biogenesiscolor/files/) describes ROSE sharing energy, MAGENTA helping repair, FOREST benefiting from neighbors, LIME favoring solitude and BARK losing production as it hardens. A useful design principle is to let the same neighbor become valuable, costly or dangerous as the encounter changes.

### 1. A grip that can hold another animal

Start with a reversible physical attachment. Measure the actual skin area at contact, including separation after collision resolution. A latch on a long stalk could catch a passing body. A second latch spaced across a fork could resist its rotation. A smoothly armored surface could slip free. Pulling too hard could peel a grip or tear the supporting tissue. Both animals keep their mass, teeth, motor control and individual circulation. Put the links between animals in a separate solver pass so growth never mistakes a passenger for a new limb.

Give permeability an independent inherited value at each site. Later, test selective opening in response to local depletion, tension and chemical signals. Closed pores conserve reserves. Open ones could subsidize a useful neighbor or a persistent drain. Leave the relationship open to both outcomes. Show the stretched tissue, a pulse in the actual direction of flow and a visible snap on release. A visible pulse should always correspond to a measured transfer.

Compare grip alone, exchange alone, both and neither. For each partner track propulsion work, displacement toward resources, injuries, energy gained, offspring and whether descendants keep the arrangement. Replay a partner with its jets silent. If the supposed passenger no longer benefits when towing is removed, that is evidence for a service the other animal provided. Sample ordinary encounters before selecting striking examples. Track opponent escape and opportunity cost as well as catches.

### 2. A wound can feed a third animal

In 8× seed 1324 through tick 36,000, non-self thorns removed 38,096 energy, of which long stalks accounted for 19,644. Feeding fangs took 19,080. These are gross amounts across repeated contacts. Currently the victim loses those thorn reserves and the wounder gets nothing.

Try releasing a fraction of the actual debit as finite drifting debris. Existing mouths, filters and the [food trace](FOOD-TRACE.md) could then turn one puncture into an encounter with a third animal. A fork might support a spine up-current and a sieve behind it. A competitor could intercept the debris first. Track each parcel to consumption, loss or expiry. Never reward the weapon for wounding. Compare identical wounds with and without debris and account for particle limits, partial meals and computational cost.

### 3. A living canopy changes the value of a neighbor

Let light collectors shadow their own bodies and nearby cells, just as rocks already affect local light. Broad fronds could gain exposure away from a clump. A dense colony could support deeper partners through porous contact while shading competitors. When a leaf hardens after injury, the exposed face might intercept another strike while giving up light income. Compare matched plans with equal amounts of collecting tissue, spread out versus folded, under different light directions. Use the same exposure for eyes, sprouts and photosynthesis. Budget the spatial pass at 8× before changing ordinary worlds.

## Reproduce

Use a WebGPU-capable Chrome with the project's Playwright setup. Generate saves with [the angle study](THORN-ANGLE.md#reproduce-the-observations), extending 1324 to tick 36,000. The script operates in a separate browser. It reads a save and writes JSON to standard output. It never replaces that save.

```sh
d=artifacts/encounter-study
mkdir -p "$d"
node scripts/jaw-evolution.mjs "$d/1324" 8 1324 36000 normal 6000 --rules=154 > "$d/1324.log"
w="$d/1324/tick-36000.ngz"
node scripts/contact-study.mjs "$w" 600 > "$d/contacts.json"
for rate in 0 .002 .01 .05
do
  node scripts/contact-study.mjs "$w" 600 5952 5980 "$rate" > "$d/pair-$rate.json"
done
```

With no IDs supplied, filter the pairs by positive `counts` for the collision census and use `max` for the longest uninterrupted stretch. In the pair mode each frame's `t` is signed from the first ID to the second. The first four entries of `sites` give the one-based site indices and tissue types. The last value is the pre-transfer difference in normalized local fill. The two colliding cells are selected by the existing swept collision pass in solver order. A point may separate before the end-of-tick transaction. The experiment imposes no cost of building a pore. This is a test of the potential for exchange, with deliberate simplifications that would need revisiting before a general implementation.
