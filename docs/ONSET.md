# What if the animal never saw that particle?

In an 8× Archipelago, #722 had lived entirely on loose food. At tick 2,657 eye 5 detected plankton 18.13 units away. The nearest mouth was still 9.38 units clear of the particle. **With the same starting brain and motor draws, it caught the particle one tick sooner when we hid all loose food. Removing the push on its body made it miss.**

![Three whole-world replays of animal 722 at tick 2697. With and without food vision the animal has fed. Without recoil the particle has passed the mouth and is near a motor.](images/particle-722.jpg)

Each column below starts before the first sighting. Each row uses one stream of motor exploration draws. The first row uses the world's original stream. The animal's weights stay fixed in these comparisons. Earlier weights come from tick 2,400, before 25 more learning updates. Everything else in the animal, including recurrent memory, starts from tick 2,656.

| Draws | Later weights | Loose food hidden | Bearings scrambled | No recoil | Earlier weights |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 2,697 | 2,696 | 2,697 | Miss | Miss |
| Second | 2,711 | 2,711 | 2,710 | Miss | 2,683 |
| Third | Miss | Miss | Miss | Miss | Miss |

Ordinary ongoing learning led to a meal at tick 2,696. Later weights helped in the first row and delayed the meal in the second. The missing recoil removes the motor's direct push on the body. The discharge still disturbs the water and costs energy. Each replay follows the subsequent motion and interactions of the entire world.

## Why move the starting line?

In the [earlier comparison](INTERCEPTION.md) the test began at the same time for every animal. **21 of 22 had already seen the exact particle at tick 2,640.** The median was 25 earlier ticks of sight since tick 2,400. No payment had occurred yet. An earlier look could already have changed posture, memory or a motor still completing a stroke.

We followed the three original meals back to the first observed sight of their particle. These were selected successes and are separate from the prospective sample.

| Animal | Seed | First observed | Ticks seen before 2,641 | Catches with later weights | Hidden | No recoil |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 681 | 8123 | 2,636 | 5 | 2/3 | 2/3 | 0/3 |
| 760 | 8123 | 2,628 | 13 | 3/3 | 3/3 | 3/3 |
| 769 | 6101 | 2,625 | 16 | 2/3 | 2/3 | 3/3 |

For #769, hiding loose food changed which two draws succeeded. Its target was already present in the initial save. We cannot rule out an even earlier sight before tick 2,400. In all three cases the ordinary replay reproduced every overlapping frame of the original recording.

## New encounters

The [first-sight study](../scripts/audit-onset.mjs) records the actual object seen by each physical eye. It excludes every particle already in the tick 2,400 save and every object that animal previously saw or took energy from. This excludes older food even if it was never seen. An unfed collision or a wake can still precede vision.

At tick 2,400 and again at enrollment, animals needed a mobile mouth, a jet or swimmer, a functioning recurrent controller and more gross energy from loose food than light, predation and seeds combined. The wiring had to persist and learn at least once. The first qualifying detection per animal from ticks 2,641 through 2,880 determines the encounter. Death, later remodeling, other meals and a lost target all remain in the sample. The one initial mouth overlap stays in too.

Under rules 112, 32 initial candidates yielded 22 enrolled animals. All targets were plankton. Each animal ran once with ongoing learning, then three sets of seven matched interventions, each lasting 180 ticks including first sight. The intervention hides loose food from every relevant eye or rotates its bearings together in 12-tick blocks. It leaves physical particles, seed vision and sightings of other animals in place. Only a positive transfer from the enrolled object counts as a catch.

| Seed | Animals | Ordinary catches | Frozen later | Hidden | Scrambled | No recoil | Frozen earlier |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4093 | 4 | 2 | 4/12 | 4 | 4 | 3 | 3 |
| 6101 | 8 | 1 | 3/24 | 3 | 3 | 2 | 3 |
| 8123 | 10 | 1 | 4/30 | 4 | 4 | 5 | 6 |
| **Total** | **22** | **4** | **11/66** | **11** | **11** | **10** | **12** |

All 66 later-weight catch or miss outcomes matched individually across the three vision conditions. Timing and energy could still change. With earlier weights there were 13 catches with scrambled bearings and 11 with food hidden. Restoring recoil gained three catches and lost two. Excluding the initial overlap leaves eight later-weight catches in 63 trials. The eight animals living exclusively on loose food caught five times in 24 trials with later weights and six with earlier weights.

The three draws per animal share a history and different animals may share food. There are only three worlds. This study found no dependable gain from visual guidance or recent training in this sample. It cannot rule out either ability in other encounters.

## Reproduce

Use a new output directory for each run. On a machine with the native GPU backend installed, repeat the following for seeds 4093, 6101 and 8123. The screen file includes the physical eye, distance from the nearest mouth rim, difference in bearings in radians, diet and learning history. The ordinary replay of each animal must match the discovery world's end digest. A final unobserved continuation checks the whole schedule.

```sh
node scripts/audit-surfaces.mjs --rules 112 --seed 4093 --scale 8 --native-gpu --ticks 2400 --save start.ngz
node scripts/audit-onset.mjs --resume start.ngz --native-gpu --out first-4093 --film
node scripts/summarize-acquisition.mjs first-4093/*.jsonl > encounters.jsonl
node scripts/summarize-acquisition.mjs --only 722 --html first-4093/722.jsonl > encounter.html
```

Use `--screen` in place of `--out first-4093 --film` to inspect enrollment alone. To repeat the earlier three selected encounters use `scripts/audit-acquisition.mjs` with the matching save, `--diet majority --repeats 3 --native-gpu --film` and respectively `--only 681 --history 235`, `--only 760 --history 227` or `--only 769 --history 224`.
