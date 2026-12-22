# An arm can grow a second connection

![Site 1 on organism 1672 with two added springs in mint](images/tip-growth.jpg)

In Archipelago 1334, #1672 grew two extra springs from a single instruction. One joined a jet to another jet. The other joined a thorn to a mouth. The same inherited reach of 8.66 units allowed both. They were still moving and attached in all 91 recorded frames from ticks 2,400 through 2,580. The jet centers moved between 6.54 and 6.78 units apart. The thorn and mouth stayed between 6.96 and 6.99.

In a fresh world, use **Find an organism → Development → Tip with an added spring**. Select a match and choose **Trace tip spring** to pin the responsible growth site. The mint line marks a real spring. The inspector shows the original root if it is still there, the two current endpoints and their resting separation. A reach can remain in the genome even when no spring exists. The finder counts only living connections.

## What changes in rules 161

Ordinary growth, mirrored branches and strokes all use the producing instruction's reach. Each starting instruction draws a value between zero and nine world units. Values below four stay silent. A copied instruction carries its own editable value. Mutation uses the site's existing mutation probability and a separate random stream. Both new sites and descendants can gain or lose the ability.

A mature tip on one stem tries to connect to another neighbor of the stem's root. It tries the nearest candidate first. Disks must be separate. Cells, rods, reefs and other bodies can block a path, including across the seam. The same pair has to remain feasible after all collisions, births and reef movement. A spring starts at its measured length and participates in contacts from the next update. It costs the growth price for one edge of that length at the body's current size. Half becomes tissue, shared between the endpoints.

The second path can conduct reserves and carry force. It has no muscle. In a neural creature its strain can become an input. A final bud can retain the parent's learned response for that specific pair of tissues until placement settles. If the material differs or the connection fails, the corresponding pending input cannot take over an unrelated channel. Rhythm controllers keep their existing actuators. The spring is built anew by each individual. An offspring can grow differently even with exactly the same allele.

Earlier saves use their original rules. Their finder and recordings omit the new option. Current recordings retain the specific spring indices, with the selected animal's site details checked against that frame. The viewer can still identify a surviving spring if the original root has died.

## How to interpret a count

A long-lived body has more time to pay, grow and reproduce. Descendants of a successful family are likely to encounter similar conditions. A family with many supported children need not owe its success to the supports. The [controlled replays](BUD-SUPPORT.md) include a case where a second path saved an eye but also changed the contacts it made.

```sh
node scripts/support-families.mjs families 12 1336 18000 3000
node scripts/support-descent.mjs families/history.json
node scripts/clasp-evolution.mjs separate 12 1336 3000 3000 --rules=161
cmp families/tick-3000.ngz separate/tick-3000.ngz
```

The history follows the same physical tips across slot changes. It counts one-stem completions, geometric proximity, reach and successful purchases separately. The proximity check ignores obstacles. A nearby cell can be unreachable behind another spring. The use record starts after construction and ends if the spring, tip or animal disappears. After-loss activity counts only supports still present when the root vanishes. The family report is written at the end of the observation. The intermediate saves contain the world itself.

## Which parent supplied the reach?

The seed bearer and the pollen donor each contribute a different part of the body plan. One supplies the frame and the other supplies the growth program. For R161 the first choice at fertilization can be recovered from seed, donor ID and pollen release tick. The study compares it to the child's recorded frame when available. In the 12× saves at tick 9,000, the pollen donor supplied the growth program for 215 of 405 living seed offspring in 1336 and 150 of 281 in 1337. All 686 choices agreed with the frame records. The five living seed offspring in the earlier 1334 snapshot at 2,400 also agreed, four with a donor program.

In the site report one opportunity is an admitted child paired with a site where the growth-program parent already built a support. For pollen, the purchase must precede release. For the seed bearer or a local birth, it must precede conception. Settlement occurs after admissions on that tick. Losing the site still counts in this denominator. Multiple purchases at a single site count only once per child. The longest chain requires the same site and exact reach in each generation, plus an actual purchase in each animal. The body shape and the role of the tip can change.

## Replay and cost checks

* The separate 1336 replay through tick 3,000 matched the family observer's save byte for byte. From the 6,000 save, a timed ordinary replay matched the 9,000 save in full.
* In that 3,000-tick interval, 1,586 bud completions took 21.5 ms in the proposal code. Checking and settling 58 proposals took 61.4 ms across all steps, with 50 purchases. This was about 0.04% of 204.8 s elapsed on a busy machine. The measurement excludes later physics and physiological work performed by a changed body. It does not measure the total cost of evolving a new shape.
* In a separate 12× test with R160 save 1333 at 15,000, both versions advanced 30 warmup and 120 measured ticks and produced identical 163,808,097-byte states. Mean step time was 94.78 ms at checkpoint 386 and 94.71 ms with this build. These are paired compatibility checks on one machine.
* Real neural and genetic rhythm runs at scale 12, seed 1334, matched the uninterrupted save after reloading tick 600 and advancing to 1,200. Tests include remapping prior experience, a controlled inherited response to strain, failed closures, collisions across the seam, resumed growth across a root loss, and seeking a recorded mesh forward and backward.
