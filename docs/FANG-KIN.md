# When a fang spares a relative

Checkpoint 473 adds **Spare kin** to feeding fangs in new worlds under rules 192. In **Find an organism → Fangs and defense**, choose **Fang that spares kin** to see carriers or **Spared a relative in the last 60 ticks** to find recent encounters. Inspect an animal to see which cells have the trait. The recent filter counts live fangs that withheld contact against a parent, child or sibling. It excludes self-contact, similar strangers and seeds. The inspector can show the latest recognized contact as well as a recent relative when a more recent fold has obscured that encounter.

## What a fang can recognize

Each organ instruction carries an on/off gene. It can be dormant in a different tissue. Founders draw each instruction with equal odds. Linked repeated sites share a draw and a mutation until they become independent. Reproduction can flip the switch at the effective point mutation rate, 7.5% at the default Tidelands setting. Direct offspring, pollen crosses, growth, regeneration, seeds and save files carry the switch. Existing worlds keep their original rules.

When the first physical obstruction lies in reach, a feeding fang with this switch enabled gives up the stroke against any of the following.

- Its own folded tissue.
- A parent or offspring through either parent, including pollen.
- A sibling sharing at least one parent, including when the same parent played opposite roles in different crosses.
- A close match across eight inherited surface traits. The root mean square difference in hardness, fringe, mucus, toxin, resistance, sensitivity, chemoreception and renewal must be at most 0.08 on their unit scales.

The first three checks are exact. The fourth is a model of surface recognition. A stranger can match and distant relatives can diverge. The threshold is a design choice. It does not measure the fraction of a shared genome. A common founder, lineage name, similar silhouette or same cell type is insufficient on its own.

The recognized surface still screens prey behind it. Withholding occurs after normal collision handling and before cutting a cell, link or filter, lodging a tooth, drawing a meal or triggering a wound response. An existing hold releases. The ordinary costs of building the fang and moving the socket still apply. No energy is refunded. No creature gains an immunity to another attack. Other fangs on the same animal can act differently. The victim can bite back. Fixed thorns, barbs and ordinary mouths keep their previous behavior.

A feeding fang also checks dormant seed parentage and surface traits before taking provision. This works in cold storage without decompressing a body. The seed remains available to a mouth or a less selective fang. A protected contact by itself does not establish that an attack would have drawn blood. The two finder flags cost two bits per animal, rounded up to whole bytes for each flag across the population. Recent encounters are observations and clear on checkpoint reload.

## One young animal

In a private 4× Adaptive Tidelands WebGPU world, seed 2302696150, I selected a parent that had actually fed on its offspring. In an independent repeat I reversed only the response of #135's cell 17 after tick 940. The intervention follows this physical fang until it is lost. It leaves every blueprint and the child's own responses intact.

Both copies agreed on the fang position and #184's energy through tick 984. At tick 985 the original fang took 14.45 energy and the other copy withheld. By tick 1,299 the original had taken 236.54. The switched fang had taken zero and withheld on 63 contact ticks. Both young animals still had 12 cells. #184 had 654.86 energy in the original and 928.52 in the other copy. The difference includes subsequent movements, meals and expenditures.

Separate WebGPU replays followed these individuals to tick 4,800. Both parent and offspring survived in both copies. The original #184 had children at ticks 1,934 and 3,661. The protected #184 had one at tick 2,749. All three children were alive at the end of their respective runs. #135 had one more child in each run. The switch prevented a real loss without establishing any reproductive advantage.

## Twelve population runs

The four treatments ran to tick 7,200 on seeds 1321, 4093 and 2302696150 in full 4× Adaptive Tidelands CPU worlds. All began with the same gene distributions. Only the inherited treatment expressed each gene as written. Controls changed expression across the population while leaving inheritance intact.

| Treatment | Births | Living | Energy from immediate family | Other surface matches | All other victims | Self-inflicted fang losses | Repeat feeders |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All off | 679 | 487 | 3,345 | 1,371 | 3,812 | 26,232 | 12 |
| All on, except self | 673 | 493 | 0 | 0 | 2,723 | 25,831 | 3 |
| All on | 677 | 480 | 0 | 0 | 2,606 | 0 | 2 |
| Inherited | 653 | 447 | 2,067 | 1,153 | 1,144 | 12,524 | 2 |

Each row sums three independent worlds. Gross receipts from other living animals exclude seeds. Immediate family comprises parents, offspring and siblings. The similar category excludes those relatives. Self-inflicted losses count energy removed by one's own feeding fangs. All twelve runs recorded zero physics removals.

With the response disabled, 39.2% of prey energy came from immediate relatives. With inheritance, fangs withheld against 18 distinct directed pairs of immediate relatives, including six parent-to-child pairs. Other teeth continued to harm relatives. Energy taken from offspring alone was 641 in the inherited treatment and 583 with all recognition off. The populations diverged and encountered different potential victims. These raw totals cannot establish a per-encounter effect.

Repeat feeders took energy from two or more distinct victims outside the immediate family, including similar victims. In the inherited treatment one repeat feeder had a child that fed outside its immediate family, compared with four in the disabled treatment. The fraction of live feeding fangs with the switch enabled went from 251/463 across the founders to 136/333 at the end. The final shares varied by world, 18/44, 62/96 and 56/193. Changes in ancestry, development, tissue loss and survival can all shift that ratio. These trials show a functioning choice and a cost in forgone meals. They do not establish selection for cooperation or more effective hunting.

## Reproduction

The individual replay and film require Chrome with WebGPU and playwright-core. The recorder also uses ffmpeg. Run the browser jobs sequentially.

```sh
for seed in 1321 4093 2302696150
do
  for arm in off family on normal
  do
    node scripts/survey-kin.mjs "$seed" 7200 "$arm" > "$seed-$arm.jsonl"
  done
done
node scripts/replay-kin.mjs 2302696150 135 184 17 940 4800 > long.jsonl
record_encounter() {
  name="$1"
  shift
  node scripts/record-basin.mjs --seed 2302696150 --scale 4 --habitat tidelands \
    --rules 192 --controller adaptive --camera fixed --x 2037 --y 1527 \
    --kin-pair 135,184 --kin-cell 17 --start 940 --seconds 12 --fps 30 \
    --ticks-per-frame 1 --span 114 --width 960 --height 896 \
    --out "$name.mp4" --metadata "$name.json" "$@"
}
record_encounter off
record_encounter on --flip-kin
ffmpeg -i off.mp4 -i on.mp4 -filter_complex '[0:v][1:v]hstack=inputs=2' \
  -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags faststart family.mp4
```
