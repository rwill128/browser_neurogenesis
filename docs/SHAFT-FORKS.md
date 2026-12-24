# When a branch forks again

**Checkpoint 487 · Rules 201**

New worlds can evolve side branches partway along existing shafts. A later offspring can subdivide an offshoot in turn. The change can occur once or repeat across matching arms and mirrored limbs. Earlier worlds keep their own rules.

## A fork on a fork in Tidelands

![Three generations alive at the same tick. The single green side branch in the middle has become a pair of blue jets on the right.](shaft-jets.svg)

Seed 42, tick 9,648. The first animal, #318, has a connection between two chloroplasts. Its child #381 interrupted that connection with another chloroplast and sent a new branch out to the right. #453 inherited the junction and split the **new side branch**. Its original tip changed from chloroplast to jet and its new tip was also a jet. All three relatives were alive at the same time.

In the recorded plan, using zero-based indices, #318's 8–5 became 8–10–5 with 10–11 on #381. In #453, 10–11 became 10–12–11 with 12–13. The original tip still carried the inherited identity `locus/381/11`. From the birth save until #453 disappeared at tick 11,028, the original and new jets produced 790 and 685 measured recoil impulses respectively. Both forks stayed intact. It had no recorded offspring. Movement and a benefit to reproduction are separate questions.

## Six arms with new mouths

![The same six junctions in generations 4, 8 and 9. Six original tips turn into mouths followed by six of the side tips.](shaft-lineage.svg)

Seed 17. A fourth-generation animal, #253, acquired six new junctions, each with two side branches. Each arm now had three thorns. Its two children inherited all six junctions. The longest observed direct line retaining all six went through #304, #410, #456, #525, #573 and #634. At generation eight, #525 had mouths at the six original tips. In #573 one group of six side thorns also became mouths. #634 inherited them and had another mouth.

On a continuation from tick 3,474 the six new side mouths on #573 **all took in food**. They received 631.11 of 1,546.59 units of particle intake across its twelve inherited mouth cells. These totals include plankton and remains. They exclude sunlight, link uptake, seed feeding and growth after birth. The hooks record material taken, which includes any portion packed for offspring. The same six sites in #634 received 222.69 units. The last observed member of the direct line retaining all six junctions died at tick 12,889. Dormant seeds and other lines could still carry some of the material.

## What to look for in the viewer

In **Ecosystem → Find an organism → Body plan**, choose **Forked shaft** for a living junction, **Repeated forks** for at least two surviving copies of one instruction, or **Nested forks** for a branch that itself branches. Choose **Follow** and compare the mint rings in the inherited and living diagrams. A surviving pivot alone does not count. It must have two connections along the shaft and at least one lateral. Nested forks require an actual connected path between intact junctions. A side branch with two tips is still one level. An older arm that already has two end tips can split either shaft.

![Six new body plans recorded in four-times-scale Tidelands worlds.](shaft-examples.svg)

## How the change works

* Mutation occurs at conception on the offspring's private rest mesh. The point-addition draw can offer a split after the existing addition and repeated-bud opportunities. An upper interval of width 0.7 times the inherited addition chance is eligible. The probability depends on the parent's genes and world mutation control. At zero mutation there are no fork draws.
* Sample one real link, weighting by squared exposed length. No tissue is preferred. A proposal requests matching copies 80% of the time, where there are any, and both sides 24% of the time. Correspondence comes from the inherited positions of the two ends, including the extra tips of older forks. A reflection reverses the local angle.
* Each proposal chooses a position along the shaft (32–68%), a signed angle, lateral reach and possible sideways bend. The rest mesh carries the resulting dimensions into later generations. Ordinary joint, scaling, tissue, pruning and organ mutations can change it. The original tip keeps its identity. A new tip starts as a copy or, in 24% of proposals, draws another organ type from the habitat's existing pool. Two sides have separate tissue instructions. Repeated rows can later diverge or reconnect through ordinary organ mutations.
* A pivot and its new tips receive mass and disk area taken from the endpoints. A shared donor divides its contribution among participating shafts. Straight subdivisions retain the original rest length and scale stiffness and damping inversely with length, subject to the normal material bounds. The two sections and lateral springs inherit real surface and muscle genes. They pay ordinary costs, can conduct energy, bend, strike or break. New cells receive separate control identities.
* Site addresses are independent of array indices, organ types and the original seven radial positions. A marker on a nested junction identifies the branch on which it formed. Splitting another part of that same branch creates a sibling junction. Opening a side branch on the sibling gives another level. A rejected proposal leaves the mesh untouched. Failures include insufficient material, blocked geometry or exceeding 48 cells. There is no separate recursion cap.

## Controlled fivefold geometry

![The 16-cell reference shape after three selected rounds of subdivision.](shaft-star.svg)

The controlled test uses a constructed 16-cell shape close to the reference, with generous donor mass and radii. It chooses the site and turn for each round. Three rounds of one-sided subdivision made 26, 36 and 46 cells, keeping the total mass fixed. These are rest shapes. No fully repeated three-level animal appeared in the open survey.

## Eight unassisted worlds

4× Tidelands, 176 founders each, adaptive rhythms, WebGPU, parallel flow and two drift workers. Fresh worlds ran with their default controls. Every admitted birth was checked. An initial group of four ran for 18,000 ticks each. Four additional worlds ran for 12,000 ticks each to look for rare nested forks. The latter group includes the only such birth.

| Seed | Ticks | Births | New splits | Repeated | Nested | Passed on | All carriers | Ticks/s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1321 | 18,000 | 1,066 | 24 | 12 | 0 | 12 | 53 | 44.7 |
| 1322 | 18,000 | 1,664 | 19 | 8 | 0 | 6 | 58 | 37.3 |
| 17 | 18,000 | 1,593 | 27 | 6 | 0 | 12 | 164 | 32.5 |
| 502223776 | 18,000 | 919 | 4 | 1 | 0 | 2 | 27 | 59.2 |
| 1323 | 12,000 | 216 | 5 | 2 | 0 | 1 | 8 | 130.8 |
| 1324 | 12,000 | 361 | 5 | 2 | 0 | 0 | 5 | 106.5 |
| 23 | 12,000 | 579 | 6 | 1 | 0 | 1 | 7 | 64.5 |
| 42 | 12,000 | 392 | 9 | 6 | 1 | 5 | 28 | 101.4 |
| **Total** | **120,000** | **6,790** | **99** | **38** | **1** | **39** | **350** | |

Each split event counts once regardless of its number of copies. Eleven grew branches on both sides. A carrier includes any birth with at least one intact fork in the plan, inherited or newly formed. All 350 expressed at least one. Of 130 still living at the end of their runs, 115 retained a live fork. No animals were removed for unstable physics. Throughput includes observation during concurrent runs on this Mac, with different population histories. It is unsuitable for comparing engine speed between versions.

Of 99 animals born with new forks, 40 had offspring and 39 transmitted at least one new junction to a direct child before observation ended. Of the 84 with at least 1,200 ticks of follow-up, 72 survived to that age. Related animals share ancestry and local ecology. These observations cannot isolate a selective advantage. A useful next test is to replay the same animals with uptake or propulsion interrupted only at the new tips and measure travel, intake and subsequent births.

## Reproducing the observations

Run from the repository root with the project's Playwright dependency, Chrome and hardware WebGPU available. Each survey expects a fresh output directory. The optional saves capture the first single, repeated and nested examples encountered. A replay may diverge across hardware or browser versions. Verify the IDs, tick and parentage against the new survey before comparing.

```sh
out=artifacts/shaft-survey
mkdir -p "$out"
for seed in 17 1321 1322 502223776 23 42 1323 1324
do
  ticks=18000
  case "$seed" in 23|42|1323|1324) ticks=12000 ;; esac
  FORK_SAVES=1 node scripts/survey-shaft-forks.mjs "$out/seed$seed" "$seed" "$ticks"
done
FORK_LINE=17/253 FORK_EXAMPLES=17/253,17/525,17/573 FORK_ATLAS="$out/line.svg" \
  node scripts/report-shaft-forks.mjs "$out"/seed*
FORK_ATLAS="$out/nested.svg" node scripts/report-shaft-forks.mjs "$out/seed42/9648.ngz" 318 381 453
node scripts/trace-fork-use.mjs "$out/seed42/9648.ngz" 12000 0 381 453
FORK_SAVE="$out/mouths.ngz" node scripts/trace-fork-use.mjs "$out/seed17/3474.ngz" 11500 8327 525 573 634
node scripts/record-basin.mjs --resume "$out/seed42/9648.ngz" --camera follow --follow 453 --span 57 --out "$out/jets.mp4"
node scripts/illustrate-shaft-star.mjs
node --test node-harness/tests/shaftFork*.test.mjs
```
