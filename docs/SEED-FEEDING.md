# Who can eat a seed?

From rules 84, a seed can be a meal while it travels or after it settles. Its parents pay for the embryo once. Waiting, drifting, unsuccessful probes and contact with an incompatible mouth cost it nothing. A viable seed remains in the world until it sprouts or an animal takes the last of its provision. Older saves keep their original rules.

## How often does the ability appear?

Seed digestion uses a combination of anatomy and chemistry. An animal can inherit digestive genes before it develops a feeding cell. At the ordinary Archipelago mutation setting, each attempt to vary anatomy has a 28% chance of changing one cell's role. The new role is chosen among the other nine. For a body with neither a mouth nor a fang, a mouth alone opens a feeding opportunity in 3.11% of these attempts. Under rules 93 either organ does, raising the opportunity to 6.22%. Subsequent pruning, validation and survival can change what appears among living offspring. Growth can also add a feeding cell.

Two recorded rules 84 Archipelagos had 42,706 and 63,866 nonfounder births by ticks 36,000 and 23,400 respectively. The digestive preference changed in all of them, by an average absolute circular distance of about 0.024. At the actual encounters, substituting the pre-mutation preference and breadth would exclude coats responsible for 7.6% and 11.7% of seed intake. This comparison holds contact fixed and does not estimate reproductive fitness.

One example from a 12× rules 88 Archipelago, seed 7319 at tick 10,600, is #42599. Its parent #36876 had no mouth in the inherited frame. A jet became a mouth at the same site. Its last successful coat (0.790448) was outside the parent’s digestive range. The child also touched a resistant coat (0.676337) and had taken 58.49 energy from seeds over its lifetime.

## Watch an encounter

- In **Ecosystem → Find an organism**, choose **Fed on a seed**. This finds living individuals with a positive lifetime transfer, even if the feeding cell has since been shed. The recent-meal filter covers all food and lasts one simulated second.
- In **Organism → Seed feeding**, the mint arc shows the inherited digestive range. The diamond is the coat this individual makes. A gold dot marks the last coat that supplied energy. A cross marks the last resistant coat touched. A mouth can also touch a compatible seed while full.
- **Mark matching coats** returns to Natural view. The gold rings follow seeds the selected organism could digest. Zoom out to include more water. The rings describe chemistry alone. There is no remote feeding or steering toward seeds.
- Choose **Sprouted after a bite** to find the other side of an encounter. **Seed journey** records the first animal to take energy, whether the seed had landed, and the reserve before any feeding and at sprouting. Select the feeder's number while it is alive to inspect its diet, then use Back to return. Other feeding cells may have taken part of the total.
- **Ecosystem → Life in the water** counts each bitten seed once. It is either fully eaten afloat, fully eaten on the bed, sprouted after a bite, [ruptured during descent](SEED-TRAVEL.md#what-happens-on-descent) in an Archipelago from rules 95, or still waiting with a reduced reserve. The final bite determines the location of a complete loss. The waiting count includes both moving and resting seeds.

## What can an eye see?

From rules 85, choose **Seeing a seed** in Find an organism. Pause and follow a result. In **Seed feeding**, the white ring marks the chemistry of the seed seen on the strongest seed ray. The swatch shows its intrinsic pigment. The percentage alongside the cell number gives the fraction of full signal reaching that eye. The eye sampled before its body moved, so a seed can already be in a mouth or gone by the end of the tick. In a recording the search flag identifies an observer even when detailed readings were saved only for a selected body.

A particle eye chooses the nearest visible loose particle or seed inside its ordinary radius. A particle wins an exact tie. A drifting seed and a resting one have the same optical rules. A seed still leaving the parent is visible even during protection from a maternal bite. Seeds first enter the optical and contact index on the transport step after formation. Germination or the last bite removes the target. An eye tuned to other bodies continues to see their tissue.

Three overlapping color curves with constant summed intensity wrap around the coat spectrum. The simulation blends each channel with dye at the target, then applies the same illumination, rock shade, aging, path extinction and occlusion as for a particle. Sight uses the existing target RGB, bearing, signal and proximity inputs. There are no new neural columns, preferred movements, compatibility signals or rewards for spotting a particular coat. An organism without a mouth can have a strong response to seed color. A mouth without an eye can still take a meal.

In a synchronized rules 85 WebGPU run, 4× Archipelago 1321, #1587 saw a resting seed from #845 and #938 at tick 6,983. Its eye switched to a closer particle and back. The mouth took 121.2173 energy over ticks 7,048–7,061. Two separate replays rotated just that seed's apparent pigment half a turn for this observer or removed the pigment from all of this observer's seed rays from tick 6,955. The physical coat, water and digestive match were unchanged at intervention. The path diverged but the same meal happened on the same ticks in both replays. A sighting before a bite alone cannot establish that color helped it feed.

## Inheritance and exposure

There are three independent, continuous traits. The parent that supplies and releases the seed makes its coat. The embryo inherits its own recipe for future seeds, a preferred coat chemistry, and the breadth its mouths can digest. Each can come from either parent and then mutate. A direct birth can pass them on as well. They use separate random draws from pollen compatibility, dispersal, growth, and motor control.

The coat and digestive preference occupy a circle. Two values near opposite ends of the numeric interval can be neighbors. Given their shortest distance *d* and inherited breadth *b* from 0 to 1, the digestible half-width is *w* = 0.04 + 0.20 *b*. Digestive activity is zero for *d* ≥ *w*. Within the range it is

    activity = (0.04 / w) × (1 − (d / w)²)

The full span ranges from 8% to 48% of possible chemistry. A narrow specialist has up to six times the peak rate of the broadest generalist. The area under the curve stays constant. A patch of water can still contain almost entirely compatible or resistant seeds. The simulation assigns no species diets or desired mixture of consumers.

## Physical contact and accounting

A feeding cell sweeps against the seed's moving disk over the same tick. Crossing the same place at different times is insufficient. A seed forms inside the releasing cell. Its parent must separate from it before feeding on it, and can consume it on return. Other organisms can feed from the next transport step. A seed that germinates during that step has already left the waterborne supply.

Rules 84–92 give a mouth one particle-equivalent of work per 1/60 second. Rules 93 scale that work by the ratio of the contact perimeter to the seed circumference, (cell radius + seed radius) / seed radius. A fang can open a fraction of the same perimeter, its existing inherited tooth dimension divided by the maximum. Each organ keeps its own local dye response. Neither the contact radius nor the digestive range changes.

Work is shared among seeds in order of entry, with ties in stable carrier order. Different organs resolve in the ordinary body and tissue update order. Intake is limited by digestive activity, room in the consumer and the actual reserve. The embryo loses exactly the energy credited as food. A tooth taking energy from a seed does not also earn a live-prey meal. **Seed feeding** separates mouth and fang income in the individual and ecosystem panels.

A same-tick comparison used every tick from 6,001 to 7,200 of a synchronized rules 92 WebGPU Archipelago (4×, seed 1321). The three calculations started each tick from the same carriers, stomach capacity and physical paths. The original calculation reproduced recorded contacts, consumption counts and intake. Mouths took 6,992.09 energy with the original work and 10,818.94 with the perimeter rule. Permitting fangs as well added 3,166.30, bringing the number of individuals paid from 165 to 208. The alternate balances were discarded after each tick. These differences describe available meals, not long-run changes to the seed bank.

[Contact and feeding](CONTACT-FEEDING.md) feed back into the same sensory and energy pathways as other meals. Contact alone supplies no reward. Actual intake is already part of food income. The partially eaten embryo stays in its stored form and can still [germinate](SEED-TRAVEL.md). Feeding never substitutes a fresh genome or refills the seed.

## Observations to reproduce

The CPU replay test uses Tidal Basin, world seed 19. At tick 641, #8 formed a seed with pollen from #65. At ticks 821–837, #91 took 88.25 energy. After a save during the first bite and a reload, #151 still sprouted at tick 907 with exactly the remaining 9.190782786962881 energy. The test checks the two parents and compares complete checkpoints.

In a synchronized WebGPU run of 4× Archipelago, world seed 1321, #1157 bit a seed from #1193 and #1254 at tick 5,578. It sprouted as #1401 at tick 5,626 with 76.98 of its initial 99.51 energy. At tick 6,000 both were alive. Of 759 seeds formed by then, 231 had sprouted, 14 had been consumed and 514 were dormant. Of the 38 that had been bitten, 11 were consumed afloat, three on the bed, four sprouted and 20 remained dormant. These are observations of one history. Hardware, water timing and later interactions can change identities and outcomes.

To check for specialization, compare compatible and incompatible contacts, the local supply of coats, successful transfers, age on the bed and subsequent reproduction. Repeated contacts on consecutive ticks are correlated. Separate an inherited ability to feed from evidence it was favored over generations. A growing seed bank is possible even when local predation is increasing.
