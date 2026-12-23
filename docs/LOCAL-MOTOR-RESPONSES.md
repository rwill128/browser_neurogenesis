# Can an animal steer into a meal?

Checkpoint 472 adds rules 191 to new worlds. [The overnight colony](FANG-DEPLOYMENT.md) had very few bodies with all three of a feeding fang, an eye that saw other animals and a jet or swimmer. The experiment here asks what that combination can do when it occurs. The simulation gives no bonus for assembling the organs, approaching prey or eating different victims.

## What can evolve

In Adaptive and Genetic rhythms, each eye still has its own drive and steering response. Previously these signals were combined before the motors sampled them. Now each receiving site can also raise or lower its own output in response to particles and, independently, to other animals. A sighting has more influence on the side of the eye facing the target. The sign of the response and the orientation of each motor can make the animal turn either way. A muscle averages its endpoints. Existing learning and neural control remain in place. Pure Neural worlds keep their learned visual channels.

A feeding fang in any controller can sense how much of a full stroke its own tissue obstructs. The test uses actual support, angle, tip width, cells, crossing links and filter span. The response scales with requested extension. Negative values favor withdrawal and positive values favor pressing harder. An obstructed socket with zero requested extension stays closed. Local energy limits, self-injury, recoil and the contact solver still apply. A fang gets no advance information about a potential victim.

Each of the three responses ranges from −1 to 1. Repeated organs share the same instruction until they separate. A site can inherit a response before developing the organ that uses it. Founders get independent signed draws per instruction. Each response mutates with one third of the effective point mutation probability. The draws have their own random stream. Pollen, seeds, growth, regeneration and checkpoints carry the traits. Existing saves keep their original rules.

Inspect a feeding fang, or select a jet or swimmer under **Water impulses**. The arrows show inherited effects. **Last change** compares the requested command with the same decision minus the local inputs, before power limits. This observation belongs to the living cell and is cleared on reload or replacement.

## Steering controls

In seven 64-tick CPU runs of 4× Adaptive Tidelands seed 1321, founder #132 had a body eye, a swimmer at cell 7 and a jet at cell 11. Reversing opposing response signs at those two motors reversed their changes in flow. The final positions differed by 1.90 units and the headings by 2.78 degrees. With the local visual inputs muted the two paths matched exactly. These sign tests suppressed the other new visual responses. In the intact population, zeroing only these two inherited responses moved the endpoint by 0.14 units.

In seed 2302696150, six pairs of private WebGPU runs followed individual animals with fangs and propulsion. These were examples chosen after looking for motor responses. In each second world only the chosen individual's new local response to eyes seeing other bodies was muted. Shared steering, particle responses, learning, and the rest of the world still ran. Each pair began with the same first sighting. We followed the first animal seen even if the eye later changed targets.

| Observer | First target | Ticks observed | Closest fang cell | Muted |
| ---: | ---: | ---: | ---: | ---: |
| 23 | 33 | 1,200 | 23.13 | 23.12 |
| 163 | 47 | 1,200 | 1.69 | 14.41 |
| 82 | 66 | 1,200 | 3.33 | 3.09 |
| 1 | 58 | 1,200 | 24.01 | 23.98 |
| 187 | 122 | 202 | 24.12 | 24.12 |
| 197 | 23 | 37 | 20.31 | 20.31 |

The gap is the shortest surface distance from a feeding fang cell to a target cell, excluding the projected tip. #163 saw #47 about 42 units away at tick 1. The closest approaches occurred at tick 592 with the response and 230 without it. #47 also moved toward #163. Other sightings could affect the motor. No tracked animal took prey energy in either copy through tick 1,200. The two youngest had little follow-up. The film of #163 covers ticks 1 through 718. All 240 frames per side matched the separately measured gaps and observer positions to within 1e-8 units.

## Did more animals feed and reproduce?

Each treatment ran for 7,200 ticks in fresh 4× Adaptive Tidelands worlds with seeds 1321, 4093 and 2302696150. These CPU runs use the full simulation. The controls keep rules 191 and selectively mute the new inputs. Muting both still leaves the new genes in the genome. A separate comparison to rules 190 first detected a small energy difference at tick 3,020 in seed 2302696150.

A repeat feeder gained energy from at least two distinct victims outside its immediate family. The census excludes parents, children and shared parents including pollen donors. Repeated receipts from an embedded fang on one victim count once. A feeding child gained energy at least once outside its own immediate family. Counts include the dead. The last two columns sum gross transfers and direct self-inflicted losses across all feeding fangs, including attacks on relatives.

| Inputs | Repeat feeders by seed | With a feeding child | Prey share of gross intake | Prey energy | Self-injury |
| --- | ---: | ---: | ---: | ---: | ---: |
| Neither | 1 / 1 / 8 | 4 | 0.379% | 9,735 | 23,859 |
| Local sight | 3 / 3 / 8 | 5 | 0.408% | 10,117 | 28,091 |
| Fold | 2 / 2 / 2 | 2 | 0.313% | 7,078 | 26,614 |
| Both | 1 / 1 / 10 | 4 | 0.344% | 8,655 | 26,278 |
| Sight and an earlier fold response | 0 / 0 / 5 | 1 | 0.373% | 8,729 | 29,984 |

The earlier version could start a stroke just because a limb folded past a resting fang. That version is available only as an offline control. In the shipped version the fold response modulates an attempted stroke. The sight-only runs had more repeat feeders than the combined version. Self-injury remained expensive in every treatment. With both inputs, 66 of 480 fang carriers ever sampled a jet or swimmer while receiving a body sighting. Five of those 66 fed on multiple victims. These counts cannot establish that the sighting led to the meal.

All 15 runs finished without a physics removal. None recorded energy from a three-cell plan with two or more chloroplasts. These young worlds give no evidence for suppression of mature green colonies. Future runs should measure prey availability, relative velocity, alignment and fang extension at approach, and track generations after the colonies form.

## A mixed feeder that did get a meal

In the CPU run of seed 2302696150, #244 was born to #81 at tick 2,015. I chose it after seeing its unusually large receipts from two victims. A second run muted only #244's new local response to other bodies, starting at birth. This leaves the fold response, shared visual control, local particle responses and learning intact.

| Through tick 7,200 | Normal | Muted |
| --- | ---: | ---: |
| From light | 5,530.11 | 4,995.73 |
| From other food including seeds and nectar | 1,369.40 | 0.00 |
| From victim ID 275 | 350.42 | 28.00 |
| From victim ID 74 | 39.90 | 19.33 |
| Lost to own fang | 39.37 | 0.00 |
| Paid to other fangs | 47.09 | 0.00 |
| Children | 0 | 0 |

Both copies were alive and both fed on two victim IDs. The main difference was repeated income from #275, with receipts spanning ticks 4,310–7,142 in the normal world. The totals cannot distinguish separate approaches from prolonged contact. The worlds diverge after intervention, so a later ID alone cannot guarantee identical prey. Predation supplied 5.4% of gross intake in the normal copy and 0.9% in the muted copy. This animal still relied heavily on light. One selected outcome offers no estimate of a typical effect or reproductive advantage.

## Verification

The Node suite passed 4,258 tests with 44 skipped. A private Chrome session confirmed the inspector in a default rules 191 Tidelands world. Across three interleaved CPU trials per version in seed 1321, the mean for 500 ticks after 200 warmup ticks ranged from 18.8 to 20.0 ms for rules 190 and 19.0 to 21.2 ms for rules 191. Populations averaged about 131 animals and 1,604 cells. Other jobs shared the machine. This checks for large regressions at this size only.

## Reproduction

The WebGPU runs and films require Chrome and playwright-core. The recorder also needs ffmpeg. Run one Chrome instance at a time.

```sh
node scripts/test-local-steering.mjs
for seed in 1321 4093 2302696150
do
  for arm in neither no-sight no-fold normal additive
  do
    node scripts/survey-encounters.mjs "$seed" 191 7200 "$arm" > "$seed-$arm.jsonl"
  done
done
for arm in normal muted
do
  node scripts/trace-feeder.mjs 2302696150 244 7200 "$arm" > "244-$arm.jsonl"
done
node scripts/replay-local-sight.mjs 2302696150 1200 23 163 82 1 187 197 > paths.jsonl
record_pair() {
  name="$1"
  shift
  node scripts/record-basin.mjs --seed 2302696150 --scale 4 --habitat tidelands \
    --rules 191 --controller adaptive --camera fixed --x 2192 --y 1385 \
    --sight-pair 163,47 --start 1 --seconds 10 --fps 24 --ticks-per-frame 3 \
    --span 128 --width 928 --height 896 --out "$name.mp4" --metadata "$name.json" "$@"
}
record_pair live
record_pair muted --mute-body-input
ffmpeg -i live.mp4 -i muted.mp4 -filter_complex '[0:v][1:v]hstack=inputs=2' \
  -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags faststart encounter.mp4
```
