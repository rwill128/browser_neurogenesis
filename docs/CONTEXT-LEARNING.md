# Can a later signal change the meaning of an earlier one?

In a controlled test, the extra connections between pairs of sensory signals improved two decisions that depended on context. The test found no clear improvement in simple recall. It used the simulator’s rule 39 controller and learning code with synthetic inputs and one Gaussian output. [Sensory history](SENSORY-HISTORY.md) describes how the receptors work in a body.

## Three decisions

Each seed assigns three signals to random positions among six input channels and sets which output sign means yes. The sign convention alternates across seeds.

* **Compare.** A comes first. B appears at decision time. Report whether their signs match. Either signal alone gives chance performance.
* **Select.** A and B arrive together. A later signal C tells the controller which earlier sign to report.
* **Recall.** Report the earlier sign of A. B and C are distractors.

We paired plain and mixed controllers on initial recurrent weights, input sequences and Gaussian draws. Both could learn from individual sensory histories. The mixed arm also had eight trainable connections from signed products. Every ten ticks, a correct sampled sign earned +1 and an incorrect one earned −1. Activity and learning credit carried between encounters. An independent control received rewards based on unrelated random signs.

## Results

These are percentages for 96 controller seeds. The score is the probability of the correct sign under the learned Gaussian, averaged over unseen inputs with learning frozen. Each of 24 test blocks per seed presents all eight sign combinations from the same preceding state with matched timing and background. One randomly chosen continuation carries activity to the next block.

| Decision | Plain at 1,200 ticks | Mixed at 1,200 | Plain at 6,000 | Mixed at 6,000 | Paired change at 6,000, points | Mixed after unrelated training |
|---|---:|---:|---:|---:|---:|---:|
| Compare | 50.35 | 52.56 | 51.66 | 57.93 | +6.27 ± 1.30 | 49.98 |
| Select | 57.16 | 60.80 | 65.41 | 73.84 | +8.43 ± 2.49 | 49.21 |
| Recall | 58.03 | 57.73 | 70.00 | 67.90 | −2.10 ± 3.00 | 50.29 |

The ± values are 1.96 standard errors of within-seed differences, without adjustment for multiple comparisons. Clearing recurrent and receptor activity just before the decision gave exactly 50% throughout. Extending the delay from 5–7 ticks to 11–13 reduced mixed comparison and selection to 54.43% and 64.19%.

### How much passed to offspring?

After 6,000 ticks, two successive untrained generations received the same controller layout and one quarter of each matching change from its innate value. Each started with empty activity and credit. The matched sibling retained all other inherited weights and had only the extra product coefficients set to zero. The muted adult used the same removal after training.

| Decision | Muted mixed adult | Child | Matched sibling | Grandchild |
|---|---:|---:|---:|---:|
| Compare | 51.59 | 53.10 | 50.20 | 50.76 |
| Select | 64.72 | 57.71 | 54.50 | 51.55 |
| Recall | 65.98 | 55.03 | 54.92 | 51.08 |

These are favorable conditions for transmission. There was no mutation, competing parent, tissue loss or change of anatomy. Six available channels fit in every projection. Training lasted longer than many natural lifetimes and the mixed controller’s exploration scale hit a bound on 42–51% of held-out decisions at 6,000 ticks. The assay measures a learned decision under regular timing. Effects on movement, feeding and reproductive success require physical experiments.

## Reproduce

Run from the repository root. The first command prints the 6,000-tick summary for seeds 21300–21395. Add `--json` for individual scores, raw output contrasts, scale clipping and both training checkpoints. The second command disables weight updates while retaining activity.

```sh
node node-harness/contextLearning.mjs --start 21300 --seeds 96 --ticks 6000 --held 24
node node-harness/contextLearning.mjs --seeds 2 --ticks 1200 --frozen
node --test node-harness/tests/contextLearning.test.mjs
```

## When inheriting more hurts

Rules 43 let offspring inherit different fractions of a parent's learned changes in the central network, local neurons, single sensory channels and combinations of channels. The four numbers mutate separately. They do not identify a movement, an environment or a preferred action.

For each matching connection, the child starts from the parent's **innate** value plus its own fraction of the difference between the parent's **current** and innate values. Only the difference is attenuated. For example, two successive transfers at 50% and 80%, without further learning, retain 40% of the original change. Sensory connections have an innate value of zero. The recipient's genome sets the fractions at conception. Pollen captures its controller at release. As with the rest of the controller, one parent's contribution can combine with structural genes from the other. A delayed match at a growing tip applies the fraction once. Existing connections retain the animal's own experience through remodeling.

Initial fractions are four independent uniform draws cubed, ranging from near zero to near one with a mean of one quarter. These use a separate random stream after the initial bodies are assembled. Each fraction can subsequently change by up to 0.2 in either direction, bounded to [0, 1], with the same mutation probability as the sensory learning rate. The inspector shows the genetic fractions even when an animal has no active controller. **Weight shift at birth** measures the actual root-mean-square change across the connections transferred then. The fractions alone cannot tell you which connections matched, whether a parent learned anything or whether a command changed.

### What if the reward reverses?

We trained the same mixed parent on the Select task for 6,000 ticks. Each row sets the child's fractions before the simulation's normal parameter transfer. Untrained children and grandchildren faced fresh test sequences with empty initial neural activity. Two matched children then trained for 1,200 ticks with identical stimuli and action noise. The reward in one arm favored the opposite action. Only the diagnostic supplies a task and explicit reward. The ecosystem continues to use its own energy feedback.

| Fraction retained | Untrained child | Untrained grandchild | Same reward after training | Reversed after training |
|---|---:|---:|---:|---:|
| Zero | 49.98% | 49.98% | 61.46% | 59.48% |
| One quarter | 56.72% | 51.28% | 66.32% | 53.46% |
| 90% on single signals, 25% elsewhere | 63.89% | 59.24% | 70.22% | 48.60% |
| 90% on combined signals, 25% elsewhere | 62.02% | 56.87% | 67.49% | 50.80% |
| 90% throughout | 72.67% | 71.83% | 73.65% | 36.89% |

These are means over 96 independent seeds (25000–25095), using 12 held-out blocks per seed. Moving from 25% to 90% throughout changed the score by +7.33 ± 2.53 percentage points with stable rewards and −16.57 ± 2.66 with reversed rewards. The bounds are 1.96 standard errors of paired differences across seeds. The exploratory seeds 21300–21395 gave +5.93 ± 2.47 and −16.85 ± 2.62 points.

Different tasks depended on different connections. On Compare, raising only the combined signal fraction increased untrained grandchild scores from 50.78% to 57.83%. Raising only single channels produced 51.00%. On Recall, the corresponding scores were 50.98%, 50.91% and 60.34%. This assay lacks local tissue. The physical tests exercise it separately through direct reproduction, pollen, deferred growth and save files. The scores cannot establish a reproductive advantage or selection for particular fractions in open water.

Run both seed ranges from the repository root. Add `--json` for the individual observations or `--frozen` to disable learning.

```sh
node node-harness/contextLearning.mjs --retention --start 21300 --seeds 96 --held 12
node node-harness/contextLearning.mjs --retention --start 25000 --seeds 96 --held 12
```
