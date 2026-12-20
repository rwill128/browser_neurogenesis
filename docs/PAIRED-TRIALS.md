# Does seeing food help a creature eat?

In Archipelago 8053, #731 saw food for the first 11 ticks of life. It took its first meal 156 ticks after the last sighting. Blanking those early readings changed the first contact and cut the energy it collected from loose food from 122.76 to 62.47. By age 600 the two animals had almost exactly the same reserves. Blocking propulsion entirely produced the biggest haul, 247.51.

![Two recorded continuations of organism 731 with the food signal present and muted](images/vision-trial-731.jpg)

## Try it on a living animal

Select an animal in a live local world. Open **Run an experiment → Two futures**. Choose a change and run both copies for 120, 300 or 600 ticks. The original world waits at the same tick. Close the dialog to cancel the experiment or return to the original. Use **Save interactive replay** to share the comparison as an HTML file that plays offline.

Both continuations start from the same saved world. A separate worker runs them one at a time with the full population, physics and water active. Only the selected animal receives an intervention. The other animals can react to whatever changes. Each recording ends at the requested duration or the animal's death. The view follows its actual cells and shows up to 160 nearby loose particles. The export contains the observations for playback, insufficient to resume the entire world.

- **Test parental learning** is available to offspring carrying a parent's weights before they grow a first neuron. The second copy drops the learned changes before the controller forms. Both can learn. [Watch the first jet stroke and the later reversal in food intake](FIRST-CONTROLLER.md).
- **Hold later learning** allows both copies to complete the first training batch. That batch can contain earlier experiences. The intervention then undoes subsequent updates to the selected animal's policy parameters. Memory, forecasts, exploration and training costs continue. Inherited and previously learned behavior remain.
- **Block propulsion** removes the thrust and wake of this animal's jets and swimmers. Commands still cost energy. Muscles, collisions and the surrounding water can still move it. [Compare food along both paths](FOOD-PATHS.md) in the same moving water before each feeding pass.
- **Block one mouth** stops one living cell taking plankton and remains. The mouth still registers touch and can digest compatible seeds. [Follow the food into a different mouth](MOUTH-GROWTH.md) and compare the selected cell's intake with the effect on the entire animal. This experiment also works on animals without a controller.
- **Mute food vision** removes the optical readings of loose particles before the brain samples them. Touch, chemical traces, other visual targets and feeding still work.
- **Mute one sensory history** withholds a type of recent change from the learned connections to the motors. [Try mouth fringe, mouth intake and fang intake separately](FEEDING-CUES.md). The second animal still gets the raw readings and can eat normally.
- **Test lifetime learning** compares the current response to one signal with the strength each connection had when it formed. [Track a loose particle through four generations of trials](CUE-LEARNING.md#animals-that-had-lived-entirely-on-loose-food) and scrub across the thrust chart to see which commands preceded first contact.
- **Reverse one food bearing** changes only the direction in which the selected animal sees [one loose particle](FOOD-BEARINGS.md). Follow that particle for up to 60 ticks and jump to the mouth that ate it or the closest approach. This experiment needs a mouth, a particle eye and a functioning controller.

Jump to the first change or the next meal, then step through the gap between them. A difference in meals measures the total effect of that change in these two futures. It cannot distinguish a deliberate approach from a chance encounter after an earlier turn.

## Nine births selected before their first meal

The original comparison below uses three interventions and an ordinary run. The [single-particle experiment](FOOD-BEARINGS.md) uses the same nine births with a shorter observation window and a separate group of older animals.

We used three fresh 8× Archipelagos under rules 138. Between ticks 1,201 and 4,200 we took the first two births with a recurrent controller, a mouth, a loose-food eye and a movable jet or swimmer. We then took the next qualifying birth at depth 0.82 or greater. Lower IDs broke ties. Every admission stayed in the study, including early deaths and empty stomachs.

Each entry gives gross energy collected from loose particles through age 600 or death. Seed intake and energy from attacks are excluded. Every ordinary continuation matched the end digest of its uninterrupted world.

| World | Animal | Birth tick | Ordinary | Later updates held | Propulsion blocked | Food vision muted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 6113 | #735 | 1,267 | 288.38 | 439.69 | 304.24 | 259.35 |
| 6113 | #737 | 1,300 | 160.60 | 173.04 | 182.17 | 170.45 |
| 6113 | #741 | 1,336 | 33.36 | 33.36 | 43.08 | 33.18 |
| 8053 | #727 | 1,206 | 40.11 | 0.00 | 94.49 | 21.11 |
| 8053 | #731 | 1,260 | 122.76 | 195.38 | 247.51 | 62.47 |
| 8053 | #779 | 2,325 | 42.32 | 8.96 | 9.22 | 42.32 |
| 9461 | #741 | 1,402 | 382.35 | 227.94 | 122.22 | 469.63 |
| 9461 | #743 | 1,469 | 182.43 | 138.17 | 31.60 | 182.43 |
| 9461 | #804 | 2,595 | 507.23 | 605.91 | 338.75 | 441.50 |
| **Distinct particles that paid** | | | **44** | **48** | **37** | **41** |
| **Ticks with a payment** | | | **63** | **65** | **57** | **59** |

Five animals collected more without propulsion, although the nine together took less. In 9461, #741 benefited from continued updates and did even better with its food vision muted. In 6113, #741 died at ages 368, 355, 382 and 367 respectively. The other eight survived all four runs. No offspring were admitted during the observation windows.

The effects can change sign between individuals. The animals share worlds, other energy sources can swamp a meal, and a whole-world continuation amplifies small differences. These comparisons do not establish learned pursuit. See also the [repeated motor draws](OFFSHORE-LEARNING.md) and [separate wake and recoil tests](OFFSHORE-MOTION.md).

## Reproduce the cohort

With the [native WebGPU provider](../scripts/native-flow.mjs) available, run the commands below in order. The first writes admission saves and ordinary reference digests. The second verifies the manifest and replays each saved birth four times.

```sh
node scripts/enroll-foragers.mjs admissions > enrollment.jsonl
node scripts/replay-forager-cohort.mjs admissions enrollment.jsonl > comparisons.jsonl
```

To inspect the case above, load `admissions/8053-731.ngz` in the Observatory. In **Ecosystem → Find an organism**, go to #731 and run **Mute food vision** for 600 ticks.

### Cost of keeping the experiment available

In six alternating pairs on world 4093 at 8×, the median rate was 41.57 ticks/s before this change and 40.97 after. The 95th percentile tick took 35.15 and 35.85 ms respectively. All twelve final digests agreed. These were ordinary native WebGPU runs with 60 warmup ticks, 240 timed ticks and a viewer packet every third tick. They exclude browser drawing and the separate work of running the two copies.
