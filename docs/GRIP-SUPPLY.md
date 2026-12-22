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
