import { sharedTriggers } from '../triggers.ts'
import { initialContent, type Lesson } from '../lessons.ts'
import { demonstrations, resolve, type Book, type Content } from '../book.ts'

export type View = 'Learn' | 'Practice' | 'Train' | 'History' | 'Replay' | 'Robot' | 'Spaced'
export type Navigate = (view: View, physical?: boolean) => void

export class Course {
  content = $state.raw(initialContent)
  stage = $state(0)
  index = $state(0)
  triggerIndex = $state(-1)
  part = $state(0)
  triggers = $state.raw(sharedTriggers(initialContent, []))
  trigger = $derived(this.triggers[this.triggerIndex])
  source = $derived(this.trigger?.origin ?? this.content)
  // Borrow the source course for timed examples and its review deck only.
  private resume?: { content: Content; stage: number; index: number }
  unit = $derived(this.trigger?.steps[this.part])
  lesson: Lesson = $derived(this.unit?.lesson ?? this.content.courses[this.stage][this.index])
  // Keep the authored order when the preferred demonstration changes.
  routes = $derived(this.unit ? [] : demonstrations(this.content.stages[this.stage].steps[this.index]))
  canCompare = $derived(
    this.lesson.goal === 'pair' &&
      this.lesson.freeFace === 'U' &&
      !this.lesson.route &&
      this.routes.length >= 2 &&
      this.routes.every(
        ({ moves }) =>
          moves.some((m) => m[0] !== 'U') &&
          moves.every((m) => 'RFU'.includes(m[0]))
      )
  )
  compareRoutes = $derived(
    this.canCompare && this.routes.length <= 7 && this.routes.every(({ moves }) => moves.length <= 8)
      && this.routes.some(({ moves }) => moves.length > 4)
  )
  groups = $derived.by(() => {
    const steps = this.content.courses[this.stage]
    return [...new Set(steps.map((s) => s.group ?? 'Lessons'))].map((name) => ({
      name,
      cases: steps.filter((s) => (s.group ?? 'Lessons') === name)
    }))
  })
  pairGroup = $derived(
    this.groups.length > 1 ? this.groups.find((g) => g.cases.includes(this.lesson)) : undefined
  )
  private completed = $state.raw(new Set<string>())
  rehearsed = $derived(
    this.triggers.flatMap((t) => t.steps.filter((s) => this.completed.has(this.key(t, s))))
  )
  private key(t: Content['triggers'][number], step: Content['triggers'][number]['steps'][number]) {
    return t.moves.join(' ') + ':' + step.lesson.id + ':' + step.lesson.moves.join(' ')
  }
  nextStage = $derived(
    this.index === this.content.courses[this.stage].length - 1
      ? this.content.stages[(this.stage + 1) % this.content.stages.length].title
      : null
  )
  nextLabel = $derived(this.nextStage ? 'Start ' + this.nextStage : 'Next case')
  private reset: () => void
  constructor(reset: () => void) {
    this.reset = reset
  }
  load(book: Book, books: Book[], step?: string, preferences: Record<string, number> = {}) {
    this.resume = undefined
    this.content = resolve(book, preferences)
    this.triggers = sharedTriggers(this.content, books)
    this.choose(...this.address(step))
  }
  address(step?: string): [number, number] {
    const stage = this.content.courses.findIndex((c) => c.some((l) => l.id === step))
    return stage < 0 ? [0, 0] : [stage, this.content.courses[stage].findIndex((c) => c.id === step)]
  }
  relearn(source: Content, id: string) {
    if (source.courses.some((group) => group.some((l) => l.id === id))) {
      if (source !== this.content) {
        this.resume = { content: this.content, stage: this.stage, index: this.index }
        this.content = source
      }
      this.choose(...this.address(id))
      return
    }
    for (const [index, t] of this.triggers.entries()) {
      const part = t.steps.findIndex((s) => s.lesson.id === id)
      if (t.origin.book.id === source.book.id && part >= 0) return this.selectTrigger(index, part)
    }
  }
  choose = (stage: number, index = 0) => {
    this.triggerIndex = -1
    this.stage = stage
    this.index = index
    this.reset()
  }
  selectTrigger = (index: number, part = 0) => {
    this.triggerIndex = index
    this.part = part
    this.reset()
  }
  advance = (offset: number) => {
    const groups = this.trigger ? this.triggers.map((t) => t.steps) : this.content.courses
    let group = this.trigger ? this.triggerIndex : this.stage
    let next = (this.trigger ? this.part : this.index) + offset
    if (next >= groups[group].length) {
      group = (group + 1) % groups.length
      next = 0
    } else if (next < 0) {
      group = (group + groups.length - 1) % groups.length
      next = groups[group].length - 1
    }
    const select = this.trigger ? this.selectTrigger : this.choose
    select(group, next)
  }
  navigate(dest: View) {
    if (this.resume && dest !== 'Train' && dest !== 'Spaced' && dest !== 'Practice') {
      Object.assign(this, this.resume)
      this.resume = undefined
    }
    if (dest === 'Learn' || dest === 'Practice') return
    const example = dest === 'Train' && this.unit?.source
    if ((example || dest === 'Spaced') && this.source !== this.content) {
      this.resume = { content: this.content, stage: this.stage, index: this.index }
      this.content = this.source
      this.stage = this.index = 0
    }
    if (example) {
      this.stage = example.stage
      this.index = example.index
    }
    this.triggerIndex = -1
  }
  complete() {
    if (this.unit) this.completed = new Set(this.completed).add(this.key(this.trigger, this.unit))
  }
  resetRehearsals() {
    this.completed = new Set()
  }
}
