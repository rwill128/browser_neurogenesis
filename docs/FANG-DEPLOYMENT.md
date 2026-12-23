# Why the three-cell colonies escaped predation

## What was present

In the [overnight Tidelands world](OVERNIGHT-DIVERSITY.md), the 0.17% figure is the share of gross food, light and prey receipts over ticks 522,825–524,625. A transfer between creatures recycles energy. A successful bite can leave the victim alive. The following census uses the save at tick 524,628, rules 187, 4× Adaptive rhythms, seed 2302696150.

- Of 3,903 residents, 2,402 inherited three cells with at least two chloroplasts. This definition follows the inherited plan even after growth or injury. At least one live chloroplast had zero shell in 1,917 of these bodies.
- Only 153 had a feeding fang at census. Of those, 27 had ever gained energy from another animal. Fixed thorns cannot feed. Of the 62 residents that **inherited** two chloroplasts and a feeding fang, just two had ever drawn prey energy.
- Twelve of the 153 had a jet or swimmer and two had an eye tuned to other creatures. Only #136083 had both. It grew the eye and jet beyond its three-cell plan. In the next 1,200 ticks it made no contact with prey and its fang was fully retracted at all 150 samples. Drifting, gripping, muscle contractions and walking remain possible without a jet or swimmer. These counts measure available organs, not pursuit.
- Of 172 feeding fangs, 123 were fully withdrawn. Only 20 were even close enough to touch a green body at maximum reach, ignoring support, angle and intervening tissue. Thirteen of those 20 were fully retracted. The proximity test wraps at both edges and excludes the owner's cells.
- Of 142 carriers with neither eyes nor active neural modulation, 118 could never issue a positive extension command in free space with their current genes. Even allowing their most favorable contact state at peak rhythm, 37 could never open any feeding fang. None of the 37 had ever drawn prey energy. Setting the steady drive term to zero in this calculation leaves four. This is a motor bound. Local power, sampling times, geometry and recoil can still prevent an actual bite.

## What happened when prey came close

Three private WebGPU continuations with the three ordinary parallel helpers ran from that same save through tick 525,828. One used the original rules. A second removed only the steady movement term from the feeding fang command. A third replaced that term with a constant in [−1, 1] drawn per organ identity. These are short interventions in an already evolved population. The third arm does not convert a save or simulate a lineage evolving the new gene.

| Result in 1,200 ticks | Original | Steady term zero | Independent draws |
| --- | ---: | ---: | ---: |
| Individuals that fed through fangs | 8 | 16 | 15 |
| Individuals that fed on green bodies | 2 | 6 | 5 |
| Individuals that fed on multiple victims | 1 | 2 | 2 |
| Energy drawn from green bodies | 138 | 322 | 240 |
| Energy drawn from all prey | 545 | 889 | 966 |
| Energy lost to own feeding fangs | 90 | 294 | 481 |
| Share of gross intake from prey | 0.064% | 0.105% | 0.114% |
| Living at the end | 3,790 | 3,787 | 3,789 |

The unchanged run logged 79 paid impacts on green bodies. Of 138.08 energy taken from them, #134481 alone took 137.04 from #137418. At tick 525,032 a single hit on a chloroplast transferred 37.80. The attacker had lived 3,367 ticks without feeding on prey at the save. It had no eye, and only its positive touch response could overcome its resting withdrawal. Counting every impact as a separate hunt would badly misrepresent what happened.

Self-injury here counts direct energy lost to one's own feeding fangs. It excludes damage to links, physiological costs of repair, pressure, and lost future feeding. The table sums across animals that died as well as survivors. It does not measure individual net fitness.

## Did a newborn exploit the colonies?

The original run continued through tick 527,328. Of the 777 births during its first 900 ticks, 41 inherited a feeding fang. Within each animal's first 1,800 ticks or before death, five of those 41 touched a foreign cell with a fang, three gained energy, and just one fed on a green body. Seventeen of the 41 survived to age 1,800 and five were credited with a child. The study counts admitted offspring through either parent, including germination after a parent's death. A hit to a joint, filter, or the attacker's own body does not count as touching a foreign cell.

Of the 415 newborns carrying a three-cell green plan, 16 inherited a feeding fang. Nine of those 16 survived to age 1,800 and two had offspring. One took 0.61 from prey, and none drew from another green body. The other 399 green newborns produced 270 survivors and 45 parents by the same age. There were too few successful bites to infer a reproductive advantage.

The exception was #137667. Its parent #134019 had inherited a mouth, fang and two chloroplasts, and at the save had gained 807 from light, 374 from food and 84 from prey. The five-cell offspring first drew energy at age 1,331. It took 182.60 from #137204 and #137571 by age 1,800, had one child, and had taken 258.18 by tick 527,328. Neither victim was an immediate relative. The youngster had no recorded energy loss to its own fangs. Over the full 2,700 ticks the prey share for the whole world was 0.117%. This was the only green feeder to draw from multiple animals.

In the recording, cell 3 of #137667 lodged in #137204 at tick 526,157. A child was born 108 ticks later. The same fang drew 38.01 from #137571 at tick 526,452. By tick 526,796 a different cell of that victim blocked it. The mouths, chloroplasts and fangs remained together as the bodies shifted. This looks like opportunistic feeding. The proximity of a birth to a bite does not show that it depended on that bite.

## What the next generation inherited

Another continuation tracked #137667 and every descendant admitted during 4,200 ticks. The animal's child #138866 inherited the same tissue sequence of chloroplast, mouth, fang, chloroplast, fang. Both obtained energy from two different victims. The child fed on #138293 and #137756, neither of which had the three-cell green plan. Neither attacker had a recorded self-inflicted fang loss. Their direct receipts differed sharply.

| Individual | Age at death | Light at age 1,200 | Food at age 1,200 | Prey at age 1,200 | Last live prey receipts | Last live gross receipts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| #137667 | 3,163 | 219.89 | 86.01 | 0 | 274.78 | 751.28 |
| #138866 | 1,426 | 18.57 | 24.90 | 24.64 | 24.64 | 68.45 |

Both got about 36% of gross receipts from prey at the last live reading, despite an elevenfold difference in total intake. The child fed earlier and died younger. The parent was already 1,626 ticks old when it first fed on its second victim. No grandchild had appeared by tick 528,828. This one family illustrates why a diet percentage alone cannot establish a viable hunting strategy. Compare absolute intake, costs, survival, number of victims and descendants. A change in light receipts does not by itself distinguish crowding, location, tissue damage or climate.

## What changed in rules 190

Under Adaptive or Genetic rhythms the same constant that restrained a jet could keep every fang closed. A fang now inherits its own signed extension bias in place of that constant. It still receives the oscillator, sight, local touch and any learned modulation. In neural worlds the bias shifts the sampled command. The command is clamped between closed and fully extended. An unpowered socket may fail to reach it.

Each organ site carries the gene even while expressing another tissue. Repeated organs share this setting, with separate local exceptions. Mutation, inheritance through either parent, growth and repair preserve the distinction between an inherited bias and a live socket position. The Organism panel shows both under **Fang mechanics** or **Fangs and thorns**. Existing saves retain their rules. Reach, pressure, armor, self-injury, sunlight and the amount of energy per bite are unchanged.

## Do new populations specialize?

Six fresh 4× Adaptive Tidelands runs used the ordinary CPU solver for 7,200 ticks. Each seed started once per rule set. All six recorded zero physics removals. The two versions diverge after the first change in activity.

| Seed | Rules | Gross prey share | Energy from prey | Lost to own fangs | Fed on at least two victims outside immediate family |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 189 | 0.157% | 922 | 1,698 | 1 |
| 1321 | 190 | 0.043% | 275 | 1,979 | 1 |
| 4093 | 189 | 0.191% | 1,298 | 13,227 | 2 |
| 4093 | 190 | 0.269% | 1,992 | 5,386 | 1 |
| 2302696150 | 189 | 0.967% | 12,371 | 22,222 | 17 |
| 2302696150 | 190 | 0.646% | 7,749 | 17,258 | 5 |

The last column excludes parent, child and shared parent, including pollen donors. The other columns include every transfer. Of 898 births with 1,800 ticks of follow-up available, 316 inherited a feeding fang. Only one offspring, under rules 189, took more from prey than light and food combined in its first 600 ticks. None did so for two adjacent 600-tick intervals in their first 1,800 ticks. These young worlds provided no measured prey income from the three-cell green plans. They test early specialization, not control of mature colonies.

## Does pressing on a folded limb explain the losses?

In three additional runs under rules 190, an observer withheld active socket pressure only where the owner's body was the first obstruction. Passive impacts could still injure it and the limb still blocked the tooth. Only seed 1321 showed a substantial rise in prey share, to 0.196% from 0.043%. For 4093 and 2302696150, shares were 0.260% and 0.645%. This intervention stayed in the study.

In seed 2302696150, #184 took 239.38 and 182.03 from prey in its second and third 600-tick intervals. All of that came from one victim outside its immediate family. It was dead by tick 3,600 and had no recorded child by tick 7,200. Even two consecutive intervals dominated by prey can represent a single prolonged encounter.

## Verification

The Node suite passed 4,238 tests with 44 skipped. In a separate browser running the normal 4× Tidelands page with three workers, #6 had a matching +0.33 bias on two mirrored fangs. Their actual extensions differed. The inherited trait is visible only in selected details and adds no per-frame field to the population geometry.

Three interleaved CPU runs per version measured 500 steps after 200 warmup steps in seed 1321. Mean wall times for individual runs ranged from 18.4 to 20.4 ms per tick with rules 189 and from 18.6 to 21.2 ms with rules 190. The population averaged about 131 bodies and 1,606 cells. Other experiments shared the machine. These timings only check for a large regression at this size.

## Reproduce

Run the read-only census and the three replay arms on a local checkpoint. The replay driver needs Chrome with WebGPU and playwright-core. The first 1,200 ticks of the longer run supply the original comparison. Each line reports cumulative data.

```sh
node scripts/fang-readiness.mjs "$WORLD"
node scripts/audit-predation.mjs "$WORLD" saved 2700 > saved.jsonl
node scripts/audit-predation.mjs "$WORLD" saved 4200 137667 > family.jsonl
node scripts/audit-predation.mjs "$WORLD" neutral 1200 > neutral.jsonl
node scripts/audit-predation.mjs "$WORLD" local 1200 > local.jsonl
node scripts/record-basin.mjs --resume "$WORLD" --camera follow --follow 137667 --bites \
  --start 1451 --seconds 11 --fps 24 --ticks-per-frame 3 --span 48 \
  --width 1152 --height 768 --out encounters.mp4 --metadata encounters.json
for seed in 1321 4093 2302696150
do
  for rules in 189 190
  do
    node scripts/survey-predator-lines.mjs "$seed" "$rules" 7200 > "$seed-$rules.jsonl"
  done
  node scripts/survey-predator-lines.mjs "$seed" 190 7200 no-self-pressure > "$seed-pressure.jsonl"
done
```
