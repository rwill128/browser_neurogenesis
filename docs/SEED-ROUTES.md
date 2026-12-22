# Where did their seeds go?

Open **Field guide → Follow a pair’s seeds in three replays**. Pick a row to trace it alone. The routes load on demand. Opening the example does not replace a running world. For a live encounter use **Find an organism → Living grips → Washing each other on one grip now**. It requires both cells on that link to have spent energy washing the other on this tick. Older history can include different links and separate encounters.

![The three recorded paths from a tight cluster of pollinations to deep water and two different nurseries](images/seed-routes.jpg)

## A pair in Archipelago 1338

Cleaning is a chemical reaction on a physical grip. An inherited patch can spend energy to strip bound dye, toxin, venom or mucus from the other cell. It cannot clean the surrounding water. The ability to pass energy through pores is inherited separately. At tick 6,531 two chloroplasts washed dye off each other. The one on #2193 went from 89.3% to 90.0% activity and the one on #2389 went from 82.5% to 82.6%. They paid about 0.020 and 0.003 energy respectively. No energy flowed back through that grip.

The 12× world resumed from the end of tick 6,112 under rules 166. In two continuations the pair first attached at 6,113 and remained connected for 4,520 ticks. The original included 1,417 occasions when both cells on a link paid to clean each other in the same tick. Total cleaning cost was 7.203 for #2193 and 6.704 for #2389. With only their mutual cleaning disabled, a later link allowed 74.37 energy to flow from #2389 to #2193. A third continuation prevented just this pair from gripping one another. Both animals survived through 12,000 in all three worlds.

Each time #2389 released pollen at tick 8,119 it reached #2193. The resulting seeds formed within eleven world units of one another.

| Pair interaction | Seed formed | First landing | Observed by tick 12,000 |
| --- | ---: | ---: | --- |
| Ordinary | 8,129 | 10,232 | Waterlogged casing ruptured at 97.1% of maximum depth |
| Washing disabled | 8,127 | 10,402 | #4261 sprouted, died at 10,693, no recorded offspring |
| Grip disabled | 8,122 | 10,045 | #4086 sprouted, produced #4437 at 10,795 |

The ordinary pair had an earlier joint sprout, #3444, from 8,286 to 8,766. Another seed was still resting at the cutoff in the run without a grip. The map compares just the release at 8,119. The donor and release tick identify the event in each world. Cell of contact, motion, inheritance and the surrounding population can differ. None of these trajectories establishes a general cost or benefit of cleaning.

## How common are joint offspring?

The history counts only admitted births. Two-way means that each partner has paid to clean the other at least once. The stricter simultaneous count requires payment in both directions on a single link in a single tick. The last column includes only joint children conceived strictly after the pair first met the two-way criterion and born with at least 3,000 ticks of follow-up. A child can become a parent by either route.

| 12× world | End | Two-way pairs | Ever simultaneous | Joint births after | Fertilized after | Reproduced within 3,000 ticks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1338 | 18,000 | 49 | 18 | 7 | 6 from 5 pairs | 1 of 2 |
| 1339 | 30,000 | 859 | 385 | 32 | 23 from 18 pairs | 5 of 16 |

All 29 later fertilizations also followed new pollen releases. Of the eleven children lacking a complete window, two already reproduced and nine have unresolved outcomes. All six successes with complete windows first reproduced without pollen. Some ancestors and local habitats are heavily represented. These counts describe events. Testing a fitness advantage needs independent worlds, comparable opportunities to meet and interventions restricted to the pair.

## Verification

Run `node scripts/clasp-evolution.mjs DIR 12 1338 18000 3000 --rules=166 --history` and retain stdout as the history log. Run `node scripts/wash-history.mjs HISTORY.log --families` for the birth table. For 1339 extend to tick 30,000.

For a pair film start from a save at 6,112. Use `node scripts/record-basin.mjs --resume SAVE --camera follow --follow 2193 --partner 2389 --start 0 --span 105 --fps 20 --seconds 18.45 --ticks-per-frame 16 --width 1232 --height 876 --out DIR/normal.mp4 --metadata DIR/normal.json`. Repeat with `--grip-control unclean` and `--grip-control apart`, renaming both outputs. Regenerate the map with `node scripts/seed-routes.mjs DIR sim-server/public/observatory/seedRoutes.mjs`.

* The ordinary world at 12,000 matched the independent archive byte for byte after state serialization, digest `b51f3134485e392954a3255b19cef409968250b937544d587595f57635816e12`.
* The recorder follows each new seed object and its journey through admission. It keeps watching for children after a sprout dies. Films sample every 16 ticks. Event times and landing positions come from the intervening steps. A cross after a sprout dies marks its last sampled position. The dashed line follows the living body.
* All 1,107 samples matched the earlier recordings after accounting for the four losses now confirmed as ruptures on first landing. Each had maximum water exposure, exceeded the pressure limit and made zero sprout attempts. The terminal depth is read from that exact seed. No new save field is required.
* A separate Chrome session checked live selection and replay seeking before and during the simultaneous wash. The route display, highlighted path, event buttons and playback were checked at desktop width and the dialog at 390 pixels.
