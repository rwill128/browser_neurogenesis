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
