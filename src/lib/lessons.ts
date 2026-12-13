import { apply, inverse, type Goal } from './cube.ts'
export const stages = [
  {
    title: 'Basic cross',
    color: '#57e5bd',
    guide:
      'Solve the four white edges on the bottom. Match each side sticker to its centre before inserting. Check the front, right, back and left centres in that order.'
  },
  {
    title: 'Basic F2L',
    color: '#ac99ff',
    guide:
      'Solve a white corner and its matching middle edge together. The two side colours tell you which slot to use. These exercises leave one pair out so you can check that the other three stay intact.'
  },
  {
    title: '2-look OLL',
    color: '#ffd664',
    guide:
      'Orient the last layer. First make a yellow cross, ignoring corners. Then count the yellow corners on top and check which way the other yellow stickers face. Skip a look if it is already complete.'
  },
  {
    title: '2-look PLL',
    color: '#ff9077',
    guide:
      'Permute the last layer. First arrange the corners, then cycle the edges. Look for matching corner stickers on the same side (headlights). Finish with a U adjustment to line up the centres.'
  }
]
const sune = "R U R' U R U2 R'",
  anti = "R U2 R' U' R U' R'"
const line = "F R U R' U' F'",
  elbow = "F U R U' R' F'"
const ua = "R U' R U R U R U' R' U' R2",
  ub = "R2 U R U R' U' R' U' R' U R'"
export const goals: Record<Goal, string> = {
  cross: 'White cross',
  pair: 'First two layers',
  edges: 'Yellow cross',
  orient: 'Yellow face',
  corners: 'Aligned corners',
  solve: 'Solved cube'
}
export function lesson(goal: Goal, title: string, tip: string, alg: string) {
  const moves = alg.split(' ')
  // Break up irrelevant pieces so finishing the cross does not solve the puzzle.
  const end = goal === 'cross' ? apply("R U R' L' U2 L U F' U' F".split(' ')) : undefined
  return { goal, title, tip, moves, start: apply(inverse(moves), end) }
}
export const courses = [
  [
    lesson(
      'cross',
      'Align a white edge',
      'Find the white–green edge on the top right. Turn the top clockwise to line green up with its centre. Turn the front twice to send white to the bottom.',
      'U F2'
    ),
    lesson(
      'cross',
      'Insert from the side',
      'Look at the front-right edge. The white sticker faces right. Turn the front clockwise to drop it into the cross without moving the other white edges.',
      'F'
    ),
    lesson(
      'cross',
      'Protect a solved edge',
      'Track the white–green edge, then the white–orange edge. A half turn of each face brings both home. The second turn leaves the first edge in place.',
      'F2 R2'
    ),
    lesson(
      'cross',
      'Plan all four edges',
      'All four white stickers face up. Work clockwise around the sides, checking each edge against its centre. Plan all four half turns before moving.',
      'F2 R2 B2 L2'
    )
  ],
  [
    lesson(
      'pair',
      'Insert on the right',
      'Find the white, green and orange corner beside its edge. Lift the right slot, slide the pair across the top, then lower the right face to restore the cross.',
      "R U R'"
    ),
    lesson(
      'pair',
      'Insert from the front',
      'The pair is joined on the other side of the slot. Open the slot with the front face, slide the pair in and close it. Watch the white sticker move to the bottom.',
      "F' U' F"
    ),
    lesson(
      'pair',
      'Set up a pair',
      'Line the pair up with the empty front-right slot. The top turn sets the position, then the three-turn insert preserves the other slots.',
      "U R U' R'"
    ),
    lesson(
      'pair',
      'Separate and reconnect',
      'The pieces touch but do not form a solved pair. Use the first three moves to separate them. Reposition the top layer and finish with the right insert.',
      "R U' R' U R U R'"
    )
  ],
  [
    lesson(
      'edges',
      'Line',
      'Ignore the corners. Hold the two yellow edges horizontally. Turn the front, perform the four middle moves and undo the front turn.',
      line
    ),
    lesson(
      'edges',
      'L shape',
      'Hold the two yellow edges at the back and left. The four inner moves are the inverse of the line trigger. Restore the front to finish the cross.',
      elbow
    ),
    lesson(
      'edges',
      'Dot',
      'No yellow edges face up. Use the line sequence, turn the top halfway, then use the L sequence. Check the edges after each group.',
      line + ' U2 ' + elbow
    ),
    lesson(
      'orient',
      'Sune',
      'One yellow corner faces up at front left. The yellow sticker of the front-right corner faces forward. Repeat the right lift twice, finishing with a double top turn and a drop.',
      sune
    ),
    lesson(
      'orient',
      'Anti-Sune',
      'The only yellow corner on top is at back right. This time begin with the double top turn. Follow the same corner as the right face rises and falls.',
      anti
    ),
    lesson(
      'orient',
      'Headlights',
      'The two back corners face up. The two front yellow stickers point toward you. Use the down turns to temporarily move a bottom corner out of the way.',
      "R2 D R' U2 R D' R' U2 R'"
    ),
    lesson(
      'orient',
      'Chameleon',
      'Two adjacent corners face up on the right. The other yellow stickers point in opposite directions. Chain Sune and Anti-Sune with a reverse top turn between them.',
      sune + " U' " + anti
    ),
    lesson(
      'orient',
      'Bow tie',
      'Two diagonally opposite corners face up. Hold them at back left and front right. Watch how the front and back turns twist the other two corners.',
      "R' F R B' R' F' R B"
    ),
    lesson(
      'orient',
      'Pi shape',
      'No yellow corner faces up. Find the matching yellow headlights on the left. Use the double right turns to keep the pattern in view.',
      "R U2 R2 U' R2 U' R2 U2 R"
    ),
    lesson(
      'orient',
      'H shape',
      'None of the corners face up. Both the left and right sides have yellow headlights. Alternate the top turns carefully and finish with a half turn on top.',
      "R U R' U R U' R' U R U2 R'"
    )
  ],
  [
    lesson(
      'corners',
      'Adjacent corners',
      'One pair of headlights is on the left. Hold it there and use the T permutation to swap the two right corners. Ignore edge placement until the corners line up.',
      "R U R' U' R' F R2 U' R' U' R U R' F'"
    ),
    lesson(
      'corners',
      'Diagonal corners',
      'There are no headlights. Use the Y permutation to swap diagonal corners. Recheck all four sides before starting the edges.',
      "F R U' R' U' R U R' F' R U R' U' R' F R F'"
    ),
    lesson(
      'solve',
      'Ua permutation',
      'Keep the solved bar at the back. The front edge belongs on the right. Cycle three edges using right and top turns.',
      ua
    ),
    lesson(
      'solve',
      'Ub permutation',
      'Keep the solved bar behind you. The front edge belongs on the left. Use the reverse cycle, beginning with a right half turn.',
      ub
    ),
    lesson(
      'solve',
      'H permutation',
      'All four edges belong on opposite sides. Use half turns of the top between right turns. The four corners return to their original positions.',
      'R2 U2 R U2 R2 U2 R2 U2 R U2 R2'
    ),
    lesson(
      'solve',
      'Z permutation',
      'Front and right edges exchange places, as do back and left. Use two Ua cycles with a reverse top turn between them, then realign the top.',
      ua + " U' " + ua + ' U'
    )
  ]
]
export type Lesson = ReturnType<typeof lesson>
