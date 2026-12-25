# Giving rare body plans another chance

New worlds start with **10 per inherited body plan**. Open **Environment → Population floor** to turn it off or set a common minimum from 1 to 50. Older saves without this setting stay off. The setting belongs to this world and stays with its checkpoint. Switching it off stops further introductions. Existing animals and their descendants stay in the simulation.

The panel shows counts for four inherited plans. A segmented worm has a continuous spine with at least three centers in its inherited blueprint. A radial or bilateral plan has a hub and at least two arm bases, with signed sites identifying reflection. Freeform includes the remaining plans. A descendant can change category. A wounded animal retains its inherited category for its lifetime. Click **Segmented worms** to follow an animal with at least three connected spine cells still present.

## What the floor changes

At ticks 1, 13, 25 and every 12 ticks thereafter, the simulation checks all living bodies after natural births, germinations and deaths. Each category below its minimum gets at most one introduction per check. A failed placement waits for a later check. A target of 10 can take several checks to reach.

Only the plan category is requested. The normal founder generators draw a new body, tissue types, physiology and behavior. Each newcomer starts with normal founder reserves and a unique ancestry root. There is no protection against starvation or predation. The placement search samples 24 locations across the world, favors lower crowding and local food or light, and checks space against organisms, simultaneous introductions and rocks. It does not reserve a nursery or place food.

**Introduced since start** counts all such arrivals, even if they died. They are excluded from births, time-to-first-child cohorts and initial colonization by migration. Their own offspring are ordinary births. The population balance is starting organisms plus introductions plus births minus deaths. Any introductions bring outside energy and genetic material into the system. Use a world with zero introductions to measure unassisted persistence.

The feature works in worlds with segmented plans (rules 186 onward), including older compatible saves. Earlier worlds keep their original rules. Recordings show the settings at the recorded time and cannot change them.

## Checks at checkpoint 506

In a private copy of a 4× Tidelands checkpoint (rules 210, adaptive, seed 502223776), I removed all 51 living carriers of a segmented plan after tick 9,000. Their drifting seeds stayed in the world. By tick 9,120, five previously produced seeds had sprouted into segmented animals and the floor had supplied five more. The last introduction was at tick 9,049. At tick 11,520 there were 15 living segmented bodies. One of the introductions, #1047, had reproduced. The test does not establish how long this population will last.

Two copies resumed at tick 9,000 without the forced loss (seeds 1321 and 502223776) needed zero introductions over the next 1,920 ticks with the same floor. In a separate test following complete extinction, saving between admissions and reloading preserved the future sequence of animals. With the floor disabled, initial and tick 120 checkpoint digests matched checkpoint 505 in adaptive Tidelands (211), genetic Archipelago (210) and neural Tidelands (186).

Run the focused tests with the following command.

```sh
node --test node-harness/tests/{introduceBody,planFloor,planFloorView,planFloorTransport}.test.mjs
```
