# The arm that grew back

Watch the left arm on the coral-colored animal. A tip on the blue animal punctures the base of the arm. A jet and an eye disappear together when the last connection tears. The body turns. Look on its right for the returning jet, then the eye.

![A damaged joint at tick 30, the missing arm at 36, the new jet at 214 and the restored eye at 460](images/arm-49.jpg)

These are four frames from the same unassisted 4× Archipelago run, seed 1338, adaptive rhythms, CPU water, rules 169. In Natural view the exposed strands turn orange as they separate. The first tear can happen in a fraction of a second. You can pause and step through the contact.

## What changes after contact

* A tooth or thorn spends work getting through the coating. Residual cutting work damages the nearest attachment on the struck cell, even if the attacker has a full stomach. Wider contact spreads the work. Thick, stiff supports resist the cut. Self-punctures count too.
* Frayed links conduct less energy and exert less pulling force. The remaining fibers can part under tension. Squeezing a joint closed cannot split it. Both endpoints can spend their local reserves on mending. Their inherited renewal rates affect speed.
* Each body can lose its most overstretched wounded link each step. An alternate connection can save the limb. Otherwise the largest connected piece stays alive. Each departing cell can release a food particle carrying its liquid and the recoverable part of its construction cost. A drained cell cannot pay out the same energy twice.
* A new bud needs a living support, clear space, time and local energy. Repairs use the ordinary growth slot, consume construction energy and start small. An original cell uses its inherited plan. A later outgrowth keeps the local recipe it expressed. A returned organ starts without the old cell's energy, venom or learned state. One cell or support can return at a time. There is no guarantee the whole structure will ever fit again.

The detached cells currently become separate food particles. A severed arm cannot live independently yet. Ordinary aging does not authorize replacement. Old saves keep their original mechanics.

## Did losing the arm matter?

The link on #49 was about 81% damaged at tick 30. At tick 31 the two departing cells took 58.52 energy. The animal spent 12.59 on a replacement jet at tick 68 and 13.63 on an eye at 335.

We ran the same population again with joint damage suppressed only on #49. All other contact mechanics stayed on. The animal reached 12 cells and 591.84 energy at tick 420. In the original it reached 10 cells and 437.87 energy. The difference includes later encounters, growth and movement. Neither had reproduced. This single comparison says little about lifetime reproductive success.

Reproduce the comparison and the film with the following commands. Both ordinary CPU runs, with and without parallel water, gave the same full save at 420.

```sh
node scripts/audit-fractures.mjs --follow 49 --ticks 420 --parallel
node scripts/audit-fractures.mjs --follow 49 --ticks 420 --protect 49
node scripts/record-basin.mjs --rules 169 --controller adaptive --scale 4 --seed 1338 --cpu --camera follow --follow 49 --span 93 --seconds 8 --fps 30 --ticks-per-frame 2 --out artifacts/arm.mp4
```

## Where the cells went

![The arm comes apart at the wound. Two scraps drift left, and a new jet starts growing at the stump](images/torn-49.jpg)

The same encounter under rules 170. The two specks carry the animal's pigment and the remaining food. They move with the water, fade as the tissue decays, and shrink when eaten. A glint at the center marks the edible part.

## A fang can get stuck

![A red fang touches a green cell, the blue tissue folds around its shaft, then the two pull apart](images/fang-112.jpg)

In this separate Archipelago, #112 pierced #127 at tick 19. It took 7.42 energy on entry. The blue tissue caught the fang so it missed a bite on the next tick. At tick 21, pulling apart freed the tip. It took 88.06 energy in all by tick 31. Letting the same teeth slide free on entry gave 94.32.

Penetration depends on the depth of overlap and the work driving the point through the coating. A hard rim or a sticky surface can grip a tooth. A twist, withdrawal or enough separating force can free it. The strain can tear supports on either side, depending on how well each end is braced. Lodged teeth cannot keep feeding. This applies to feeding fangs that pierce another animal. Thorns still deliver venom and can tear a joint.

```sh
node scripts/audit-fractures.mjs --follow 112 --ticks 31 --rules 170 --seed 1321
node scripts/audit-fractures.mjs --follow 112 --ticks 31 --rules 170 --seed 1321 --free-fangs
```

## A violet gland ruptures

![A red fang approaches the violet gland beside a gold mouth, empties it and tears away the mouth while the two bodies remain joined](images/gland-185.jpg)

Follow the second organ from the left on the pink animal. At tick 175, #480 takes 57.05 energy and punctures #185's violet gland. About 155 units of dye go into the water. The fang catches. A separate adhesive bond forms at tick 177. The joint to the mouth parts at 179, carrying 91.74 energy out of the pink body. The animals remain attached through tick 400 with no energy flowing across that bond.

A gland saves a fraction of what the cell has already paid to emit. The emitter allele and cell size determine capacity. A full bulb lets later secretion flow straight through. The liquid inside has the volume-weighted color of all the deposits. A new neural command can change the incoming color. Cutting through the covering spills a fraction of the contents, even in a self-strike. Replacing the torn wall consumes half the released volume in future synthesis. Neither damage nor a full reservoir passes into an egg.

Deleting only the violet plume in a replay from tick 174 left the rupture, bite, clasp and severing intact. Both animals' energy totals differed by less than 0.0001 at tick 400. In a different encounter at tick 976, suppressing a cyan-blue plume from #394 reduced the strongest additional inhibition measured on #456's thorn by 1.19 percentage points over the next 80 ticks. These are examples of exposure. We haven't demonstrated improved survival.

```sh
node scripts/audit-fractures.mjs --rules 171 --habitat basin --seed 1351 --follow 185 --ticks 240 --parallel
node scripts/record-basin.mjs --rules 171 --habitat basin --seed 1351 --scale 4 --controller adaptive --cpu --camera follow --follow 185 --span 64 --start 130 --seconds 5 --fps 24 --ticks-per-frame 1 --out artifacts/gland.mp4
```

## What if the fang slides free?

![Two views of the same bite at ticks 74, 88 and 94. The purple animal loses two thorns on the left and keeps them on the right](images/barb-514.jpg)

**Left** follows #514's red fang in the ordinary simulation. **Right** lets that one fang slide as it did under rules 171, starting immediately after it lodged at tick 74. The first bite, starting wound, and other animals are identical.

* Left, the fang catches on its widened head. #514 breaks a supporting strut at 78 but the rest of its mesh keeps the tooth in place. The jaw comes free at 88. Two ticks later the purple animal's stretched stalk snaps, taking two thorns and 92.46 energy with it.
* Right, the tooth comes free at 76. Neither animal loses a joint through tick 118. Orange strands still show wounds that can mend.

The tooth's head grows wider with the inherited tip radius. What catches is the part actually inside the wound that projects beyond the narrow shaft. A further thrust can drive it deeper. Withdrawal and sideways movement stress both sockets. Resting in place cannot generate a pull or another meal. The thorns themselves never feed or lodge.

Another tooth on #353 caught at 147 and pulled free at 170. The maximum damage to its own supports reached 8.58%, versus 0.42% with the earlier grip and release at tick 151. The total intake was the same. Run the following pair on a CPU with adaptive rhythms to inspect the difference. The CLI smooths all catches for the specified animal. The pictures above isolate only one grip.

```sh
node scripts/audit-fractures.mjs --rules 172 --habitat basin --seed 1321 --follow 353 --ticks 185
node scripts/audit-fractures.mjs --rules 172 --habitat basin --seed 1321 --follow 353 --ticks 185 --smooth 353
node scripts/record-basin.mjs --rules 172 --habitat basin --controller adaptive --scale 4 --seed 1321 --cpu --camera fixed --x 1250 --y 449 --span 19 --start 50 --seconds 5 --fps 12 --ticks-per-frame 1 --out artifacts/barb.mp4
```

## When a gland coats a weapon

From rules 173, part of the dye sticks to the tip that pierced the sac. A broader cut intercepts a larger share. Whatever sticks to the weapon comes out of the spill into the water. Cyan can inhibit the weapon, blue can clear existing inhibition and the other colors can affect nearby organs through the water. An inherited resistance to cyan reduces binding. Thorns can puncture their owner's glands.

We replayed two attacks on different animals from the last tick before the first puncture. Both versions took the same opening damage and deposited the same amount into the water on that strike. In the control only the selected tooth and gland lost the direct chemical reaction between them. Neither replay changed the stored color. Both simulated all the other organisms throughout.

| Basin seed and ticks | Attacker and target | First loss | Later loss with binding | Later loss without | Punctures with / without |
| --- | --- | ---: | ---: | ---: | ---: |
| 49, 485–496 | #481 bites #180 | 9.475 | 7.566 | 8.538 | 4 / 4 |
| 1351, 913–940 | #156 bites #686 | 0.170 | 55.266 | 54.667 | 18 / 16 |

The later withdrawals from #180 dropped 11.4%. In the second case the weapon was inhibited too, yet made two extra punctures. #686 lost slightly more energy to it. The measured costs are for this weapon alone. Other expenses and income affect the animal's final balance. This comparison cannot tell us whether gland bearers leave more offspring.

```sh
node scripts/replay-wetting.mjs --seed 49 --contact 485 --window 12 --repeat
node scripts/replay-wetting.mjs --seed 1351 --contact 913 --window 28 --repeat
```
