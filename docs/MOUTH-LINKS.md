# When a barbed segment grew a mouth

Checkpoint 476 starts fresh worlds on rules 193. Earlier saves keep their original biology. Look under **Ecosystem → Find an organism → Living links**. Choose **Mouth link** to see inherited tissue or **Link ate a particle · 24 ticks** to find a recent catch. In Natural view, gold surrounds each feeding pore. A shrinking ring marks the last paid contact on that segment. The inspector identifies its two cells.

## What changed in one family

In 4× Tidelands with seed 1321 and adaptive rhythms, organism #109 had two neighboring barbed segments between three dye emitters. At tick 2,340 its child #213 had the same two connections, with the same inherited barb strength of 0.469. Both now also carried mouth tissue at strength 0.619. The links matched the parent's inherited sites at cells 2–3 and 3–4. Neither parent site had mouth tissue and there was no pollen donor.

At tick 2,407 a particle touched the second segment, 69% of the way from cell 3 toward cell 4. That mouth took 40.26 energy. A repeat from the same tick 2,406 save blocked only the transfer on 3–4 and left the rest of the animal active.

| One tick of #213 | All food intake recorded as eating | Liquid reserve at end |
| --- | ---: | ---: |
| Ordinary contact | 64.42 | 551.28 |
| Uptake disabled on 3–4 | 24.16 | 511.02 |

The animal had four mouth cells as well. The paired result isolates the contribution of this new surface to one meal. It tells us nothing yet about lifetime fitness.

## What a segment can do

- Gold pores take plankton and remains on contact. Food must overlap the exposed strip between the endpoint disks. A cell folded over the contact occludes it. Node mouths get their turn first. Every consumer draws from the same shrinking grain, respects storage capacity and can set aside provisions. The remaining energy goes to both ends in proportion to proximity.
- Green tissue captures light under the existing canopy budget. Gold and green compete for surface area. Folding, injury, armor and barbs can reduce collection. Stretching a link spreads the tissue over a longer span. Pressure and amber dye act at the feeding site. Resistance adds upkeep proportional to the length and amount of mouth tissue.
- Blue coating absorbs cutting work on the segment itself. Orange barbs can injure another cell, and pink tips carry venom. A moving impact supplies cutting work. In gentle contact, the supporting cells can spend up to 0.03 energy per contact per tick at full strength to extend the barb. A depleted end cannot contribute its share. The target's own coating can stop penetration. A barb never takes the victim's energy as food.
- A matched row can change together around a ring or along a segmented body. An individual copy can diverge. The four strengths can coexist, vary independently and disappear. A new material draw starts bare 32% of the time, with one role 50% and two roles 18%. The mutation clock is unchanged. A mutation targeting a dormant surface has a 70% chance to activate it. Venom retains the older 30% chance.

In the overview the strand uses its strongest remaining surface color. Zoom in past 38% to see mixed roles. Mouths occupy one extra byte per spring in the display geometry. Marks travel separately for 24 ticks. Saves preserve full tissue values and omit the flashes. Feeding records identify contact with a link separately from a numbered mouth cell. A link has no individual sensory channel, motor or independent energy reserve. Paired motion tests still follow cell mouths.

## Three natural runs

Run `node scripts/observe-link-feeding.mjs 4800 4 1321 1322 1323` with Chrome, WebGPU and the server's Playwright dependency installed. The driver uses the three simulation workers. It adds counters and leaves birth, death, food placement and behavior alone.

| Seed | Living at 4,800 | Mouth segments at 4,800 | Distinct particles caught | Individuals fed by segments | With no mouth cell at a catch | Descendants fed | Descendants using a new strength |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 89 | 451 / 1,880 | 1,303 | 76 | 39 | 41 | 2 |
| 1322 | 90 | 386 / 1,625 | 835 | 78 | 38 | 50 | 2 |
| 1323 | 59 | 231 / 965 | 425 | 67 | 36 | 33 | 4 |

Each world started with 176 individuals. The final two columns count unique individuals across the run. A new strength is a positive value at a paid contact absent from every founder's blueprint and live springs. This test misses rearrangements and counts children that inherit a new value. Eight such descendants need not represent eight independent mutations. Most use was consistent with inheritance of an initial strength. A long run could still converge on one common design.

The three worlds registered 4,514 barb contacts where cutting work was available. Armor absorbed at least part of the work 818 times. Positive energy loss occurred 3,739 times. These counts overlap, and sustained contact can repeat across ticks. In 24 separate weapon contacts, a fang or thorn wore down armor on a link.

## Older worlds

The rules 187 overnight save contained 10,975 segments. Of 7,928 barbed segments, 4,544 had strength at least 0.5 and 4,053 had under three world units exposed between the cells. Small gaps and the earlier 48% display threshold hid real variation. This save cannot produce segment mouths.

A private replay of that save on both checkpoints started at tick 524,628. With three workers, 20 warmup ticks, 50 measured ticks in alternating blocks of five and a display packet every second tick, the builds averaged 11.15 and 11.21 ticks per second. They produced identical final checkpoints. This short compatibility check does not measure the cost of new tissue in a mature rules 193 world.
