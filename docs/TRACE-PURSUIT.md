# Does a food trace lead to a particular grain?

**The same six animals caught the grains selected at first sight on exactly the same ticks in all four conditions. The other 57 missed every time.** Removing cell-to-cell differences in the food trace changed some commands and some other meals.

| Inputs available | Catches | Energy from chosen grains | Energy from all loose food |
| --- | ---: | ---: | ---: |
| Ordinary | 6 | 215.97 | 2,701.26 |
| Chosen image hidden | 6 | 215.99 | 2,528.78 |
| Trace readings equalized | 6 | 215.96 | 2,779.17 |
| Both changes | 6 | 215.98 | 2,732.45 |

These are gross receipts summed over individual follow-ups. The animals share histories and the totals combine separate replays. With ordinary vision the median change in loose intake from equalizing the trace was zero. A single animal accounted for more than the net increase of 77.91. In seed 8219, #795 missed the particle it saw at tick 3,258 either way, but earned 32.25 from other particles with natural contrast and 122.14 with equalized readings.

## What changed

We replayed the [63 first sightings](PURSUIT-314.md) in three 8× Archipelagos under rules 132. Each animal entered once, before its motor choice, on seeing a particle it had neither seen nor touched since tick 3,000. We kept every enrolled miss. Each had the same controller layout as at tick 3,000, at least one training update, a mobile mouth and propulsor, and room for at least 10 energy. The particle was clear of every mouth on that animal. No chemical sensitivity was required.

We changed one animal per replay for 120 ticks, starting with the first sight. Each time its controller read the water, we could replace every non-eye cell’s current food trace response with that animal’s **mean response on that tick**. The [calculation](../scripts/replay-food-trace.mjs) preserves the level after receptor binding and coating. The water, tissue and maintenance costs stay intact. In a separate control we hid the selected grain from the animal’s eyes whenever they reported it, with no substitute image. We also combined both changes. Earlier experience, other senses and continued learning remained available.

With ordinary vision, equalization changed the trace readings at first sight for 62 of 63 animals and on 7,335 of 7,455 controller samples overall. Of the 45 animals sampling a fresh jet or swimmer command at first sight, six changed at least one command by 0.05 or more, measured as distance between effort vectors.

We tracked the mouth originally closest to the grain and projected its first 30 ticks of displacement onto the initial direction to the grain. Equalization increased this projection by at least 0.1 world units in two animals and decreased it by at least 0.1 in four. This includes drift and any motion after a catch.

## Same catch, different meals

In seed 6727, #349 saw plankton at tick 3,359. Its nine trace readings averaged 0.770 with a spread of 0.094 from lowest to highest. In every replay mouth 10 received 28.33–28.35 energy from that grain at tick 3,380. The table counts only other particles through tick 3,478.

| Trace readings | Other loose intake with image | Other loose intake without image |
| --- | ---: | ---: |
| Natural | 69.23 | 0.00 |
| Equalized | 10.36 | 57.98 |

The effect of hiding the grain on other loose intake reversed when trace readings were equalized. We chose this example after seeing the results. The trace mixes sources, and the animal can still sense changes in the mean as it moves. These comparisons cannot establish deliberate tracking, identify the source of a chemical signal or isolate learning from the rest of the controller.

## Reproduce

Follow the [native setup and world generation instructions](PURSUIT-314.md#reproduce) for seeds 3911, 6727 and 8219. Use the corresponding untreated tick-3,600 digest for each seed. The four conditions appear as `ordinary`, `hidden`, `mean` and `meanHidden`.

```sh
node scripts/audit-pursuit.mjs --native-gpu --resume "$seed.ngz" --trace \
  --history 240 --search 241 --ticks 120 --expect "$end" > "$seed.trace.json"
node --test node-harness/tests/auditPursuit.test.mjs
```

Each replay checks its opening world, exact sighting and keyed exploration draws. The ordinary observer must reproduce the untreated world digest. All three digests matched. Every original sighting, ordinary result and hidden-image result matched the earlier study exactly.
