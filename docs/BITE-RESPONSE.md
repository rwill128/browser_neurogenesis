# How much did one bite signal change the next movement?

**A jet that had just been bitten turned its command by 2.08° when we removed one reading of pressure direction.** This was the largest change in the first propulsion command across 81 paired replays. No other first propulsion command changed by more than 0.001 on a scale where full effort has length one. No replay changed the number of later payments between the original attacker and defender, or the subject’s survival over 120 ticks.

[Play the two encounters](bite-response-435.html). Switch between the struck jet and the swimmer. **Close-up** follows the contact. **Paths** keeps the camera fixed. Both movies use actual whole-world replays.

## Try this in a world

Choose **Ecosystem → Find an organism → Movement and contact → Motor test after a bite**. Pause and follow a match. The gold mark identifies the cell that sent the reading. The mint ring identifies a jet or swimmer. These can be the same cell.

![The inspector shows the same swimmer at 34.4% effort and 19.0% with its pressure direction muted](images/bite-command-435.jpg)

The two dials show requests for a push on the body. For a jet this points opposite its exhaust. The second calculation keeps the physical contact, energy transfer, pressure magnitude, memory, training and random draw. It removes just the direction of pressure from the contacted cell, or just the intake signal from the attacking fang. Each test starts from the original state. There is no neural input for tip width, friction, the other animal’s identity or an attack category. [See how the physics uses width and motion](FANG-LOADS.md).

The outer ring is full effort. **Command difference** measures the distance between the two arrow tips divided by that radius. Opposite full pushes would score 200%. **Actual impulse** is the magnitude of the impulse the selected motor delivered to the body, in mass times world units per second, after water limits and before integration. Only the original command runs. The second dial predicts one command. It cannot predict a later movement or survival.

The [live observer](../sim-server/public/observatory/biteCommands.mjs) keeps the largest change per animal in the last 60 ticks. It covers loaded bites in the exchange ledger, including blocked hits and bare tissue. It requires a nonzero signal at the surviving cell and a fresh motor sample on the very next tick. Choosing rest counts. Continuing a held command does not. Other contacts at that cell can contribute to the same signal. Later bites count subsequent ledger entries from the original attacker to the original target, excluding all hits on the opening tick. A new hit can replace **Last bite on coating** while leaving the earlier motor comparison visible. Observations begin with the first displayed or recorded frame. New recordings can retain them across skipped frames. A save resumes with a new observation window.

This finder deliberately shows the largest difference. The study below instead enrolled the first eligible strike for each animal in each role and ran the whole world forward twice. It includes missing and zero signals and waits for the first new command when the motor is busy.

## The struck jet

In 8× Archipelago 9241 at tick 2,439, fang 6 of #746 hit jet 12 of #435. The coating under the tooth fell from 0.05983 to zero. The rest of the surface retained enough material for a whole-cell mean of 0.05199. That hit transferred 5.4543 energy.

At tick 2,440 the struck jet reported pressure 0.21174 and direction components (0.17439, 0.12009). With the measured direction the brain requested 99.974% effort at 0.40568 radians of exhaust direction. With those two components zeroed once, it requested 99.977% at 0.36939 radians. Exploration draws were identical. These are commands. The body’s turn also depends on the other cells, fluid and contacts.

In each world #746 made another 18 fang contacts on #435 and received seven more payments. Those totaled 6.2364 with ordinary sensing and 6.1666 with the reading removed. #435 ended at 15.7523 and 15.7796 reserve respectively. This example shows a response, with no demonstrated advantage.

## A second hit on the same animal

The attacker was #435’s own offspring. At tick 2,480 the same fang reached swimmer 13. This was a follow-up selected after reviewing the encounters, outside the 81 first-strike comparisons. We began again from the ordinary history, leaving the earlier jet's signal intact. Muting only the swimmer's pressure direction on tick 2,481 changed its command from 34.42% to 19.02% effort. Its measured impulse fell from 3.337 to 1.898. Over the remainder of #435's life, the two positions of the swimmer diverged by about 0.8 world units at most, less than half its radius. #746 received no further payment from #435. In both worlds #435 reached zero energy at tick 2,581.

The inspector reproduced both command comparisons. In the separate [joint study](JOINT-STRAIN.md), the amount of spring stretch by itself also gave little reason to infer that a cell had just been struck.

## Who entered the experiment?

The [replay](../scripts/replay-bite-response.mjs) followed three rules 136 worlds from tick 2,400. During ticks 2,401–2,880 we enrolled each eligible animal at its first loaded strike in each role, in solver order. An animal needed a recurrent controller with outputs and a living jet or swimmer. We included hits that yielded no food and encounters already underway. Eight of 1,156 loaded strikes lacked an eligible attacker. Each had an eligible defender. First encounters yielded 55 role observations from 46 animals and 30 strikes.

| Seed | Loaded strikes | Attackers | Defenders | First attacker hits that paid |
| --- | ---: | ---: | ---: | ---: |
| 4621 | 92 | 4 | 3 | 0 |
| 7529 | 582 | 9 | 11 | 4 |
| 9241 | 482 | 13 | 15 | 2 |

Each branch changed **one observation on the very next tick**, in one animal. The direction control zeroed only the contacted cell’s two pressure components. The separate intake control zeroed only the attacking fang’s uptake reading. Both kept the impact, energy, contact flag and scalar pressure. A cell can sense several sources at once. The intervention removes that cell’s combined reading. The rest of the world, including subsequent sensing and learning, continued normally.

We checked the opening checkpoint, strike, both impact poses and reserves, the original neural input vector and the first sampled motor noise. Each later draw was also checked against its own world seed, age, animal and motor identity. The first fresh propulsion sample matched in time, actuator and standardized draws in every comparison. Only 17 of 26 attackers and 22 of 29 defenders sampled propulsion immediately on the intervention tick.

## Results over 120 ticks

| Signal removed | Changed input | Changed first propulsion vector | Largest change | Later pair contacts | Later pair payments | Survivors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Attacker direction | 26/26 | 9/26 | 0.0000203 | 25/26 | 7/26 | 25/26 |
| Defender direction | 28/29 | 12/29 | 0.03628 | 28/29 | 9/29 | 28/29 |
| Attacker intake | 6/26 | 1/26 | 0.000224 | 25/26 | 7/26 | 25/26 |

We took the largest Euclidean change among newly sampled jet and swimmer effort vectors on the first such tick. Idle effort gives a zero vector at any angle. Exact changes include tiny numerical differences. The final three columns count subjects with at least one later contact, payment or survival, respectively, and agree in both branches. Contacts include uninterrupted overlap and renewed encounters. Payments count the original direction of transfer and exclude the opening hit. Twenty first fangs had no uptake and one struck eye had no pressure-direction channels. All 21 inactive controls matched every recorded outcome.

The largest difference in ending reserves came from **growth**. In seed 9241, #772 struck #41 at tick 2,572. Both swimmers rested on the next pass. The pair transferred no energy. At tick 2,658 ordinary #772 paid 109.08 for six planned cells, while the altered branch paid 72.72 for four. Both began with the same developing jet, with five versus three cells pending. By tick 2,692, reserves differed by 36.41. A higher balance alone would be misleading evidence of better feeding. This downstream difference cannot tell us which later movement or placement decision caused it.

These were short, overlapping windows in three worlds. The two roles can describe the same strike. Each fork changes one animal in isolation, so totals across forks are descriptive and cannot represent a joint treatment. Six informative intake tests leave substantial uncertainty about the response to a paid bite.

## Cost and fidelity

Six alternating pairs of 8× Archipelago openings used seed 4093, rules 136, native WebGPU, 60 warmup ticks, 240 timed ticks and one display packet per three ticks. Median throughput went from 41.63 to 41.46 ticks/s. Median packet time went from 7.36 to 7.45 ms. All 12 ending digests agreed. This measures an opening population without browser rendering. A separate recording of seed 9241 saved 17 frames between ticks 2,438 and 2,581. Its fully observed world reproduced the reference digest at tick 4,200. A 24× save with seed 4517, starting with 6,336 animals and 65,035 cells, reproduced tick 300 exactly after loading tick 240. We observed 41 pairs with motor comparisons at tick 240 and 33 at tick 300.

## Reproduce

Use [the rules 136 native saves and independent endpoint audits](MOUTH-OUTLOOK.md#reproduce) with `ROOT` pointing to this repository. All three ordinary replays matched the independent tick 4,200 digests. The script reuses four checkpoints per world and stops each altered branch 120 ticks after impact.

```sh
for seed in 4621 7529 9241
do
  end=$(node -p "require('./$seed.outlook.json').end")
  node "$ROOT/scripts/replay-bite-response.mjs" --native-gpu --resume "$seed.ngz" \
    --search 480 --ticks 120 --until 4200 --expect "$end" > "$seed.bites.jsonl"
done
node "$ROOT/scripts/replay-bite-response.mjs" --summarize 4621.bites.jsonl \
  --summarize 7529.bites.jsonl --summarize 9241.bites.jsonl
node --test "$ROOT/node-harness/tests/replayBiteResponse.test.mjs"
```

The first line gives the roster and digest. Later lines compare `ordinary`, `direction` and, for attackers, `uptake`. The summary lists ordinary then altered totals. Add `--id 435 --role defender` or `--id 772 --role attacker` to the 9241 replay for individual cases. The `growth` field records new purchases with active and pending cell types.
