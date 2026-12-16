import { initialContent, type Lesson } from '../lessons.ts'
import { resolve, type Book, type Content } from '../book.ts'

export type View = 'Learn' | 'Review' | 'Practice' | 'History' | 'Replay' | 'Robot' | 'Spaced'
export type Navigate = (view: View, physical?: boolean) => void

export class Course {
  content = $state.raw(initialContent)
  stage = $state(0)
  index = $state(0)
  triggerIndex = $state(-1)
  part = $state(0)
  trigger = $derived(this.content.triggers[this.triggerIndex])
  unit = $derived(this.trigger?.steps[this.part])
  lesson: Lesson = $derived(this.unit?.lesson ?? this.content.courses[this.stage][this.index])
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
  rehearsed = $state.raw<Content['triggers'][number]['steps']>([])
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
  load(book: Book, step?: string, preferences: Record<string, number> = {}) {
    this.content = resolve(book, preferences)
    this.rehearsed = []
    this.choose(...this.address(step))
  }
  address(step?: string): [number, number] {
    const stage = this.content.courses.findIndex((c) => c.some((l) => l.id === step))
    return stage < 0 ? [0, 0] : [stage, this.content.courses[stage].findIndex((c) => c.id === step)]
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
    const groups = this.trigger ? this.content.triggers.map((t) => t.steps) : this.content.courses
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
  leave(practise: boolean) {
    if (practise && this.unit?.source) {
      this.stage = this.unit.source.stage
      this.index = this.unit.source.index
    }
    this.triggerIndex = -1
  }
  complete() {
    if (this.unit && !this.rehearsed.includes(this.unit)) this.rehearsed = [...this.rehearsed, this.unit]
  }
}
