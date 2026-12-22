# Who else fed the animal I’m watching?

At tick 18,103 of Archipelago 1341, #26620 received energy from both #28252 and #28723. At the same time #28252 supplied #28723. Following just one connection makes #28723 look like either a supplier or a recipient. It was both.

![The two suppliers sent 0.059 and 0.014 energy to #26620. A violet arrow shows 0.059 moving between them.](images/linked-suppliers.png)

Choose **Ecosystem → Find an organism → Living grips → Receiving from two linked suppliers now**. Select a match and open **Organism → Living grips**. The upper arrows belong to the selected individual. **Between partners** shows the connections between its neighbors. Select **Watch pair** to follow those two. The arrows report this tick in both live worlds and recordings.

* A violet arrow shows energy sent between the neighbors. Both directions can be active on different cells. Opposing transfers stay visible even if they cancel out.
* A blue arrow points toward the cells that were [cleaned](WASH-AND-FLOW.md). **Wash** gives the drop in surface load summed across the touched cells. A **Trace wash** removed less than 0.0001. Hover over a wash for the precise amount. Clearing an equal concentration from a larger cell takes more energy.
* **Attached** means no transfer or cleaning occurred on those grips this tick. A quiet connection appears in the diagram but cannot make the finder match.

An exchanging cell has just one partner. Its incoming energy cannot cross another grip until it has circulated to another cell. Seeing three simultaneous arrows does not tell us which source funded the outgoing flow.

## How often do these connections form?

For each recorded tick, count each animal getting energy from at least two different suppliers once. Among those observations, how often did at least two suppliers also exchange energy that tick? Count the observation once even when several pairs qualify. These are repeated observations of the same animals, so sustained encounters weigh more. The last column counts distinct animals instead.

| Archipelago and observation window | Linked observations | Share | Distinct recipients with the link |
| --- | ---: | ---: | ---: |
| 24× 1341, ticks 601–24,000 | 81,167 of 1,032,117 | 7.86% | 747 of 4,449 |
| 12× 1338, ticks 18,001–30,000 | 4,641 of 92,045 | 5.04% | 28 of 418 |
| 12× 1339, ticks 18,001–30,000 | 6,653 of 68,610 | 9.70% | 30 of 324 |

The histories used adaptive rhythms and rules 168. In 1341 there was at least one match on 20,037 of the 23,400 ticks. Records for the opening 600 ticks have only aggregate transfers. All 79 subsequent blocks across these windows agreed with their recorded totals and the live grip lists at block ends. Ten files lacked independent checksums from an earlier study. A transfer can occur just before release within a step, so the history and displayed frame may differ between boundaries.

## When the recipient changes

For a given recipient and two named suppliers in 1341 there were 2,045 uninterrupted episodes. The median lasted 13 ticks. In 473 episodes somebody in the trio paid to clean another member. In only 13 episodes did a wash immediately lift an inactive cell above zero activity. A smaller change can still matter over time.

Following the same three IDs regardless of direction tells a different story. In region 24, #26158, #30644 and #30935 had a linked recipient every tick from 19,112 through 21,439. The recipient switched ten times. #26158 received from the other two on 2,043 ticks, #30935 on 160 and #30644 on 125. All 1,404 washes during those 2,328 ticks went from #26158 to #30644. The cleaner spent 30.27 energy. None of those washes immediately brought an inactive cell back online.

## A near-invisible wash

![At tick 23,720, #45207 washed 0.0014 off #47819. Only a trace came off in the opposite direction.](images/linked-wash.png)

At ticks 23,705–23,875, [#47618](GRIP-SUPPLY.md#the-next-3000-ticks) received from both #47819 and #45207. Its suppliers also exchanged energy. Over their 252 ticks of exchange, #47819 washed #45207 on 189 ticks. The reverse wash occurred on 146 ticks. The more frequent cleaner spent only 0.000177 energy compared with 1.497 in the other direction. The counts alone hid an 8,400-fold difference in work.

At 23,720, #47819's eye sent 0.240 energy into #47618's chloroplast. On a separate grip #45207's chloroplast sent 1.002 into #47618's swimmer. Both suppliers used a different chloroplast on their shared grip. #45207 sent 0.250 energy there. Its wash took 0.001406 off #47819, which removed just 0.000000113 in return. At 23,876 the suppliers lost their grip on each other. Both were still feeding #47618.

## Who survived?

After 24,000 the suppliers continued feeding #47618 for another 488 ticks, sending 112.27 and 48.91 respectively from #45207 and #47819. Both suppliers survived through 27,000. #47618 was gone by then. Neither parental role produced an admitted offspring for #47618 in the observed window.

All ten living animals whose net imports exceeded their own light and meals at 24,000 were gone by 27,000 with no offspring admitted. The preceding [cohort](GRIP-SUPPLY.md#the-next-3000-ticks) had two parents in its next 3,000 ticks. A large fraction supplied by neighbors can also mean that an animal is finding very little food. These are small, selected groups. Endpoint survival alone cannot tell us how long an animal would have lived if those grips had stayed closed.
