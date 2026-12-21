# When a bite silences a cell

This encounter used rules 150. Saved worlds retain their original rules. [New worlds also charge cells directly for their work](LOCAL-ENERGY.md) and measure power against each cell’s own storage capacity.

Follow the upper red tooth on the purple animal. Both its teeth are out at tick 431. At 445 the upper one is empty. At 491 it can extend again. The lower tooth kept working.

![Three frames from the same encounter showing the upper fang disappear and return](images/fang-recovery-26.jpg)

In this 8× Archipelago, seed 1321, #236 drained cell 3 of #26 at tick 444. The cell had zero power for the next 16 ticks. Some power returned at 461. The same animal still had 11 cells. The fang stayed attached the entire time.

In Natural view, look for a closing colored center and a pale horizontal line when the cell loses all power. Pause and open **Organism → Local power** in this replay to see which cells are affected. The display gives the supply available for the next action. Dye can inhibit it further.

## Does it change a fight?

![Two synchronized cameras at tick 159. The circled jet at the end of the purple animal is silent on the left and discharging on the right.](images/jet-159.jpg)

In a 4× Archipelago, seed 1321, #113 drained 15.86 energy from the jet at the end of #82 at tick 130. In the left run the jet fell silent, began to recover, then took another hit. On the right, the same jet continued to push water. Watch how the two bodies turn around each other. Both versions stayed close to the attacker.

The [paired replay](../scripts/replay-tissue-power.mjs) checks that the initial payment and the victim's energy, positions, cell types and reserves agree exactly. In the control only, the struck cell can keep working regardless of local reserves after that payment. It still loses energy, pays for its effort and interacts with moving water. The dark center in the control still shows depletion. The ring follows the same cell in both runs. All controls are confined to the research script.

| Cell and world | First hit | Ticks at zero power over next 60 | Energy lost to subsequent bites | Loss with cell kept powered | Distance between final body centers |
| --- | ---: | ---: | ---: | ---: | ---: |
| Jet 6 on #82, 4× 1321 | 130 | 53 | 22.77 | 6.07 | 9.68 |
| Swimmer 3 on #409, 8× 1322 | 157 | 7 | 0 | 0 | 0.73 |
| Fang 3 on #26, 8× 1321 | 444 | 16 | 6.69 | 6.69 | 0.71 |

The jet discharged on 0 of the next 60 ticks with local limits and 58 in the control. The swimmer discharged on 41 and 48 ticks respectively. The fang took no energy from another animal in either version. These encounters were chosen because the cell failed. They show how a local injury can change the rest of an exchange. They give no estimate of how often disabling an organ helps an attacker or whether any animal aimed for one.

## How it works

- Power comes from [the existing reserve](../sim-server/public/full-sim/js/engine/circulation.mjs) in each cell. The opening supply governs the entire tick, including both sides of simultaneous bites. Ordinary circulation moves energy through the actual joints. Long and highly branched paths can take longer to refill. No injury timer or additional energy pool is saved.
- In a mesh, compare the cell to the fullest living cell. At or below 20% it has zero power. It reaches full power at 70%, with a smooth transition in between. These are initial tuning choices. An early version used a minimum reference even in meshes and caused delayed whole-body failures during ordinary hunger. Equally supplied cells with positive reserves now stay functional. A single cell has no neighbor, so it uses 2% and 7% of its capacity as the two thresholds. A lone cell that can no longer harvest energy may never recover.
- A silent fang cannot engage or wear down armor. Mouths stop taking food. Both stop processing compatible seeds. Light collection, force from attractors and repulsors, dye discharge, swimming, jet recoil, muscle tension and active repair depend on local supply. A fully drained gripper lets go and requires a new close command. Existing shell, mass, contact, drift and passive springs remain.
- Eyes, chemical receptors and food sensing weaken locally. The food trace keeps the supply at sampling time so a refill alone cannot mimic a fresh food gradient. Neurons lose influence on commands and learning. When the entire adaptive circuit falls silent, inherited rhythms can continue. A silent neural core cancels its held commands. Memory and learned weights survive the interruption. A full outage clears pending learning credit.

## How often did this happen?

The [audit](../scripts/audit-tissue-power.mjs) followed cells that actually surrendered energy in Archipelago with Adaptive rhythms, WebGPU and three helpers. Each run stopped at tick 2,400. The 4× worlds used seeds 1321–1330, the 8× worlds seeds 1321 and 1322. An episode starts at zero power and ends at the first positive reading or when the cell disappears. One cell can have several episodes. Later depletion can have other causes.

Across 4,300 observed strikes with room to feed, 1,709 transferred energy. Of the cells that paid, 70 experienced at least one shutdown. Of 101 episodes, 100 ended with some power restored. The remaining episode ended when a neuron on #233 was lost. The audit groups shedding and death together. In 384 motor observations with a command above 0.01 and no local power, none discharged water.

The 70 cells included 17 chloroplasts, 13 swimmers, 9 neurons, 8 jets, 7 mouths, 6 eyes, 5 emitters, 3 fangs and 2 repulsors. Attractor loss is covered by a controlled test only. All three fangs resumed function. None made a subsequent paid bite in the observed window. In a [matched contact test](../node-harness/tests/tissuePower.test.mjs), a depleted fang could neither strip coating nor withdraw energy. After circulation replenished it, the same pose produced the same cut and payment as a fully supplied fang.

A short 8× viewer check using WebGPU without helpers at the 4× speed setting gave 72.8 and 81.4 ticks/s for checkpoint 362, 76.4 and 77.3 here. Each sample covered at least 240 ticks with the camera still. This check covers startup performance only. Longer runs should compare survival, repair and subsequent feeding across body sizes and limb lengths, especially for single cells and isolated tips.

## Reproduce

Use Chrome with hardware WebGPU and Playwright. The jet film also requires FFmpeg on PATH or FFMPEG_PATH pointing to the binary. It plays at 12 ticks per second.

```sh
node scripts/replay-tissue-power.mjs jet --film
node scripts/replay-tissue-power.mjs swimmer
node scripts/replay-tissue-power.mjs fang
node scripts/audit-tissue-power.mjs 8 1321 2400
node scripts/record-basin.mjs --rules 150 --scale 8 --seed 1321 --habitat archipelago \
  --controller adaptive --bites --camera follow --follow 26 --span 60 \
  --start 379 --seconds 6 --ticks-per-frame 1 --fps 24 --width 1280 --height 800 \
  --out artifacts/power363/fang.mp4 --metadata artifacts/power363/fang.json
```

The paired movie is written to `artifacts/power363/jet.mp4`. The reference images above come from the recordings. Different GPU solvers can produce different encounters.
