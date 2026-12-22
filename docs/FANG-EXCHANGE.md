# A fang washed and fed the cell gripping it

At tick 17,429 of a 12× Archipelago, a chloroplast on #5733 stuck to a fang on #7095. The fang had no adhesion of its own. It could attack, wash off material and pass energy across the same patch of tissue. Over the next 572 ticks it removed dye 61 times, sent 13.60 energy, received none and never broke the other cell's surface.

![Two contacts on organism 7095. The lower card shows a wash cost under Fang 5 and an arrow pointing toward Chloroplast 2 on 5733.](images/fang-exchange.jpg)

## Read a live grip

In **Ecosystem → Find an organism → Living grips**, try **Washing and sending energy on one grip** or **Washing and receiving energy on one grip**. Each match requires both events on the same two cells in the displayed tick. The finder opens the pair with the largest qualifying transfer for that animal. At this instant there were four senders and eleven receivers doing a wash. One animal can have several contacts.

In **Organism → Living grips → Energy this tick**, read the second card above. #5733 supplied the grip. The fang spent 0.00355 from its own reserves removing dye from the chloroplast. The rings show each cell's reserves divided by its share of body capacity just after that work. The fang was fuller, so energy flowed toward the chloroplast. The pore response reduced conductance in this direction by 73.3%. The transfer was 0.01200. The other card follows a separate grip with #6381.

The solver measures grip strength before cleaning. A strength at or below 0.035 releases an existing link. Stretch and sliding can also break it. The readings are available for rules 162 onward from the first measured tick. A saved world resumes measuring when stepped. Earlier recordings have no readings. New recordings keep every link per sample, while live updates send detail just for the selected animal.

## What made a difference?

We selected this encounter after observing its duration and replayed the whole world six ways from the tick before attachment. Only the two physical points in question received interventions. The last two trials temporarily neutralized one inherited response on the fang during the corresponding calculation. Other contacts, costs and physical constraints remained in effect.

| Change at this contact | Ticks held | Sent to chloroplast | Washes | Wash cost | Light energy at this chloroplast | #7095 final energy | #5733 final energy |
|---|---:|---:|---:|---:|---:|---:|---:|
| Original | ≥572 | 13.599 | 61 | 0.210 | 29.861 | 695.658 | 122.467 |
| Skip washing | ≥572 | 13.699 | 0 | 0 | 29.288 | 695.762 | 121.952 |
| Close transfer | 527 | 0 | 61 | 0.210 | 27.085 | 709.125 | 105.340 |
| Skip both | 525 | 0 | 0 | 0 | 26.504 | 709.327 | 104.709 |
| Remove dependence of washing on reserves | ≥572 | 13.595 | 49 | 0.215 | 29.878 | 695.656 | 122.482 |
| Remove directional restriction on transfer | ≥572 | 33.161 | 62 | 0.210 | 33.208 | 676.349 | 146.562 |

**Washing helped the recipient.** The only material removed here was dye. With washing, the chloroplast gained 0.574 more energy from light than when washing was disabled. Across all cells #5733 gained 0.657 more from light, received 0.101 less through pores and spent 0.042 more. It finished 0.514 ahead. The cleaner finished 0.103 behind. Lower outflow through both of its links partly offset the wash bill.

**Transfer kept the grip alive.** With transfer disabled, the chloroplast's grip strength dropped from 0.035043 to 0.034199 at tick 17,956. Both cells were still alive. Removing the fang's inherited restriction cost its owner another 19.31 energy compared with the original. These are total effects including subsequent changes in activity and other contacts.

**The fang did no damage.** Of 526 attack evaluations against this chloroplast, 154 registered positive work totaling just 0.00000913. There was no penetration, wound debit or injection. Both animals and both focal cells survived in all trials. Neither animal attempted reproduction during the experiment. This one encounter cannot establish a reproductive advantage, kin preference or a stable relationship.

## A response preceded the tissue that could use it

We traced the inherited site through sampled blueprints and parental contributions at crossover. At site `locus/491/4`, #491 already carried the negative pore bias (−0.733) and positive wash bias (+0.466) when both permeability and cleaning were zero. Permeability appeared along this path in #1708 and grew in #1788. Cleaning appeared in #4822, passed through pollen to #6174 and then to #7095. The chloroplast came from a different site, `locus/491/1`. The closest recorded common ancestor by total parental steps was #1708, six steps from the fang's owner and five from the other animal.

## Reproduce

Use private WebGPU sessions with three water workers and adaptive rhythms. The scripts expect rules 167, seed 1338 and the same admission history. From the repository root with the Chrome harness available, use a fresh directory.

```sh
d=artifacts/fang-study
archive="$d/world"
mkdir -p "$d/results"
node scripts/clasp-evolution.mjs "$archive" 12 1338 18000 3000 --rules=167 --history >"$archive.log"
node scripts/clasp-evolution.mjs "$d/fork" 12 1338 17428 17428 "$archive/tick-15000.ngz" --rules=167 >"$d/fork.log"
node scripts/fang-kin.mjs "$archive" >"$d/kin.json"
node scripts/fang-services.mjs "$d/fork/tick-17428.ngz" "$archive/tick-18000.ngz" "$d/results" natural noWash noFlow neither neutralPore neutralWash
node scripts/fang-verify.mjs "$archive" "$d" >"$d/summary.json"
```

The natural replay and a separate eight-sample recording both reproduced the archived tick 18,000 stream exactly (SHA-256 `e0c883fc5a345a28d2255e3c5bbc983066caf2390c89e25379d0ecc99bc9e174`). Two runs of each intervention agreed on the summaries and final streams. A private Chrome check stepped the paused world, used both finder options, selected #7095 and sought backwards in the recording. The recordings and world saves stay local.

In two mature rules 168 worlds the observation change preserved the full checkpoint bytes in both benchmark orders. Mean milliseconds per tick for seed 1338 went from 76.06 to 75.94 and 80.73 to 80.44. For 1339 they went from 33.12 to 32.81 and 32.90 to 32.87. Each trial warmed up for 50 ticks and measured 150. These timings cover simulation work only. The differences are too small to infer a speedup.
