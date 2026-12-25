# Browser Neurogenesis

Watch a population of soft-bodied organisms evolve in moving water. Follow a drifting seed into a new region, change the light over a colony and see which descendants can make a living there.

![Tidal Basin in the Observatory, captured in Chrome](docs/images/basin-1200.jpg)

See [a jet and an eye grow back after an attack](docs/FRACTURES.md) in four frames from one encounter.

## Start a world

On macOS with Python 3, double-click **Start Neurogenesis.command**. Leave its Terminal window open while you play. Press Control-C there to stop the server.

The Observatory opens in **8× [Tidelands](docs/TIDELANDS.md)** with **[Genetic rhythms](docs/GENETIC-RHYTHMS.md)**. Creatures can steer toward food and prey, react to touch and seek favorable conditions. Those responses evolve across generations. The default world grows no neurons and runs no neural learning. Choose **Sea**, **Shore** or **Land** in the Ecosystem tab to follow a resident.

To let neural control evolve, choose **Start a world → Behavior → Adaptive rhythms**. In **Ecosystem → Find an organism → Adaptive rhythms**, compare **Active brain** with **No neural cells**. Select an animal and look for **Brain influence** to see how much its brain adjusts the inherited commands.

Under **Ecosystem → Population**, pause and choose **Watch chase**. Use the arrows beside the count or press `[` and `]` to compare the chases at that tick. Click the same Watch button again to move forward. The arrows above the world tools stay available when you open an example. Press Escape to stop watching.

To see where an animal gets the energy to move, select it and open **Organism → Cell reserves**. Watch the fill inside each cell as it works, feeds or shares energy through the joints. [See how moving the light from one arm to the other changed which jet could keep firing](docs/LOCAL-ENERGY.md).

In a new world, choose **Ecosystem → Watch grip**. Follow a pulse between two animals, select either label and open **Living grips** to see the two directions of flow. Try **Find an organism → Living grips → Cleaned a partner that sent energy**. [One animal used a repulsor to clean a neighbor’s fang while energy crossed from a thorn into a neuron](docs/LIVING-GRIPS.md). The study replays each connection with the pores closed to see who benefited.

Try **Living grips → Sending and receiving with one partner now**. The arrows take the sender’s color. Follow [three connections between the same two animals](docs/GRIP-ROUTES.md) and see why two changed direction when one animal had a child.

Try **Living grips → Receiving from two linked suppliers now**. Select a match and look under **Between partners** to follow the connection between the suppliers. [One trio changed recipients ten times](docs/GRIP-TRIOS.md#when-the-recipient-changes) while only one member ever cleaned another.

In a new world, **Living grips → Recent encounters** follows a relationship after release. Compare energy sent, received and spent on cleaning. Use **Find an organism → Living grips → Lifetime · cleaned an energy sender** to find former partners. [Follow one swimmer through three generations](docs/GRIP-HISTORY.md) and see why a seed that sprouted after both parents died changed the result of a replay. For a living child, try **Energy reversed at pollination** to see [what its parents exchanged as they formed the seed](docs/PARENT-GRIPS.md).

Try **Living grips → Lifetime · cleaned an attacker**. In one encounter a fang sent energy back to the cell cleaning it while biting that very cell. [Compare three replays of the attack](docs/GRIP-CONFLICTS.md) and see how removing just the physical grip changed the number of bites.

Choose **Ecosystem → Watch sting** or **Watch cleaning** to follow a recent contact. Pink marks move inward where venom binds. A cyan wash carries material away. See [a thorn sting one cell while a chloroplast cleans another](docs/SURFACE-CHEMISTRY.md), then follow an animal that started eating again after its offspring washed dye off its mouth.

After a wash, select either animal and open **Organism → Living grips**. Compare the cell’s activity before and after cleaning with the cost to the animal that paid. [See what ten washes did for one chloroplast](docs/WASH-RESPONSE.md).

Under **Recent encounters**, choose **Follow both** to watch the same two animals even if they let go. The labels name the cells when one connection carries energy. [See what happened when this pair met again, and how a child used the same jet](docs/RETURN-VISITS.md).

Try **Find an organism → Living grips → Gripping a co-parent**. Choose a shared child to see when it sprouted, then **Watch parents** to return to both adults. [Follow the two parents that met again and see what happened to their child](docs/FAMILY-CONTACTS.md).

Look for **Fang bit its cleaner** or **Washed each other**. [Compare a cleaner bitten by its former mate with two chloroplasts that both harvested more light](docs/WASHED-FANG.md). In **Find an organism → Push and pull**, follow [two repulsors pushing against a grip](docs/FIELD-FORCES.md).

A broken gold ring means a wash lifted a dye block. Select either animal’s label to see [what came off and which cell paid](docs/WASH-AND-FLOW.md). If a well-supplied swimmer stays idle, look under **Organism → Water impulses** to see whether its current inputs could start a stroke.

To follow a fight, choose **Ecosystem → Watch bite** in **Natural** view. [Watch a fang go silent and recover](docs/TISSUE-POWER.md). A pale line marks a cell with too little energy to act. Pause and look under **Local power** below the reserves map to check affected cells. [Watch two fangs meet](docs/RETURN-BITE.md) and follow the same swimmer through two attacks. [Bite colors](docs/BITE-COLORS.md) explains the numbers.

To find an animal with a supported fang, try **Find an organism → Fangs and defense → Fang on a triangle** in a new world. Open **Organism → Fang mechanics** to see its reach, wear and recoil. [Follow two fangs through a bite and a pollen cross](docs/FANG-SUPPORT.md).

In that same menu, try **Fangs facing each other** or **Thorn holding venom**. Each point inherits an angle relative to its moving supports. Fixed thorns puncture tissue without feeding. [See a backward thorn reach around a joint and a young animal sting its parent](docs/THORN-ANGLE.md).

To see a plume affect a neighbor, open **Dye** and choose **Find an organism → Dye chemistry**. The [Dye response guide](docs/DYE-CHEMISTRY.md) shows a swimmer recovering after passing through violet water and a fang disabled by cyan.

Eye cells are optional. For a new world, check **Allow eyes** beside **Behavior** to let them evolve. Mouths and fangs still have their own steering traits in Adaptive and Genetic rhythms with eyes off.

To watch two eyes influence the same stroke, choose **Find an organism → Feeding → Food and body eyes** and add **Active brain**. The [Eye responses table](docs/EYE-RESPONSES.md) shows each eye’s inherited reflexes and changes learned since birth.

[Parallel WebGPU](docs/SINGLE-WORLD.md) starts automatically in supported browsers. Look for **WebGPU · +3 workers** near the tick rate. In **Start a world**, you can turn off the extra workers to save memory, enable **Adaptive rhythms** or select the original **Neural network**. Saved worlds keep their behavior settings.

[See how adaptive rhythms work and what happened in 12 matched experiments](docs/ADAPTIVE-RHYTHMS.md). To inspect an individual, try **Organism → Two futures → Freeze new learning**.

From any platform with Python 3, run this from the repository root and open [the Observatory](http://127.0.0.1:8000/observatory/).

```sh
python3 "Start Neurogenesis.command" --no-browser --port 8000
```

The launcher serves updated modules without caching. If you were already running an older server and startup stalls at **Seeding the basin**, use Shift + Reload once. Keep the same port to retain access to browser recovery saves.

The simulator runs in the browser. Chrome with hardware acceleration supports the tested WebGPU and WebGL2 paths. The field guide shows the active backends. CPU fluid and a simpler Canvas display are available when hardware acceleration is unavailable.

A **gold ring** is a mouth. It collects loose plankton and remains. A **red disk** is a fang. It can draw energy from another living animal by pressing through the coating where it hits. Either can eat seeds with compatible coats. Both work without a brain.

In new rhythm worlds, **Ecosystem → Watch pursuit** shows **→ Seed** when a mouth is closing in on a seed it can digest. [Compare two meals with and without seed steering](docs/TIDELANDS.md#can-a-mouth-follow-an-edible-seed).

Try **Find an organism → Movement and contact → Steering away from a neighbor**. The lilac arrow shows the animal's steering request. **Organism → Inherited rhythm** compares the gap it senses with [the distance it prefers](docs/TIDELANDS.md#how-close-will-two-animals-get).

Choose **Steering toward more light** or **Steering toward shallower water** in the same menu. Under **Organism → Inherited rhythm → Habitat steering**, compare current conditions with the animal's goals. The orange double arrow shows [how its habitat preferences combine](docs/TIDELANDS.md#what-keeps-an-animal-in-a-habitat).

In a new rhythm world, try **Find an organism → Movement and contact → Preference reversed from baseline**. Pause and follow a match. Under **Food and prey steering**, the white mark shows the inherited split. The table explains [how hunger, meal value and shell exposure changed it](docs/TIDELANDS.md#when-will-an-omnivore-switch-targets).

Try **Ecosystem → Find an organism → Feeding → Mouth and fang together**. Pick a cell number under the portrait to follow that cell and see where its last meal came from. [See both organs feeding on one animal](docs/CONTACT-FEEDING.md#one-animal-two-kinds-of-meal), [replay one bite at 43 tip widths](docs/arc-746.html) or [see which signals reach the brain](docs/CONTINUOUS-COATING.md).

Choose **Ecosystem → Find an organism → Body plan → Gained a radial arm** to find a birth where one entire arm divided. Orange rings follow the new cells from the inherited plan to the living body. **Arm cells divided at birth** shows smaller changes such as forks and extensions in pink.

[Watch a three-armed body plan gain a fourth arm and then a fifth through pollen](docs/arm-divisions.html). The offline viewer includes sixteen selected births, including relatives that lost their distinctive shape as they aged. [How the arms evolve](docs/ARM-DIVISIONS.md) explains what persisted and how often it happened.

Select an animal and choose **Organism → Cell support → Mark in water**. Tap a cell in the diagram. Gold marks your choice, coral shows what would detach if it expired now, and mint shows what would stay. [Follow a chloroplast that holds a swimmer and three other cells in place](docs/SUPPORT.md).

[Watch #337 grow its first neuron](docs/first-controller.html). Look at the arrows on its first jet stroke and jump to **Food lead changes**. In new worlds, try **Ecosystem → Find an organism → Development → Waiting for a first neuron**, then **Two futures → Test parental learning**. [How learned changes survive a late start](docs/FIRST-CONTROLLER.md).

Try **Organism → Run an experiment → Two futures → Block one mouth**. [Follow a grain past mouth 4](docs/mouth-47-4.html) and jump to **Mouth 13**. A new arm catches it 45 ticks later. [Block mouth 13 instead](docs/mouth-47-13.html) or [compare all six mouths](docs/MOUTH-GROWTH.md).

Try **Organism → Run an experiment → Two futures → Block propulsion**. Pick a single motor on the animal’s body, run both worlds, then switch to **Motion** to compare turning and travel. [Watch swimmer 4 change whether #773 catches a rock](docs/outlet-773.html) or [see the results for 26 motors](docs/OUTLETS.md).

For a closer look, choose **At the mouth** in [#950’s recording](docs/outlet-950.html). A slight difference at the tip of a limb decides a meal. [#4’s flow comparison](docs/outlet-flow.html) shows a learned response that secured an earlier catch but less food over the full trial.

[Compare one swimmer working and blocked](docs/branch-motion.html) in two copies of the same ocean. Choose **Start** on #26 and then #732. Both swimmers make about 65 pushes. One changes the rest of the body’s path much more than the other.

[Watch a blocked fang change the shape of a branch](docs/bud-order.html). In new worlds, choose **Find an organism → Development → Grew around a blocked bud**. Dashed lilac rings mark the living cells that grew first while another bud waited. [Compare 20 growth events](docs/BUD-ORDER.md) to see when that helped or hurt.

[Watch a new swimmer fold back on itself](docs/grown-joints.html). Switch to **Whole body** to follow the animal. [Four paired worlds](docs/GROWN-JOINTS.md) show how often growing limbs kept their reach after changing the starting range of joint stiffness.

[Watch what happens when one joint wears out](docs/renewal.html). Each pair follows the same animal in two copies of the ocean. In new worlds try **Find an organism → Body plan → Cells past their original lifespan**. Use **+ Add condition → Radial arms** to find older cells in bodies that still have at least two linked arms. **Organism → Base upkeep → Cell renewal** shows how much wear a living cell has postponed and [what that costs](docs/RENEWAL.md).

Select an animal to see **Body motion**. A swimmer pushes the body and a jet recoils against its exhaust. Both can [rest completely](docs/PROPULSION.md#resting-a-motor) while the body coasts. [Inherited water coupling and thrust transmission](docs/PROPULSION.md) let a body coast, turn or travel with a current. The compass measures the mass center, so a wiggling limb alone cannot make the speed jump.

## Try this first

Choose **Ecosystem → Find an organism → Living links → Link ate a particle**. Look for the dark openings on a gold joint. A bright ring marks where food entered the joint. Neither end needs a mouth. Older saves can also report meals from [filters between mouths](docs/FILTER-MEMBRANES.md).

[Did learning help this animal catch food?](docs/CUE-LEARNING.md) In **Ecosystem → Find an organism → Learning**, choose **Food trace & propulsion**. Open **Run an experiment → Two futures** to compare its current response with the one its original connections would give. In [this recording of #25](docs/learning-25.html), the blue ring follows one morsel. Watch which mouth catches it at +185, then compare how much each animal ate by +300. In [its great-grandchild #952](docs/learning-952.html), one copy misses by just 0.22 units at +19.

[Did a mouth change the next meal?](docs/FEEDING-CUES.md) In **Run an experiment → Two futures**, mute nearby food sensed by mouths, actual mouth intake or fang intake. The available choices follow the animal’s wiring. [Follow one mouth through three meals](docs/fringe-744.html) or [watch a jet respond after a bite](docs/intake-809.html). Step through a recording one tick at a time.

[Which senses changed a stroke?](docs/SENSORY-FAMILIES.md) Try **Ecosystem → Find an organism → Learning → Multiple senses in memory**. Open a match and track a command. Each gold row shows what that motor would have done with one group of recent sensations muted. A swimmer can turn without changing its effort.

[Run two futures for one animal](docs/PAIRED-TRIALS.md). Select a creature and choose **Run an experiment → Two futures**. Try **Reverse one food bearing** to [follow one grain from eye to mouth](docs/FOOD-BEARINGS.md). You can also mute loose food vision, block propulsion or hold later learning updates. Save a side-by-side replay to play offline. Your original world stays paused.

[Did swimming keep it near food?](docs/FOOD-PATHS.md) In the [recording of #743](docs/paths-743.html), choose **Food along both paths**. Move the slider to compare the same water at two positions, then change the radius.

[Did learning help it catch that grain?](docs/VISUAL-HISTORY-TRIALS.md) In the [recording of #746](docs/vision-746.html), choose **All four** and motor draw **2**, then jump to the first meal. Switch back to **Original** at the same tick.

[Watch a parent and offspring feed side by side](docs/offshore-pair.html). They started with four mouths each. One ate 14 grains, the other two. In a new world choose **Ecosystem → Find an organism → Feeding → First meals · compare a parent**. Follow a match and jump between meals to compare what the brain sensed with what the animal ate. [What changed when we blocked the jet or froze later learning?](docs/FIRST-MEALS.md)

[Follow a seed that opened in deep water](docs/seed-opening.html). Choose **Ecosystem → Find an organism → Reproduction and dispersal → Sprouted in deep water**. Under **At sprouting**, compare what the seed gathered from light with what it spent from its reserve. [What lets it open in darkness?](docs/SEED-OPENING.md) · [Did its offspring stay offshore?](docs/LOCAL-RECRUITMENT.md)

[Watch an offspring bite its parent](docs/bite-response-435.html). In the Observatory, try **Ecosystem → Find an organism → Movement and contact → Motor test after a bite**. Pause and follow a match. Compare the actual push with the same decision missing one signal. [How much did the signal matter in 81 replays?](docs/BITE-RESPONSE.md)

Choose **Ecosystem → Find an organism → Movement and contact → Both brains after a bite**. Pause and follow a match. The diagram shows the size and motion of the fang. The table shows [what each brain actually received](docs/FANG-LOADS.md#compare-the-collision-with-the-two-brains). [Replay the same contact with friction switched off](docs/fang-96.html).

Open **Ecosystem → Find an organism → Feeding** and select **Watched particle · ate** or **Watched particle · no meal**. Choose **Watch** to see where the food went, even after the animal lost sight of it. [See the controls](docs/PARTICLE-REPLAY.md) or [replay the same grain in 15 pairs of worlds](docs/grain-763.html).

[Watch the same mouth catch a grain and miss another](docs/motion-736.html). In a new world, try **Ecosystem → Find an organism → Learning → 12-step energy forecast**. Follow a match to see [what its brain predicted](docs/MOUTH-OUTLOOK.md) and what happened next. [Watch two meals that arrived after a training update](docs/timing-731.html).

Did a meal change how an animal swam? [Replay two meals in the life of #744](docs/lesson-744.html) or try **Ecosystem → Find an organism → Learning → Meal feedback changed thrust**. Follow a match and compare the two requested pushes in **Organism → Meal & thrust**. [See what happened to 97 animals](docs/MEAL-LESSONS.md).

Choose **Food trace → Find change** to see which cells sense a rise or fall from their recent exposure. [Follow one swimmer in five replays](docs/trace-744.html) or [compare catches across three worlds](docs/TRACE-CHANGE.md).

1. Choose a region in **Ecosystem**. Select a body in the water or use **Find an organism** to follow one anywhere in the world. Inspect its energy sources, sensory network, inherited changes and recent ancestors. A ring marks a birth. A flash marks a meal.
2. Return to **Ecosystem**. Choose **Light** from the **Natural** menu and paint **Shade** across a colony. Use **Feed** to add food elsewhere, then **Stir** to move it.
3. Click **Population** to see how the energy mix changes. Switch the map to **Diet** to see what each survivor has lived on. The chart covers recent intake across the ecosystem. The map uses each individual's lifetime intake. To find sparse groups in a large ocean, switch to [**Abundance**](docs/LARGE-WORLDS.md#abundance), pick **Prey** and zoom in on a dot.
4. In **Ancestry**, choose **Pin a census**. Let the world run for several generations. Mint marks descendants with an ancestor who was in a different region at that census. Choose a body to see which regions contributed. Try comparing an isolated patch and a busy channel in the [same basin](docs/LARGE-WORLDS.md#regional-ancestry).
5. In **Ecosystem → Compare regions**, pick two places and choose **Mark this tick**. Run forward or seek in a recording to see how [births, deaths and crossings](docs/LARGE-WORLDS.md#compare-two-regions) changed the population in each.
6. In new worlds, try **Role choices from both parents** in the organism finder. Compare [the same inherited positions](docs/LARGE-WORLDS.md#recombination-at-shared-organ-positions) in two parents and their offspring.
7. Open the habitat menu to try the much denser **Tidal Basin**, **Twilight Reef** or **Fast Channel**. Restarting replaces the population. Choose **Repeatable CPU run** for comparisons with the same seed and inputs.

Drag to pan, scroll or pinch to zoom, and press **0** to fit the basin. **Space** pauses, **.** steps one tick and **1–4** select Inspect, Stir, Feed and Shade.

Choose **4×** under **World size** for faster browser experiments, or open [4× Tidelands](http://127.0.0.1:8000/observatory/?size=4&habitat=tidelands) with the server above. The size beside the habitat is independent of the playback speed. All sizes use the same biology and physical resolution. Older saves continue with their original populations.

Open the [24× Archipelago](http://127.0.0.1:8000/observatory/?habitat=archipelago&size=24&seed=1321&paused=1) to see a whole ocean with widely separated banks. Compare **Light**, **Nutrients** and **Depth**, then watch **Abundance** as generations pass. The [Archipelago field notes](docs/ARCHIPELAGO.md) trace an actual crossing and explain what the maps measure. A URL with an explicit habitat keeps that selection. Use [Tidal Basin](http://127.0.0.1:8000/observatory/?habitat=basin&size=4) for the dense reference conditions.

| Size | World dimensions | Tidal Basin, Twilight Reef or Fast Channel | Tidelands or Archipelago | Fluid grid |
| --- | --- | ---: | ---: | ---: |
| 4× | 2,400 × 1,760 | 704 | 176 | 384 × 384 |
| 8× | 4,800 × 3,520 | 2,816 | 704 | 768 × 768 |
| 12× | 7,200 × 5,280 | 6,336 | 1,584 | 1,152 × 1,152 |
| 16× | 9,600 × 7,040 | 11,264 | 2,816 | 1,536 × 1,536 |
| 24× | 14,400 × 10,560 | 25,344 | 6,336 | 2,304 × 2,304 |
| 32× | 19,200 × 14,080 | 45,056 | 11,264 | 3,072 × 3,072 |
| 40× | 24,000 × 17,600 | 70,400 | 17,600 | 3,840 × 3,840 |

Counts are starting organisms. Populations can grow much larger. The browser supports up to 32× in Tidelands and Archipelago, and 16× elsewhere. [Open 32× Tidelands paused](http://127.0.0.1:8000/observatory/?habitat=tidelands&size=32&seed=1321&paused=1) or review [speed and memory measurements](docs/CREATURE-PERFORMANCE.md). For larger worlds use the [Node runner and linked viewer](docs/HEADLESS.md#very-large-worlds). The 32× and 40× sizes are experimental. Use Node for long, memory-intensive runs. The same engine simulates every region offscreen.

In **Find an organism**, choose **Growing a branch**, **Gripping a rock** or another observation. Check the region box to search the area at the center of the camera. The arrow button cycles through living matches. Pause to keep them from changing, then click **Follow**. An organism can appear in multiple searches. Muscle tension means a loaded muscle at 5% activation or more. Inherited learning means that some learned weights transferred, with no guarantee the changes help.

Choose **Responding to sensory history** to inspect a sampled action. Under [Sensory history](docs/SENSORY-HISTORY.md), **Direct only** shows the same decision without learned combinations of signals. **Muted** also removes learned links from the individual signals. Try the [controlled learning experiment](docs/CONTEXT-LEARNING.md) to measure how much of a learned response survives in untrained offspring.

Choose **Inherited sensory response** to [compare one command before and after learning](docs/SENSORY-HISTORY.md#separate-inherited-responses-from-later-learning). The coral arrow shows what the same signals and random draw would produce using the sensory connections as the animal received them. The mint arrow shows its actual command.

In new worlds, a gripper stays open or closed until the brain switches it. Only switching costs grip energy. A closed gripper can catch a fixed or drifting rock, slip and catch again. Look for **Grip cells** under the living diagram. [Watch three recorded holds](docs/rock-grips.html) or [see how the latch works](docs/GRIPS.md).

A creature can also learn from [what it just commanded](docs/SENSORY-HISTORY.md#knowing-which-command-was-issued). In one 4× replay, the memory of one cell’s grip affected whether a different cell caught a drifting rock. The physical result still depends on contact.

Use the [newborn comparison](docs/HEADLESS.md#does-inherited-learning-change-a-life) to replay an individual’s life with its inherited learning removed at admission. Follow the [same cross through three possible seed outcomes](docs/HEADLESS.md#one-seed-three-outcomes).

Under **Learning across generations**, compare how much of a parent’s learning each kind of connection can retain. These fractions evolve. [A change in the reward](docs/CONTEXT-LEARNING.md#when-inheriting-more-hurts) can reverse the advantage of retaining more. Working memory always starts fresh.

Select a creature and compare **Inherited** with **Living**. White rings mark cells added during life. A mint arc shows a bud's progress through its growth time. An obstacle can prevent the next bud from emerging. A narrow chain can bend at its joints. A [brace can appear or disappear](docs/INHERITED-SHAPE.md#a-brace-can-appear-or-disappear) between two cells, letting an entire branch flex or stiffen. Each segment carries an ordinary organ, such as a swimmer, eye or light collector. A mutation can copy a segment, change its proportions, change its function or remove a tip. A creature can also add or lose cells during life. Its offspring inherit the plan, including any new mutations.

Choose **Linked successive builds** under **Find an organism**. In **Growth sites**, track the site with a link between builds. Cyan lines mark springs joining consecutive growths. [Watch what happened to a new jet and eye](docs/DEVELOPMENT-TIMING.md#building-on-previous-growth) when one animal grew from an earlier branch.

Coral connections in a selected body are [muscles](docs/CONTRACTILE-SPRINGS.md). They brighten and thicken with activation. Choose a row under **Muscles** to follow the creature and highlight the same connection in the water and the two drawings. Choose it again to clear the highlight. A muscle can spend energy holding tension without shortening. The inspector reports those two costs separately.

**Reshaped at birth** in the organism finder shows [changes in inherited shape](docs/INHERITED-SHAPE.md). A gold link marks a change to resting geometry. A gold ring marks a cell that gained material from a neighbor. The inherited and living drawings use the same scale.

In a recording, [Trace ancestors](docs/BRANCH-EVIDENCE.md#follow-a-recorded-line-backward) takes you back through observed births. Choose either parent at a cross. The map shows where each organism was actually seen. A missing parent ends that path.

**Diverging forms** tracks inherited differences that persist across generations. An established split needs continuing reproduction on both sides. Each pair counts once even when both forms have diverged from an earlier one. New pairs can arise repeatedly among descendants of a single survivor. See [the branch audit](docs/BRANCH-EVIDENCE.md). The observations include both parents after pollination. A cell mix describes inherited cell roles and ignores shape. Neither measure proves reproductive isolation. No new organisms are added to rescue an extinct population.

To watch a split over time, open **Ecosystem → Compare ranges** and pin a pair. You can also choose two living forms from individual inspectors under **Inheritance**. The comparison follows their current members as generations turn over, even if the survey lists different partners. In [Activity](docs/BRANCH-EVIDENCE.md#activity-among-neighbors), select a percentage to follow a member showing that observation. [Two branches from the same parent](docs/BRANCH-EVIDENCE.md#two-siblings-two-distant-populations) illustrate how their ranges can separate.

## Keep a world running

Use **Worlds → Save current world** to create a compressed `.ngz` checkpoint. **Load a world** restores the physical state, brains, learning histories, random stream and drifting offspring, then pauses for inspection. A CPU save can also run in Node. A WebGPU save requires a compatible browser or the optional native WebGPU runner. A save can be hundreds of megabytes. Allow extra memory for both worlds when loading.

Use **Worlds → Open recording** to explore a [time series of observations](docs/HEADLESS.md#inspect-a-recording) in a `.ngv` file. Scrub to a tick, enter a body ID, follow relatives and compare the same two forms across samples. Closing the recording returns to your paused world. Keep the original `.ngz` saves for continuing the simulation.

**Worlds → Browser recovery** can keep two recent saves of a local world. Turn it on for that world to save immediately and then about every five minutes while the world changes. Use **Save now** before closing a tab. To return after a restart, open the same address in the same browser profile and choose **Restore paused**. If the latest copy fails, the loader tries its backup. Turning recovery off keeps existing saves. Delete them from the same panel.

The browser may suspend background work or reclaim storage. Allow temporary space for a third copy during a write. Recovery briefly pauses physics. Use exported files for permanent archives. The standalone HTML version can share browser storage with other local HTML files. Only enable recovery there if you trust those files. The macOS launcher normally uses port 8754. If that port is busy, its temporary address has separate storage.

The simulation worker advances every body, even out of view. The camera can move between completed ticks. The lower corner reports actual simulation ticks per wall-clock second. A simulated second always takes 60 ticks. The 1×, 2× and 4× buttons request 60, 120 and 240 ticks/s. If a step already takes over 16.7 ms, all three settings may run at similar speeds. At 2× and 4× the worker limits routine display updates to 30 per second. It still simulates every tick. Pause to see the latest complete state. To measure a steady camera, try `node scripts/bench-viewer.mjs --scale 4 --speed 4 --ticks 240 --steady` and repeat with `--speed 1`. The browser or operating system can suspend a background tab.

While a local world is playing, click the **crossed-out eye beside 4×** to [run without rendering](docs/RENDERING.md). Once you see **Running in the background**, the local launcher runs the full simulation at maximum speed. You can close the tab and reconnect at the same address in the same browser profile. Keep the launcher open and the computer awake. Press Escape or **Return to world** to watch at the previous speed. **Pause and return** stops at a complete tick. If the counter asks you to keep the tab visible, the simulation is still running inside the browser.

For long experiments, use the [headless runner](docs/HEADLESS.md) with automatic checkpoints. Add `--viewer` to open the same running world from a private local link. You can close the tab and reattach later. The runner accepts changes to the environment at specific ticks, including changes supplied during execution. The [recording script](scripts/record-basin.mjs) captures a fresh run or continues from a save. See [large-world performance and observations](docs/LARGE-WORLDS.md) for measured results and reproduction commands.

## Project map

- [Observatory](sim-server/public/observatory/) contains the habitats, rendering, WebGPU fluid solver, instruments and controls.
- [Shared engine](sim-server/public/full-sim/js/) contains the organism classes, neural control, reproduction, physics and world stepping used by both browser views and the [Node harness](node-harness/README.md).
- **Environment → Research tools** opens the classic simulation, GPU lab, mesh lab and interaction lab. The [optional simulation server](sim-server/) is separate from the browser-only Observatory.
- [Earlier designs and comparisons](docs/OBSERVATORY.md) documents the first prototype and the ideas behind it. [Workstreams](WORKSTREAMS.md) maps changes to source files and tests.

## Reproduce a run

Use Node.js 22.12 or newer. These checks need no installed packages.

```sh
node --test node-harness/tests/*.test.mjs
node --max-old-space-size=12288 scripts/run-world.mjs --out ./runs --scale 8 --seed 1321 --ticks 1200
```

The run writes progress and a resumable checkpoint under its own subdirectory. The test suite also compares short deterministic continuations. For browser checks, install Chrome and the server package's development dependencies. The static Pages build replaces only the contents of `dist/labs`.

```sh
npm ci --prefix sim-server --ignore-scripts
node scripts/build-lab-pages.mjs
node scripts/check-observatory.mjs
node scripts/bench-viewer.mjs --scale 8 --ticks 36
node scripts/bench-flow.mjs
node scripts/bench-world.mjs
```

## Build one offline file

This optional build inlines the simulator, styles and artwork in `dist/Neurogenesis.html`. Open it directly in a browser. Rebuild after updating the source. **Field guide** shows the rules in use for the current world or recording. You can [replay a measured bite](docs/FANG-LOADS.md#did-sliding-matter) offline. The separate research apps are available in the server and Pages versions.

```sh
npx --yes esbuild@0.25.12 sim-server/public/observatory/app.mjs --bundle --target=es2022 --format=iife | node scripts/build-offline.mjs
```
