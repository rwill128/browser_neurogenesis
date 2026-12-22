# Could the cleaner live on what its neighbors send?

![The gold animal washes dye off the mint animal’s mouth as the mouth supplies energy through the same connection.](images/grip-reunion.jpg)

Gold #30802 washed all three neighbors that supplied it with energy. In this encounter, the mouth on mint #24486 began to supply the attached chloroplast **30 ticks before the first wash**. Blocking the transfer left the chloroplast too depleted to clean. Disabling cleaning left the transfer possible, and both animals ended up better supplied during parts of the replay.

## Find a recipient

In **Ecosystem → Find an organism → Living grips**, choose **Net from grips exceeds light and meals**. Select an animal and open **Organism → Living grips**. The three bars use a common scale.

* **Starting reserve** comes from the first energy sample at admission. An unavailable sample leaves this bar out.
* **Light and meals** includes recorded photosynthesis, loose food, seeds and energy from prey. Light can exceed the amount retained when storage fills.
* **Net from grips** subtracts everything sent to all other animals from everything received. [Cleaning](WASH-AND-FLOW.md) costs the paying cell energy separately. Either partner may clean and the pores may stay shut.

The finder compares the last two quantities over the animal’s life so far. An animal can qualify after one small transfer if it has hardly fed. These readings cannot tell us how much of a meal remains or how long the animal would have survived alone.

| Archipelago | Tick | Alive | Received energy | Received more than sent | Net above light and meals | Also washed a net supplier |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 12× 1338 | 30,000 | 2,624 | 713 | 430 | 3 | 0 |
| 12× 1339 | 30,000 | 1,345 | 461 | 274 | 3 | 1 |
| 24× 1341 | 18,000 | 8,192 | 3,189 | 1,895 | 8 | 1 |

None of those fourteen received more net energy than starting reserve plus light and meals. None had an admitted child at selection. Ten had received less than 10% of the sum of all three bars through grips. The two who washed a supplier were #9484, which washed a sibling, and #30802, which washed three more distant relatives. The census omits animals that died before selection.

## Two cells meet again

At 18,000, #30802 was 991 ticks old. It had started with 468 energy, gathered 91.54 from light and none from food or prey, and received 171.48 while sending 0.60. Its largest net supplier, #24486, was four parental links away from their shared ancestor #8774 on each side. Their last previous grip ended at 17,589.

At 18,043 the cleaner held 43.17 energy. Only 0.0136 was in chloroplast 9. At 18,044 mouth 10 of #24486 supplied 1.622 through a newly formed grip. At 18,046 chloroplast 9 began collecting light. At 18,074 the first wash raised the mouth’s activity from about 99.987% to 100%. That first wash made very little difference to immediate activity. Fresh dye kept arriving.

Five separate copies started one tick before this meeting. Each intervention affected only this pair. The ordinary endpoint matched the independent, uncompressed world at 18,600 byte for byte.

| Pair condition | Ticks attached | Energy to #30802 | Energy spent washing #24486 | Death tick of #30802 | #24486 reserve at 18,600 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary | 296 | 56.48 | 1.53 | 18,422 | 228.03 |
| Washing disabled | 555 | 104.66 | 0 | 18,599 | 287.69 |
| Pores closed | 145 | 0 | 0 | 18,227 | 553.64 |
| Pores closed and washing disabled | 145 | 0 | 0 | 18,227 | 553.64 |
| Attachment prevented | 0 | 0 | 0 | 18,227 | 685.79 |

In the ordinary run the cleaner paid for 202 strokes while receiving energy on the same ticks. No energy went back through this grip. Closing the pores left cleaning available, but this chloroplast never became active. It gathered zero light compared with 4.96 normally and 6.89 without washing. The donor’s mouth took 2.31 from loose food normally, 34.18 without washing and 123.98 with the pores closed. Those totals cover the whole observation period, including time after release. Feeding, movement and contacts diverged. A 1.53 energy bill alone cannot explain the results.

Neither member had a new child admitted during these 557 ticks in any run. The transfer extended the cleaner's life in this encounter. We have no evidence here that washing earned a payment or improved both partners’ reproductive success. [A different pair](ONE-SEED.md#what-survived-to-tick-9000) shared a seed, had offspring and reversed their flow.

## When the patch sits idle

**Organism → Living grips → Cleaning this tick** shows the cell with the patch first. It can be the one that initiated the grip or the one being held. If both sides can wash, each has its own reading. The activity is the cleaner's activity before either payment. The loads are the contacted cell's readings immediately before and after the stroke. The reserves in the circles are measured after cleaning and before the pore transfer.

![The cleaner removes the new dye as the opposite mouth sends energy.](images/cleaning-this-tick.png)

At tick 18,103 the chloroplast was 38.8% active. It spent about 0.012 energy to take the mouth's dye from 0.30% to zero. The opposite arrow shows a separate transfer of 0.192 energy. The animal with the mouth also had a bite blocked during the preceding 60 ticks. A failed bite can coincide with a successful transfer.

In the copy with closed pores the same mouth carried 7.09% dye and the cleaner was inactive. Both copies began with 30 attached ticks when the mouth had nothing to wash. Across the next 65 recorded ticks the ordinary chloroplast removed the arriving dye on every tick. In the closed copy it made no payments. It had zero local reserves on ten of those ticks and had some energy but zero activity on the other 55.

The observer keeps the four loads separately. Activity and energy available at settlement can differ from the readings after movement and exchange. A missing record, such as the first frame of a restored save or an older recording, leaves the patch details out. Recordings with the extra readings allow seeking back through the same observations.

![Four views of amber dye coming off the mouth while energy passes to the chloroplast.](images/amber-wash.jpg)

At ticks 18,078, 18,083, 18,088 and 18,093 the cyan rim marks the washed mouth. Amber flecks move out as new dye comes off. In a sustained wash the movement advances from the first consecutive payment, even though each new payment replaces the previous surface observation. Gaps stop the emission. Pink means the last stroke removed venom. These marks show the kinds of material removed. The amount is available in the inspector. The marks have no mass and the wash adds nothing to the water.

## Reproduce the comparison

Use the ordinary rules 168 archive for Archipelago 1341 with adaptive rhythms, WebGPU water and three helpers. From the tick 18,000 save, advance two independent copies 43 and 600 ticks. Use fresh output paths.

```sh
node --input-type=module <<'JS'
import { replayWorld } from './scripts/grip-exposure.mjs';
import { gripSample } from './node-harness/gripSample.mjs';
for (const ticks of [43,600]) {
  await replayWorld('world/tick-18000.ngz', gripSample, {ticks,replay:true},
    'tick-'+(18000+ticks)+'.ngz');
}
JS
node scripts/wash-family.mjs --pair tick-18043.ngz tick-18600.ngz 24486 30802 557 trials
node scripts/record-basin.mjs --resume tick-18043.ngz --camera follow \
  --follow 30802 --partner 24486 --fps 12 --seconds 8 --ticks-per-frame 1 \
  --width 1280 --height 1248 --span 100 --out reunion.mp4 --metadata reunion.json
node scripts/wash-family.mjs --pair --report trials reunion.json
```

Repeat the recording with fresh filenames and `--grip-control closed` to see the same cells with the pores closed. Both films passed the check for all 96 samples including the unconnected opening frame. The check matches the physical links and the energy sent in each direction, even when the camera follows the second ID. Only the camera subjects and their new offspring are highlighted. Each arrow follows the current sender.

## What happened to recipients over the next 3,000 ticks?

We selected every living animal above the finder threshold at the opening of each interval. We then followed the same IDs even if they left that category. A seed counts when a living offspring actually appears. We include both parents even if they died before it sprouted, and we count a child of two selected parents once in the group totals.

| World | Selection ticks, every 3,000 | Distinct animals | Survived to next save | Had a child admitted | Those children that reproduced before the next save |
| --- | --- | ---: | ---: | ---: | ---: |
| 12× 1338 | 21,000–27,000 | 2 | 0 | 0 | 0 |
| 12× 1339 | 21,000–27,000 | 3 | 0 | 0 | 0 |
| 24× 1341 | 3,000–18,000 | 24 | 1 | 1 | 0 |

The exception was #25181 at 15,000. At age 411, this eleven-cell animal had received 116.12 energy through its swimmer from #23246, started with 90.54 and gathered only 27.25 from light. It had 103.77 left. No washing occurred between the two. By 18,000 its lifetime light intake had reached 2,360.84 and it had taken 649.95 from prey. It held 879.38 and had fallen out of the finder results. It received pollen released at 15,992. Fertilization at 16,478 led to #30128 at 16,734. That child was gone at 18,000 with no offspring admitted by then. Whether the original transfer was necessary requires a replay from before 14,726, the first grip.

### Why the comparison group matters

At tick 18,000 the cleaner #30802 held just 52.71 out of 900. Here are the outcomes of other animals in the same world over the following 3,000 ticks. Each row narrows the previous group. The first row excludes all eight selected recipients. These groups describe the initial state, including the effects of transfers already made.

| Other direct births aged 600–1,199 at selection | Count | Survived | Had a child admitted later |
| --- | ---: | ---: | ---: |
| Had gripped another animal | 557 | 277 | 307 |
| Had received some energy in a grip | 249 | 138 | 143 |
| Also childless and within ten percentage points of #30802’s reserve fraction | 17 | 0 | 0 |
| Also in the same region | 3 | 0 | 0 |

The apparent contrast shrinks when the comparison includes only animals at similarly low reserves. Among the broader group of 249, 307 distinct children appeared during the interval and 81 had an admitted child of their own by 21,000. Later births have less time to reproduce. These comparisons cannot isolate a causal effect. The worlds contain relatives and neighboring animals, the same peer may appear in multiple comparisons, and unobserved births and deaths between selection ticks can leave short lives out of the sample. A dormant seed can outlast its parents and this observation window.

### Check a cohort

```sh
node scripts/grip-supply.mjs world 18000 21000 --transfers > cohort.json
```

Supply a directory containing the full admission and pair history, save and matching history receipt for each endpoint. Omitting the second tick gives one census. Omitting both uses the latest witnessed save. Each living animal’s lifetime amounts and admissions must agree with the history. The optional flag checks the underlying event blocks since the earliest selected birth against their summaries and digests where available. Older archives may lack the event files. A verified summary alone cannot reconstruct the order of transfers, the exact tick of death or the identity of unsprouted offspring.

Each case gives the lifetime totals at selection and, for survivors, at the endpoint. Each partner row records ticks with any living grip between the two animals, net and gross amounts, and the costs paid by each for washing. First and last grip bound the period and can include gaps. Each child's first admission in the interval can come from a seed that sprouted after that child's death. Only the starting roster determines group membership and prior exposure. The amount of stored energy used for the match is the fraction of the animal's own current capacity.

## The next 3,000 ticks

The same selection at 21,000 in 1341 gave ten cases. This time four survived and two had new offspring. All five children were conceived after selection. Four were alive at 24,000. None had yet produced an admitted child. A single snapshot at 24,000 would miss both successful parents. They had both shifted toward feeding themselves.

| Parent | Net from grips at selection | Light and meals at selection | Light and meals at 24,000 | New children |
| --- | ---: | ---: | ---: | ---: |
| #37689 | 451.67 | 245.31 | 3,392.32 | 3 direct |
| #40899 | 44.88 | 40.81 | 1,157.21 | 1 seed, 1 direct |

Both had washed a net supplier. By 21,000 #37689 had spent 53.66 washing #32784. That neighbor had spent 15.75 washing #37689 and supplied roughly 440 net. These are sums across the two bodies' contacts. They do not show that one transfer paid for another. Meanwhile #32499, with 826.14 net from seven partners, survived but shrank from ten cells to one without a child admitted.

At 24,000 there were 9,630 animals, ten matching the finder. For the first time in these samples, one had received more net than its starting reserve and all its own intake combined. #47618 held just 61.83 out of 1,000. It had arrived by seed 842 ticks earlier, started with about 111, gathered 17.50 and received 281.47 from #47819 and #45207. Follow its actual offspring and survival. A large fraction of its recorded energy came from neighbors, but this alone says little about its prospects.

## When sharing costs a chance to make a seed

Open **Organism → Receiving pollen**. The first two rows compare reserves and elapsed ticks with the minimum needed to accept pollen. Hover over the energy figures for their exact values. Both requirements have to be met when the grain reaches a cell. The parent pays the separate **Cost per seed** only if a seed forms. A seed may never sprout.

The clock resets at birth, direct reproduction or seed formation. Each organism's inherited allocation sets its two minimums. The clock can be ready for pollen before the body can give birth directly. Compatible pollen from another organism still has to reach it. Recordings that lack these observations omit this section.

![At tick 14,995 in two replays, #25181 has 103.17 energy with its supplier and has died in the replay with those pores closed.](images/supply-and-pollen.jpg)

In 24× Archipelago 1341 we replayed the full world from 14,725, one tick before two swimmers first attached. Both carried the same inherited site, `locus/4473/5`. The pair shared ancestor #8585. In one replay we closed only the pores between #23246 and #25181, in both directions, including later encounters. Both animals could still attach, fight, wash and interact with others. Neither washed or struck the other in either replay.

Pollen from #23792 was already drifting. At 14,740 it passed within pickup range of #23246’s sixth cell in both worlds. The compatibility draw passed, no other animal competed for this grain, and both clocks had run 1,019 of the required 652 ticks.

| At the contact check | Ordinary | Pair’s pores closed |
| --- | ---: | ---: |
| Gap to the cell surface, limit 2.2 | 1.858 | 2.096 |
| Energy, minimum 619.59 | 614.16 | 621.61 |
| Cost to make the seed | 289.50 | 289.50 |
| Grain after the check | Still drifting | Formed a seed |

At the end of 14,739 the 7.45 reserve difference came from 7.38 sent to #25181 and about 0.07 from other expenses, mostly swimming. Both had enough to pay the cost. Only one had enough to enter the contact search. That seed sprouted as #27436 at 15,605.

### What became of the pair?

With the pores closed #25181 ran out of energy and died at 14,950. In the ordinary run it received 174.32 energy over 510 attached ticks in two encounters. By 18,000 it had earned 2,352.28 from light and 649.95 from prey since the fork. It also contributed pollen to #30128, which sprouted at 16,734. Both #30128 and the alternative branch’s #27436 died without an admitted child by 18,000.

The supplier survived in both worlds with three offspring admitted in each by 18,000. Two of those children were still alive in the ordinary run and one in the comparison. None had yet reproduced. Missing one pollen encounter therefore did not reduce the supplier’s observed offspring count over this window. This is a single case selected after seeing the ordinary history. Its consequences include later changes to movement, food and other neighbors. It cannot establish how often cooperation pays.

The ordinary 3,275-step replay reproduced all 739,797,503 uncompressed endpoint bytes by digest. Short recordings of both branches matched the independent energy, seed grant and cell counts at 14,725, 14,739 and 14,740. Rewinding to 14,739 restored the precise acceptance readings.
