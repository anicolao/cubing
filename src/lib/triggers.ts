import { apply, inverse } from './cube.ts'
import { courses, lesson, type Lesson } from './lessons.ts'

// Supplemental algorithms are untimed and have no saved course ID.
type Example = [stage: number, index: number, cue: string] | [lesson: Lesson, cue: string]

function resolveExample(example: Example) {
  if (example.length === 2) return { lesson: example[0], cue: example[1], source: null }
  const [stage, index, cue] = example
  return { lesson: courses[stage][index], cue, source: { stage, index } }
}

// Count whole notation tokens. In particular, U and U2 are different moves.
export function occurrences(moves: string[], pattern: string[]) {
  return moves.flatMap((_, i) => (pattern.every((m, j) => moves[i + j] === m) ? [i] : []))
}

function trigger(title: string, alg: string, tip: string, cue: string, examples: Example[]) {
  const moves = alg.split(' ')
  const isolation: Lesson = { title, moves, tip, start: apply(inverse(moves)), goal: 'solve' }
  const cases = courses.flat().filter((c) => occurrences(c.moves, moves).length).length
  const steps = [
    { label: 'In isolation', lesson: isolation, cue, source: null, offsets: [] as number[] },
    ...examples.map((example, i) => {
      const { lesson, cue, source } = resolveExample(example)
      return {
        label: 'Example ' + (i + 1),
        lesson,
        cue,
        source,
        offsets: occurrences(lesson.moves, moves)
      }
    })
  ]
  return { title, moves, cases, steps }
}

export const triggers = [
  trigger(
    'Right insert',
    "R U R'",
    'Lift the right face with your right wrist. Flick the top with your right index finger, then lower the right face. Watch the pair drop into the front-right slot.',
    'A trigger is a short sequence you learn as one gesture. Say “lift, flick, lower” slowly, then repeat without pausing between turns.',
    [
      [
        1,
        3,
        'The first three moves separate the pieces. Pause after the next U to spot the joined pair, then use the right insert to finish F2L.'
      ],
      [
        2,
        3,
        'Start Sune with the right insert. Turn U once more, then repeat the same wrist motion with a double flick on top.'
      ]
    ]
  ),
  trigger(
    'Reverse insert',
    "R U' R'",
    'Lift the right face as before. Use your left index finger for U′, moving the front row to the right. Lower the right face with your right wrist.',
    'This undoes the right insert. Alternate the two slowly. Keep the wrist motion the same and change only the finger that turns the top.',
    [
      [
        2,
        4,
        'Anti-Sune ends with the reverse insert. After U2 and the first drop, use U′ to set up the last three turns. Watch the yellow corners finish.'
      ],
      [
        3,
        1,
        'Open the Y permutation with F. Do the reverse insert, then a separate U′. Notice how the next insert uses the opposite top turn.'
      ]
    ]
  ),
  trigger(
    'Reverse sexy',
    "U R U' R'",
    'Lead with a right index flick on top. Lift the right face, flick back with the left index finger, then lower the right face.',
    'Think of it as U followed by the reverse insert. Start with both thumbs on the front and listen for four even beats.',
    [
      [
        2,
        1,
        'Hold the yellow L at the back left. Turn F, do reverse sexy, then undo F with F′ to make the yellow cross.'
      ],
      [
        3,
        2,
        'Keep the solved bar at the back. After the third R, use reverse sexy in one rhythm. Only U′ and R2 remain to finish the edge cycle.'
      ]
    ]
  ),
  trigger(
    'Sexy move',
    "R U R' U'",
    'Do the right insert, then use your left index finger to flick the top back. Let your right wrist return to its starting grip before that last flick.',
    'This undoes reverse sexy. Try it slowly and watch the white corner settle into the bottom layer before the final U′.',
    [
      [
        2,
        0,
        'Hold the yellow line horizontally. Frame the sexy move with F and F′. The yellow cross appears when you undo the front turn.'
      ],
      [
        3,
        0,
        'Keep the matching corner stickers on the left. Open the T permutation with the sexy move, then go straight into R′ F R2.'
      ]
    ]
  ),
  trigger(
    'U2 insert',
    "R U2 R'",
    'Lift the right face. Flick the top twice in the same direction with your index finger and then your middle finger. Lower the right face after the second flick.',
    'Count U2 as one beat with two flicks. Start slowly and check that the top has turned halfway before you close the slot.',
    [
      [
        2,
        9,
        'Compare the three lifts in this H case. The first has U, the second has U′, and the last has U2. Save the double flick for the finish.'
      ],
      [
        2,
        6,
        'The first U2 insert ends Sune. A single U′ separates it from the second, which starts Anti-Sune. Play each one and compare the yellow corners.'
      ]
    ]
  ),
  trigger(
    'Sledgehammer',
    "R' F R F'",
    'Bring the right face down with R′. Turn the front clockwise with your right thumb, lift the right face with R, then undo the front turn with F′.',
    'Keep green in front. Watch the white sticker at the top right of the green face. The last F′ brings it home to the bottom.',
    [
      [
        lesson(
          'orient',
          'OLL 33 · T shape',
          'Hold the yellow T with its stem pointing left. Look for two yellow stickers facing you on the left of the front row.',
          "R U R' U' R' F R F'"
        ),
        'Start with the sexy move. Pause after U′, then do Sledgehammer to finish the yellow face. Try joining the two groups without changing your grip.'
      ],
      [
        3,
        1,
        'The last eight moves of the Y permutation are exactly OLL 33. Find the sexy move after F′, then finish with Sledgehammer to line up the corners.'
      ]
    ]
  )
]
