# Spaced repetition redesign

Seek out weaknesses until even the hardest available practice becomes easy. Then test whether that learning lasts.

The [scheduler](src/lib/schedule.ts) separates **what to practise next** from **what earns a badge**.

## Progression and grading

Keep **12 badges per set**. Each mode offers **Masked → Full colour → Shuffled** in suggested order. Start with Correctness. Earning it unlocks the other three modes for that set and sticker choice. Lock the settings for the entire round.

| Mode | Passing criterion |
| --- | --- |
| Correctness | Perform a listed solution unaided, at any speed. |
| Recognition | Make the first turn within the target milliseconds after reveal. |
| Execution | Meet or exceed the target turns per second (TPS). |
| Combined | Meet all three criteria on the same attempt. |

A wrong sequence, a correction after a wrong move or a hint is a miss in every mode. Keep the turn record for replay. Exclude both timing samples from results, scheduling estimates and suggestions. On a correct attempt record both measures when available and grade only the selected skills. Keep listed alternatives, free-face alignment and permitted insert variations.

## Scheduling

Aim for **roughly 35% predicted misses** while difficult cases remain. Treat this as a hypothesis to test. Reconsider the mix after every attempt. Never raise a target or force errors to meet a quota.

Suppose four of 41 cases have a 75% chance of a miss and the rest are reliable. Nine appearances of those four in a round of 20 yield about seven expected misses. As each improves, concentrate on the remaining weaknesses. When none remain, probe for forgotten cases.

- Share practice history in both directions across all sets with the same case. Match the saved lesson ID, setup, solution, goal and grading rule against the current case and its listed alternatives. Introduce new cases early. Track each skill and sticker choice separately. Badge credit stays with the set that earned it.
- Estimate risk from recent outcomes, time since unaided recall and success after increasing delays. Space retries with other cases. Give a quick successful retry less weight than a successful recall tomorrow.
- Reserve opportunities for unseen and neglected cases. As misses disappear, rotate through the whole set, favouring cases with the least evidence of lasting recall.

**During Correctness**, prioritise eligible cases in this order.

1. Revisit actual move errors and cases that needed hints.
2. If no failures are due, favour the slowest recognition times. Hesitation can signal uncertainty even on correct attempts.
3. Once recognition is within target across the set, favour cases with the lowest TPS.
4. When both speeds meet their targets, prioritise retention checks.

Neither timing measure can spoil a perfect Correctness round. Timed modes prioritise risk against their selected goal. Combined prioritises the risk of missing any criterion.

## Personal starting goals

Use correct, unassisted attempts during Correctness to show provisional targets. Until enough evidence exists, compare cases with the learner’s own pace. Avoid universal cutoffs.

Take the slowest recognition and lowest measurable TPS from each of the learner’s last five perfect Correctness rounds, or fewer if available. Suggest the median of each series. This estimates a pace the learner has sustained over a whole round. Show the sample size and case coverage. Leave unsupported estimates unset.

When Correctness is earned, offer both suggestions for confirmation. Fast learners can raise the difficulty immediately. Others can keep the same goals indefinitely. Freeze accepted targets for the badge challenge while the schedule continues adapting.

## Badge meaning and next goals

Default to **five perfect rounds of 20**. Rounds need not be consecutive. Learners choose the required count. Courses specify round length. Partial rounds inform scheduling only. Report coverage alongside the award without imposing another condition. Group misses by case in each session report. Count a problem once even if both timing goals were missed. Link each case back to its lesson.

> **Recognition · Shuffled · 1,600 ms**
>
> Your five perfect rounds covered 39 of 41 cases across four days. You recognised 27 again after at least a day. Try the two untested cases before lowering your target.

Highlight recent misses and gaps. With broad, sustained success, suggest a faster goal supported by recent rounds. After earning all badges, learners can start a harder challenge manually. Show which counters would restart and require confirmation. Preserve prior awards, targets and learning history.

## Timing

- Count the first turn after reveal for recognition, including a free U adjustment. Exclude opening alignment from TPS. Divide quarter-turn intervals by elapsed seconds from the first algorithm turn to the last. Three turns span two intervals.
- A single-turn solution contributes correctness and recognition only. With one such solution in 20 correct answers, calculate TPS from 19. A whole round without measurable speed cannot earn an Execution or Combined badge. Missing or coincident timestamps on a multi-turn solution cannot prove speed either.

## Scheduling details

Use the last 12 observations per case and sticker choice. Re-evaluate measured times against the active goals for scheduling. Keep the original goals on each recorded attempt for grading. After a miss, allow at least one intervening case where possible, then widen the gap after successful retries. Repeated failures keep a case in rotation even after several quick successes. Use the number of misses in the window divided by 12 as a floor for estimated risk, clearing that floor on a successful recall after at least a day. Elapsed days raise the priority of older cases. Every fifth problem reserves space for coverage. When both a high-risk and a low-risk review are available, keep 30% as the threshold for a weak case and weight selection toward 35% expected risk. These estimates need validation against actual learners.

## Validation

Compare delayed first-attempt success and practice minutes per retained case with today’s scheduler. Test rapid and gradual improvement, long breaks and set expansion. Rebuild progress from recorded attempts and saved settings after clearing the projection cache.
