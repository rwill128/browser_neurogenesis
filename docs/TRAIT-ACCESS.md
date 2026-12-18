# Can a lineage regain neural control?

**Controlled laboratory fixture only.** The opt-in diagnostic uses a deliberately reduced 1× CPU basin. It is unavailable in the playable Observatory. The numbers below describe an imposed starting condition, with no evidence that a wild population passed through it.

Run from the repository root with Node 22.12 or newer.

```sh
node node-harness/traitAccess.mjs --seed 1321 --ticks 5800
node node-harness/traitAccess.mjs --seed 23 --ticks 1550
node node-harness/traitAccess.mjs --seed 817 --ticks 1550
```

For a short check, use seed 1321 and 40 ticks. The command prints JSON. Each tissue gets the first tick its role appeared in a birth blueprint. The separate `first` records identify individual observations. A missing event or a null value means the run ended without observing it.

Supply `--rules 1` to replay the original experiment or `--rules 2` for the reversible mutation results below. Without the option, the diagnostic uses the current rules.

## What the experiment changes

The harness intercepts founder construction in its own process and keeps just the first triangle of each scaffold. Each of the 58 founders starts with two photosynthetic cells and a swimmer. There are no neurons, learned weights, eyes, target preferences, grip flags, pollen or embryos. The fixture removes the neuron choice from every developmental stage and the base growth profile. This closes the usual route of growing a neuron during life. It sets pollen allocation to zero before the first step, leaving direct reproduction available. The founder hook is restored before stepping.

The ordinary Tidal Basin then runs with CPU fluid, the default 80% mutation setting, normal birth and viability checks, and no interventions. Founders retain their other variable genes. The setup keeps passive photosynthesis available to fund reproduction after voluntary action is lost. A population that cannot produce viable children has no opportunity for a birth mutation.

## Observed recovery

The reference run used engine revision `81cddd9` and Node 24.24.0. To reproduce that revision, copy the current [diagnostic](../node-harness/traitAccess.mjs) into its `node-harness/` directory. The diagnostic was added after the original experiment.

| Seed | Ticks run | First neural birth | First nonzero organ input and swimmer command | First weight change after training |
|---|---:|---:|---:|---:|
| 1321 | 5,800 | 23 | 24 | 34 |
| 23 | 1,550 | 278 | 279 | 289 |
| 817 | 1,550 | 160 | 161 | 171 |

In seed 1321, body 70 was born with 63 inputs, eight hidden units, four outputs and zero inherited learning. Nine organ channels were nonzero one tick later. After its first training window the SHA-256 prefix of its three weight matrices changed from `96f6d49b16ff6c59` to `66d504993e9685ac`. The comparison requires the same input matrix object, excluding a replacement caused by resizing. A second-generation child showed nonzero learned transfer at tick 200.

The run reached generation 13 with 529 births, 443 deaths and 144 survivors. All 72 individuals born with neurons recorded a training update. These are cumulative observations across the run. They establish access to sensory input, motor commands, training and transmission. Whether learning improves survival, foraging or reproduction requires a controlled comparison, such as the [paired foraging assay](../node-harness/neuralAssay.mjs).

## How traits returned

- **Neurons and other tissues.** [Role substitution](../sim-server/public/full-sim/js/engine/foraging.mjs) attempts a change on 28% of constructed offspring at this setting. It chooses one point and one of the nine other roles. A new neuron receives eight hidden units. The [body constructor](../sim-server/public/full-sim/js/classes/SoftBody.js) can revert a change that removes the last harvester or required actuator. A surviving neuron initializes a fresh recurrent policy. All ten roles appeared in birth blueprints by tick 1,708. An eye on a neural animal detected a target at tick 3,178.
- **Branching.** Boundary extrusion can add a triangle and tip loss can remove one. Body 300, generation five, had a central triangle with a different neighboring triangle on each edge at tick 2,944. The test checks those three faces explicitly. These operations preserve a triangulated scaffold with a 14-point cap. They do not generate arbitrary graphs.
- **Reproduction.** [Dispersal inheritance](../sim-server/public/observatory/dispersal.mjs) adds a signed mutation even to a parental allocation of zero. Positive allocation appeared at tick 9. The first two-parent seed germinated at tick 3,889. In total, 94 pollen grains were released, 29 fertilizations occurred and four seeds germinated.

## Three asymmetric mutation paths

These limits follow from the active inheritance code at the reference revision. The absence of an event in a finite run alone cannot establish that it is impossible.

1. **Grip capability.** Role changes preserve `canBeGrabber`, and extrusion copies it from an endpoint. Once every inheritable copy is false, neither operation can set it. A newly grown point still has a 15% chance of grip capability. One appeared at tick 35. Such growth changes the living body without adding that point to its birth blueprint.
2. **Eye target.** When all inherited foreign-body target preferences are gone, an eye created by role substitution defaults to particle sensing. Extrusion copies the source preference. The configured target mutation chance is unused on this path. Eyes added during life can still sense foreign bodies. A surviving parental or stored gamete preference could also reintroduce the allele.
3. **Reproduction cooldown.** At the default mutation setting, the constructor multiplies the gene by a factor in `[0.984, 1.016)`, rounds down and clamps at 50. An integer gene of 62 can fall to 61 but cannot rise to 63. At 50 it cannot move at all. Blending two equally low parental values cannot restore a higher range. This concerns the inherited gene. Effective cooldown also changes with body size, and the multiplier range depends on the mutation control.


## Making lost traits reachable

Worlds created with rules 2 use the configured per-organ grip and eye-target mutation chances in both directions. A neural organ can gain or lose one hidden unit within the existing bounds. The metabolic charge already depends on this width. Rounding the inherited reproduction interval probabilistically preserves its expected value before the biological limits apply. No mutation depends on scarcity, success, population size or the presence of other traits. At mutation zero these changes to organ genes are disabled.

On seed 1321 with rules 2, an inherited grip appeared at tick 77, a neural birth at tick 120 and an inherited eye targeting other bodies at tick 1,505. Training changed weights by tick 131. This is evidence that the paths exist. The different rules consume different random draws, so subtracting these first-arrival times would not estimate an effect on fitness.

Saves with no rule marker retain the original rules and draw order when reopened. A newer, unrecognized version is rejected before allocating a world.


## Neural transmission through pollination

With rules 3, the neural controller can come from either parent. Each pollen release independently has an even chance of supplying the controller. A grain selected to do so stores a snapshot of that moment’s innate and learned weights. Learning later in the donor’s life leaves the drifting grain unchanged. Otherwise the receptive parent supplies its current weights at fertilization. This choice is independent of which parent contributed the spring scaffold and which contributed the growth program. A parent lacking a controller does not prompt a second draw. No behavior is selected by name or by ecological role.

At fertilization, matching inputs and motor outputs inherit the corresponding innate parameters and a [heritable fraction](CONTEXT-LEARNING.md#when-inheriting-more-hurts) of the learned displacement (one quarter before rules 43). Matching recurrent connections and biases follow the same rule. Shared body observations can match across different shapes. A particular eye, muscle or strain signal must match by anatomical origin and channel. New connections start with fresh weights. A seed inherits no reward history, recent actions or working memory. The usual viability, resource, dispersal, settlement and germination rules still apply.

The organism panel identifies the contributing parent when the child received matching parameters. An inherited weight shift is the RMS distance from the inherited baseline. The offline census counts living two-parent descendants with a nonzero shift and a current brain by source. It also counts grains carrying a controller, including those with no learned displacement. Tests verify separate releases, contributions after donor death, changes learned up to fertilization by the recipient, a full save and restart mid-drift, and later fertilization. These checks establish a physical route for transmission. A useful advantage in a new body or habitat requires separate behavioral experiments.

An imprint adds a Float64 copy of live parameters per transmitting grain. Grains from the same donor and neural topology share the innate baseline and channel names. The checkpoint saves each distinct donor template once. Earlier rule sets remain available on resume, including pollen without imprints.

## Pigment dose and late neural growth

Rules 4 correct two ways the engine could supply a signal without its physical source.

* A hue-sensitive receptor now responds in proportion to the difference between the highest and lowest pigment channels, divided by 255. Clear water and equal mixtures have no hue-specific effect. Bright red has the original full effect. As red dissipates, the response fades continuously. Dense gray pigment can still obscure an eye, inhibit emission or cause overexposure. A receptor's preferred hue, response sign, gain and tissue affinities still vary between organisms.
* If a body develops its first controller after losing cells, that controller now identifies its surviving sensors by their original places in the body plan. Growth after a loss no longer gives a new organ the identity of the missing one. Organ function and eye target still participate in matching.

To reproduce the controls, run `node --test node-harness/tests/dyeResponse.test.mjs node-harness/tests/lateController.test.mjs`. The tests cover an unwired animal losing one eye, passing through serialization and growing a neural cell. They check both the original and corrected identities. The same suite verifies dilution, optical attenuation, the separate effects of total dose and the former clear-water response on rules 1–3.

In the original 8× CPU basin at tick 4,800, 3,131 of 9,213 organism centers sampled zero pigment. Of the 3,004 at those centers with photosynthetic tissue, 1,349 had a computed photosynthetic multiplier above 1.2 and 436 below 0.8, solely from the response to an undefined hue. The potential scale is distinct from energy actually harvested. The correction makes the hue multiplier exactly 1 in clear water, without imposing a target diet. Reopening that archive preserves the original behavior.

## Light, vision and learning

From rules 5 onward every eye channel depends on light at the target, the optical transmission along the path, and the eye's remaining sensitivity as its cells age. A rock blocks the ray. An eye can see a lit target from shade, but a dark target gives it no visual information. The former world-coordinate angle is now relative to the body. Changes preserve controller dimensions. Rules 1–4 use their previous inputs.

The three-cell feeding assay uses the same physical mouth, eye and neuron for both treatments. Train a recurrent controller on moving food for 1,200 steps and compare with a frozen twin. Test both on a held-out 600-step food stream in fresh bodies with learning switched off. Repeat with offspring and a matched inherited baseline. Repeat both comparisons with visual detection disabled during testing while paying the eye's cost. Calculate the sighted advantage minus the blind advantage **within each seed** before averaging.

```sh
node node-harness/neuralAssay.mjs --rules 5 --start 1001 --seeds 64
node node-harness/neuralAssay.mjs --rules 5 --start 6001 --seeds 128
```

| Seeds | Adult energy gain over frozen | Offspring gain over baseline | Adult gain attributable to enabling sight at test | Offspring gain attributable to enabling sight at test |
| --- | ---: | ---: | ---: | ---: |
| 1001–1064 | 32.09 | 10.29 | 8.65 ± 1.94 | 4.12 ± 1.25 |
| 6001–6128 | 31.85 | 9.55 | 7.30 ± 1.54 | 1.90 ± 0.70 |

The last two columns give paired mean differences and standard errors. Disabling vision removes only part of the measured gain. General changes in effort can also improve energy intake. These results concern a controlled, stationary feeding task. They cannot establish learned pursuit, a wild advantage, or an advantage specifically from the pollen route.

## Which bodies are allowed to be born?

Rules 1–9 reject mutations that leave fewer than two tissue types, no harvester, no actuator or fewer springs than points. A failed viability check can silently replace the mutated structure with a copy of the parent. The seed 1321 rules 7 WebGPU run at 4× registered 27 such substitutions by tick 1,200. Of these, 26 involved a missing actuator and one involved a missing harvester. These are constructor counts, including attempts at blocked sites.

Rules 10 keep the checks for a connected, finite body of at least three cells and allow a tree with one fewer spring than cells. The offspring can be uniform, sessile or born without a feeding organ. Developing additional tissue requires sufficient energy and a viable plan. A failed mutation can now lead to starvation. This removes a barrier to an outcome. It does not establish that the outcome will persist.

Previously direct reproduction also created a different genome and initialized a different controller on every placement attempt. Under rules 10 a parent creates one embryo per intended sibling within that reproductive attempt. An occupied site only changes where it tries to place that embryo. The original displacement of each mass point is preserved. A failed attempt does not cause a birth or debit the landing site. A future reproductive attempt can create a different embryo. A dormant seed retains its own existing genotype and can drift between attempts.

## Inheriting learned connections across anatomy changes

Before rules 11 a cell in an inherited plan was identified by its coordinates and role. If a mutation removed a mouth and a different mouth arose at the exact same location, the new organ could receive the lost organ's learned output weights. Moving an existing organ had the opposite problem.

Rules 11 identify an organ by the birth at which it first appeared and its slot at that birth. Surviving organs retain that identifier if they move, rotate or shift in the array. Newly copied organs receive their own identifiers. An embryo that has not yet entered the world uses temporary labels for new organs, and finalizing them after germination draws no random numbers. Neural transfer still checks function, channel, and eye target. In a controlled four-cell replacement, matching dropped from 81 to 63 inputs and from eight to six outputs. The replacement lost the old organ's 16 local sensory inputs, two adjacent strain readings and two motor outputs. The surviving channels retained their matches.

Two parents can still contribute different body and neural plans. A policy from a structurally unrelated parent can contribute general inputs and recurrent state-transition weights while matching no organ outputs. Count actual matching connections when interpreting transmission. The amount of parameter change alone cannot tell whether any behavior was inherited.
