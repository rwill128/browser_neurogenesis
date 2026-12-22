# Body shapes by region

In **Ecosystem → Regions → Compare body shapes**, the rows show residents in their actual poses at one shared scale. Select any current animal to follow it. For two specific places, open **Compare regions**, choose A and B on the map and select **See body shapes in A and B**. This view includes every age group.

![Two regions at ticks 21,000 and 48,000. Open channel 29 has larger radial bodies by the second observation. Channel 34 retains smaller forms.](images/regional-forms.jpg)

## What changed in this world?

At tick 21,000 in 12× Archipelago 1333, Open channel 29 had 326 residents with a median of 12 cells. At 48,000 it had 355 with a median of 17. Several animals had a ring of limbs around a central mass. The same sample includes single cells. In Open channel 34, the population rose from 728 to 840, but the median fell from seven to six.

Following #32515 in the later sample opens a 16-cell body with an inherited eight-arm pattern and 19 planned cells. Select #6770 on the gold row to go back to the 16-cell body that grew from an 11-cell plan. A living cell count can conceal very different developmental histories. The two individuals are independent examples.

## Four living generations at tick 60,000

The contrast between Open channels 29 and 34 persisted. Of 6,151 residents, 476 occupied channel 29 with a median of 17 cells. Channel 34 had 914 with a median of six. Across the world 461 animals had four or fewer cells. Of those, 378 had a larger inherited plan.

![Two lineages in 12× Archipelago 1333. Both rows show four living generations from the same tick at the same scale.](images/two-branches.jpg)

Choose **Deep basin 6** and **Deep basin 23** in the gallery. At tick 60,000 every resident in both areas has all recorded ancestry weight from the same initial organism. The two parents at left both appeared on tick 55,372 and each still has all eight cells in its inherited plan. #50049 developed from a pollinated seed and #50050 from a direct birth. The next three births shown in each row were direct.

The live and inherited arrangement of tissue types and spring connections repeats through four generations in each row. The upper family has ten springs, the lower twelve. A fifth living generation in the upper family, #57460, has another mouth in place of a chloroplast. These snapshots show body geometry at a common scale. The line of descent crosses region boundaries, and the habitat shown for each animal is its current location.

These two examples were chosen after examining the world. A broader check used eight-cell plans at ages 2,400 through 4,639. The live median ratio of short to long body axes was 0.21 in basin 6 (12 animals) and 0.73 in basin 23 (24 animals). The inherited plans were already different at 0.19 and 0.83. Related families share much of their history. The comparison does not isolate local selection from settlement and dispersal.

## How to compare times

1. **Draw again** changes the sample without changing the world. **Keep sample** retains the page of up to six regions. Gold marks that sample even if you seek backward.
2. Close the gallery and let time pass, or seek to another frame of a [recording](HEADLESS.md#build-a-recording-from-existing-checkpoints). Reopen it to see the same regions in the original order, even if one emptied out. **Current only** returns to browsing.
3. In a recording either row can open the individual at the exact displayed tick. In a live world the older row is a picture. The live simulation pauses while the dialog is open in a local tab. A linked background runner can keep advancing. If a selected individual has died since the last frame, the viewer refreshes the sample.
4. **Clear saved sample** releases the page. Changing worlds or opening or closing a recording clears it too. It is local to this session and separate from a population census, the regional mark and the checkpoint file.

## What is measured

The count and median include all living bodies assigned to the region at the end of the tick. The median is the midpoint of the two central cell counts for an even number of residents. Dormant seeds, isolated debris and vacant sites in a plan count as zero residents. The samples use live springs and cell radii. A minimum dot size keeps tiny cells legible. The rule above the rows shows distances between cell centers.

The viewer ranks residents using a deterministic mix of the world seed, individual ID and draw number, independent of age, size and the ordering of the population. Each region displays the first eight by that rank. Keeping the same draw preserves a survivor's rank but arrivals, departures and deaths can change the selected animals. Rows compare local populations. Columns do not link individuals or families.

The summary counts every resident while reading geometry on demand for at most 48 in the current frame. The kept page owns copies of the selected coordinates and links. It holds no references to live cells, recycled display buffers or old recording frames. Tests compare results on identical live and recorded packets, including a wrapped animal, discarded links and different kinds of weapon.

At tick 51,000, sampling 48 animals from 5,021 residents took a median 2.05 ms and 2.60 ms at the 95th percentile. We timed the sampler in Node over 100 draws after 20 warmups using the actual recording. No body retained a decoded mesh. Opening the file, loading a tick and drawing the thumbnails take additional time. Sampling runs only when requested.

We checked the two-region comparison in a real five-frame recording of the above world, at desktop width and at 390 pixels. Seeking from 21,000 to 48,000 preserved the saved specimens. Selecting the earlier row opened #6770 at 21,000. The 48,000 checkpoint also opened as a running world and retained the sample across a manual step. A separate 12× Chrome conversion of 1337 preserved all six recorded ticks through 18,000, including #8015's living grip with #7235. The samples omit events between saved ticks.
