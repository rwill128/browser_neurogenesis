# Feeding on contact

From rules 61, a mouth or fang works without a command, even on a body with no neurons. A resting animal can intercept a meal. Swimming, grasping, bending a limb, grooming the water with a jet or simply drifting can change what it meets. The model awards no points for approaching, facing or contacting prey.

- A mouth takes a live food particle when their disks meet. Food includes finite parcels of shed or dead tissue. A particle is consumed only once. The nutrient and dye calculations and the parcel’s energy limit still apply.
- A fang draws from another animal once per tick of contact. Touching two cells of the same animal with one fang still gives one draw. Two separate fangs can each feed. The contact surface is the same soft envelope that repels different bodies, currently 1.65 times the sum of their cell radii. The colored organ sits inside this envelope.
- The inherited tooth dimension scales transfer at that surface. Before dye effects, one fang can take 1 plus up to 1.7 energy per tick, with the bonus proportional to its dimension relative to the maximum. The prey must have that much energy left. A fang pushed into its own tissue can still injure its owner at the inner collision surface. A mouth no longer pays an activation penalty for brushing another cell.
- A resting feeding organ still costs ordinary tissue upkeep. Its controller has no feeding action, command memory, cooldown decision or activation bill. A grip at the same location remains independent.

The opening widens during a positive transfer. The feeding cell’s **Contact** input is high at the next observation. Contact also reports a reef touch, so this signal alone cannot identify a meal. As before, a full animal can remove more energy than it can store. The energy input tracks net reserve change. There is no feeding-specific learning reward.

## Compare two versions

Rules 60 and earlier keep the variable pickup range and commanded fang used by [the older bite experiment](A-LEARNED-BITE.md). The Bite decisions display works on those runs. The historical active-mouth assay defaults to rules 60 and rejects newer rules because the intervention no longer exists.

Run a full basin with regular checkpoints and an inspectable recording.

```sh
node scripts/run-world.mjs --out artifacts/feeding --scale 4 --seed 7319 --ticks 2400 --checkpoint-every 600 --keep 0 --review-every 120 --no-stdin
node --test node-harness/tests/contactFeeding.test.mjs node-harness/tests/contactCandidates.test.mjs
```

The recording samples every 120 ticks. For a one-tick event, reopen the preceding save and step to the tick of interest. A later rule set can produce different individuals from that seed. Use a rules 61 save or the matching code checkpoint to reproduce this run.
