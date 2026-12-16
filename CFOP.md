# Learn CFOP with a Bluetooth cube

CFOP is often called the Fridrich method. Its four stages are **Cross**, **First two layers**, **Orientation of the last layer** and **Permutation of the last layer**. Work through the cases in **Learn**, then try each without the solution visible. The practice goal checks the pieces, so an alternative sequence can succeed.

## Before your first turn

Hold yellow up, green towards you and orange on your right. In virtual practice, follow the centres and stickers on the screen. The physical sticker pattern can be anything. For a full physical solve, start with the real cube solved.

A centre has one colour, an edge has two and a corner has three. The centres tell you where the other pieces belong. A white–green edge belongs between the white and green centres.

| Letter | U | R | F | D | L | B |
| --- | --- | --- | --- | --- | --- | --- |
| Face | Up | Right | Front | Down | Left | Back |
| Centre | Yellow | Orange | Green | White | Red | Blue |

Read moves from left to right. A bare letter means a clockwise quarter turn **looking directly at that face**. A prime reverses it. A 2 means a half turn. For example, in `U F2`, turn the top once clockwise, then turn the front twice. A smart cube reports those as three quarter turns.

Try **Follow along** on the first lesson. Turn U and watch the highlight move to F2. Turn F once in either direction, then repeat it in the same direction to finish. If you miss a move, follow the undo prompt to get back on track. Use D2 or **Reset to start** to try again. You can also open this view from **Review lesson** during practice.

## Learn six triggers

A trigger is a few turns you learn to do as a single gesture. Open **Learn → Triggers** and try the right insert. Start slowly, say “lift, flick, lower” and watch the white corner enter the front-right slot. Use **Reset to start** to repeat it without setting up your physical cube.

| Trigger | Moves | Cases containing it | Example 1 | Example 2 |
| --- | --- | ---: | --- | --- |
| Right insert | `R U R'` | 10 | Separate and reconnect | Sune |
| Reverse insert | `R U' R'` | 10 | Anti-Sune | Diagonal corners (Y) |
| Reverse sexy | `U R U' R'` | 6 | L shape | Ua permutation |
| Sexy move | `R U R' U'` | 5 | Line | Adjacent corners (T) |
| U2 insert | `R U2 R'` | 4 | H shape | Chameleon |
| Sledgehammer | `R' F R F'` | 1 | OLL 33 (bonus) | Diagonal corners (Y) |

These counts use the 24 algorithms in the basic course. Each exact sequence counts once per case, even if the algorithm uses it twice. For more on the names and motions, see the [Level 0 trigger guide](https://levelcero.com/en/triggers/).

**Sledgehammer** introduces front turns. Bring the right face down with `R'`. Use your right forefinger for `F`. As you bring the right face back up with `R`, free your right thumb to do `F'`.

Try it alone, then play the first four moves of the bonus OLL 33 lesson. You’ll see the exact starting position from the isolated drill. Finish with Sledgehammer. The Y permutation ends with the same eight moves, so you can reuse both gestures.

Try comparing the two yellow cross examples. Both start with F and finish with F′. For a line, the four turns in between start on the right face. For an L shape, they start on top. Play each highlighted sequence, predict what the final F′ will do, then step forward to check.

## 1. Build a white cross

[Open the first example](tests/baselines/darwin-arm64/learn/001-cross.png). Find white on the upper-right edge. Its second colour is green. Predict where it will land after U. Step forward once and check the green sticker against the front centre. F2 sends the edge to the bottom. Look in the mirror below the cube to check the white cross. The row reflected closest to you belongs to the green front face.

For each remaining edge, decide where it belongs before turning.

- **White faces up.** Move the top until the other sticker matches the centre below it. Turn that face halfway.
- **White faces sideways in the middle layer.** Try a quarter turn that drops it into place. The side insertion lesson shows one example.
- **The edge is trapped or flipped on the bottom.** Bring it out, move it clear of the working face and restore any cross piece you displaced.

A white plus alone can be misleading. Check that all four side stickers also match their centres. Practise planning two edges, then all four before your first turn.

## 2. Solve the first two layers in pairs

[Study a right insertion](tests/baselines/darwin-arm64/learn/004-pair.png). Look for the white–green–orange corner and the green–orange edge. Their home is the front-right slot. The four **Basics** drills isolate the last pair so you can see if your insertion disturbs another slot.

1. Find both pieces. If one is trapped in an unsolved slot, lift the slot, move the piece clear on top and restore the cross.
2. Pair the pieces. Try to make a small block whose touching side stickers match. If they are joined incorrectly, hide one piece with a side turn, move the top and undo the side turn.
3. Watch the pair during `R U R'`. The first turn opens the slot, U feeds in the pair and the last turn restores the cross. In the mirrored case use `F' U' F`.
4. Check both rows on the sides. Repeat for all four slots on a full solve. Keep the same grip when tracking Bluetooth turns. Use the corresponding faces for slots on other sides.

### From one pair to four

Open **Learn → F2L → Fridrich**. Start with 18 and 11, the two inserts highlighted in [Fridrich’s advice](https://ws2.binghamton.edu/fridrich/f2l.html). In 18 the edge is across the top from the corner. Watch the first turn of `F' U' F` bring the corner into the edge’s path. In 11 the pieces touch. Try Sledgehammer and watch how the last turn restores the cross. If the piece you want is stuck in the front-right slot during a solve, use `F' U F` to bring it up. Check where its partner will land first.

The [numbered table](https://ws2.binghamton.edu/fridrich/Mike/middle.html) uses a white cross on top. We keep the front-right slot and put white on the bottom by exchanging U with D, F with R and B with L. Turn directions stay the same. Compare **5a** with **5b**, then **14a** with **14b**. They solve the same target pair in different ways. Time each with **Practise this case**.

Try **Mirrors** when the stickers face the other way. Reflecting swaps front with right and back with left, and reverses each quarter turn. Cases 2, 5 and 7 already cover their own reflections. **Learn → Spaced → Full F2L** uses one solution per position, taking the first alternative for 5 and 14. It covers 22 originals and 19 reflections over successive 20-problem sessions.

**Worked solves** follows [seven routes from one scramble](https://ws2.binghamton.edu/fridrich/examples.html). The trainer uses the same moves with its usual centre colours. Each route starts immediately after its cross. Expand **Starting scramble and cross** to see how it got there.

- **Cross I** has three routes. Compare the first slot chosen on each. In Route 1 the bottom face moves partway through. Play the last two blocks together and check when all the side colours line up. In **Follow along**, the written `D2` counts as a move. Use **Reset to start** to retry.
- **Cross II** has three openings. Stop after the last numbered block and try to find your own finish. Fridrich leaves the remaining pairs to the reader. Blocks labelled **Trainer finish** supply one way to complete them. In timed practice any complete F2L succeeds.
- **Cross III** has one route. During the first three turns, try to locate the pieces for the second slot before watching the next block.

For the extracted move lists and how to reproduce them, see [algorithm sources](data/README.md).

## 3. Two-look OLL

Orientation means getting yellow stickers onto the top. Side colours can still be out of order. Each look starts with recognizing the current pattern. Skip a look when its goal is already met.

**First look — edges.** Ignore the corners. A line goes horizontally, an L goes at the back and left, and a dot has no yellow edge on top. For the dot, try the line sequence, U2 and the L sequence. Recheck the yellow cross.

**Second look — corners.** Keep the cross. Count the yellow corners on top, then inspect the side stickers.

| Count | What to look for | Lesson |
| --- | --- | --- |
| 0 | Yellow headlights on one side or two opposite sides | Pi or H |
| 1 | A single yellow corner and the direction of the other three yellow stickers | Sune or Anti-Sune |
| 2 | Adjacent corners with the other yellows together or pointing apart | Headlights or Chameleon |
| 2 | Diagonally opposite corners | Bow tie |
| 4 | Solid yellow top | Continue to PLL |

For Sune, put the lone yellow corner at front left and look for yellow on the front of the front-right corner. Try `R U R' U R U2 R'`. If the side sticker points the other way, compare with Anti-Sune in the library.

## 4. Two-look PLL

All six PLL cases start with a solid yellow top. Permutation moves pieces to their final locations while keeping yellow on top at the end of each sequence.

After **H shape**, the tenth OLL case, a U gesture starts **2-look PLL**. The first two cases practise T-perm (adjacent corners) and Y-perm (diagonal corners). Select **2-look OLL** to return to **Line**. A checkmark means you have practised every case in that stage. [See the transition](tests/baselines/darwin-arm64/last-layer/README.md).

**First look — corners.** A pair of headlights means the two top corner stickers on one side have the same colour. Ignore the edge between them. With one pair, put it on the left and use the adjacent-corner lesson. With none, use the diagonal case. With headlights on every side, align the corners to their centres with a top turn.

**Second look — edges.** Look for a complete row matching its centre. If there is one, use it as the back reference and follow the front edge. In Ua it belongs on the right. In Ub it belongs on the left. With no complete row, use H for opposite swaps or Z for adjacent swaps. The Z lesson combines two familiar cycles so it works with face turns alone.

Finish by aligning the top and checking all six faces. The library shows each case in its teaching orientation. During a physical solve, translate the algorithm to the corresponding faces if the case is rotated. The app cannot infer a whole-cube rotation from face turns.

## A short practice session

Try one case slowly. Pause before each move and predict where one piece will land. Repeat it from memory in **Practice**, then check **History** and step through your turns. When you can identify and solve the case consistently, look for it during a full solve.

For additional reference, compare the recognition diagrams in J Perm’s [beginner OLL](https://jperm.net/algs/2look/oll) and [beginner PLL](https://jperm.net/algs/2look/pll) guides.
