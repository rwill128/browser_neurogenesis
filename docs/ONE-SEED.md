# The cleaner took the smaller share

A swimmer on #9124 removed dye from its parent's mouth. Both animals then ate the same floating seed. Cleaning let the parent take a larger share in this encounter. Even with its extra food, the parent ended the observation with slightly less energy in reserve and one more living cell.

## Find a meal in your own world

In **Ecosystem → One seed, several eaters**, select a living eater. The inspector follows that animal and keeps the other eater's portion beside its own. Select the other row to switch animals. On the seed from #7981 the parent's last bite was at 6,321. The offspring's first came at 6,329. The two ate on different ticks. Other seeds can lose energy to multiple animals on the same tick.

The bar starts from the provision at first bite. Each colored portion counts actual seed energy taken by one animal, including anything immediately stowed for reproduction. Different mouths of one animal add to the same portion. The last segment shows what was left at the last observed bite. The seed may since have sprouted or ruptured. A meal can involve unrelated passersby, with or without a grip. It gives no direct evidence of cooperation.

The view shows up to six recent examples with at least two observed eaters and a bite within the last 600 ticks. It keeps at most 192 candidates with one eater and 48 with several. Only the first eight eaters on a seed get individual rows. The rest go under **Other eaters**. If a record starts partway through, unobserved intake goes under **Earlier bites**. The second seed in our Chrome test had already lost 38.3 energy when observed again. Its two visible eaters then took 16.5 each.

Measurement starts at a live frame. A new observation after loading a save needs two new eaters to qualify. Saving the world preserves the actual reserves and first bite. The short viewer history stays outside the simulation. A recording can include the observations made in its own frames. Older recordings and frames where the optional data did not fit have no such history. A live inspector can retain the last reading after a meal leaves the recent list. Seeking a recording always uses the chosen frame.

## What changed?

We restored 24× Archipelago 1341 at tick 6,000 and followed the [three relatives](BIRTH-FLOW.md) through 6,513. One comparison disabled washing on the pair #6965 and #9124 for that interval. Both runs retained their grips, ability to pass energy and full fluid and body dynamics. On the ordinary trajectory, #9124 spent 4.6725 washing the parent's mouth on 250 ticks. #6965 never washed back during this interval.

Pollen from #8864, released at 6,162, fertilized #7981 at 6,163. Both runs produced a seed with the same parents, release time, fertilization time, coat and 467.01935 initial energy at the first observed bite. Within each replay, the two eaters took successive bites from one physical seed. We tracked the actual object until its final portion disappeared. No part of the seed went to another consumer.

| Measurement | Ordinary | Pair washing off |
| --- | ---: | ---: |
| First bite by #6965, mouth 11 | 6,305 | 6,306 |
| Activity at first bite | 100% | 80.16% |
| First bite, energy | 21.9383 | 17.5866 |
| Parent's portion | 350.2223 | 319.2731 |
| First bite by #9124, mouth 3 | 6,329 | 6,328 |
| Cleaner's portion | 116.7971 | 147.7462 |
| Last bite | 6,335 | 6,335 |
| Parent's cells at 6,513 | 13 | 12 |
| Parent's reserves at 6,513 | 1,122.48 | 1,123.59 |
| Cleaner's reserves at 6,513 | 480.75 | 502.85 |

The parent grew an emitter at 6,344 only on the ordinary trajectory in this comparison. The cost of washing, relief from dye, energy exchange, posture and timing can all affect the result. This comparison changes both the cleaning work and its cost. It does not isolate a specific cause of the extra cell. The two animals also changed position. The 30.9451 difference in portions describes gross food acquired. Subsequent energy use and storage are separate.

## Did the transfer power a third animal?

We followed swimmer 1 on #9037 by cell identity. #6965 supplied #9124 while a chloroplast on #9124 supplied that swimmer. Each intervention acted from the first step after the save. The outside comparison closed exchange between #8473 and #8678, the largest transfer on the first tick involving none of the three animals.

| Intervention | #6965 to #9124 | #9124 to #9037 | Swimmer strokes | Impulse over 64 ticks | Impulse over 513 ticks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary | 89.419 | 62.413 | 261 | 13.092 | 842.113 |
| Close first pair | 0 | 58.543 | 251 | 7.869 | 885.725 |
| Close second pair | 79.891 | 0 | 265 | 12.101 | 975.498 |
| Close both | 0 | 0 | 274 | 4.736 | 943.360 |
| Close outside pair | 89.419 | 62.413 | 261 | 13.092 | 842.113 |
| Stop washing on first pair | 85.098 | 66.102 | 247 | 13.092 | 744.879 |

Impulse sums the magnitudes of accepted motor impulses before integration. It cannot tell us how far the animal moved or whether that motion helped it. Closing the first pair reduced early impulse, but the sign of the difference switched by tick 128. Position and local reserves on #9037 already differed at 6,002, before local power at 6,003 and stroke magnitude at 6,048. The first altered position rules out explaining all the movement by that later change of power. Exchange also takes place after the motor update. Same-tick transfers through distinct cells cannot show an immediate energy relay.

The emitter also appeared when both pairs were closed, even though the parent's portion fell to 289.54. A bigger meal alone is a poor predictor of growth. The original 513 ticks end immediately before the parent's next direct birth. They cannot tell us about later offspring.

## Reproduce from the archive

The full 24× simulation uses adaptive rhythms, rules 168, WebGPU water and three workers. The first command runs six isolated worlds. The second reads those measurements without launching a browser. The last command films the encounter. Repeat it with a fresh filename and `--grip-control unclean` for the comparison.

```sh
node scripts/grip-network-trial.mjs world 6000 9000 513 6965 9124 9037 1 trial
node scripts/grip-network-trial.mjs --report world 9000 1 trial
node scripts/record-basin.mjs --resume world/tick-6000.ngz --camera follow \
  --follow 9124 --partner 6965 --partner-mouth 11 --start 284 --fps 12 \
  --seconds 6 --ticks-per-frame 1 --width 1280 --height 896 --span 68 \
  --out meal.mp4 --metadata meal.json
```

The mouth number refers to the cell at load. The first seed that cell bites during filming gets a marker. Its colored area shrinks as the seed is consumed. Gold and mint indicate the two animals, purple indicates other consumers and the dark segment is the amount remaining at the last bite. The recorder follows the same seed if another animal feeds. Earlier bites before the first marked one fall outside the displayed shares. The recorded amounts are gross, including energy put aside for reproduction. Loose food credits remain separate. A filter can also deliver food, outside these two measurements.

Each run reproduced its earlier per-tick movement, energy, link and recoil measurements after the bite observers were added. The ordinary arm matched every archived transfer and wash amount involving the three subjects during these 513 ticks. The historic transfer file has no independent event digest. Verification checks both checkpoint receipts and the transfer block, including amounts and paid ticks. Both 72-frame films agreed with their corresponding bite histories. The offline test uses `GRIP_MEAL=artifacts/grips429` with the original evidence tree present.
