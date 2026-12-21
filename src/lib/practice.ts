import type { Attempt } from './session.ts'
import type { Challenge, Grading, Variant } from './grading.ts'
export type Drill = Attempt & { spaced: NonNullable<Attempt['spaced']> }
export type Round = {
  run: string
  at: number
  cases: number[]
  slowestMs: number
  lowestTps?: number
}
export type Progress = {
  count: number
  rounds: Round[]
  mode: Grading
  variant: Variant
  challenge?: Challenge
  goal?: number
}
export type Sample = {
  at: number
  failed: boolean
  recognition?: number
  tps?: number
}
export type Practice = Partial<Record<Variant, Sample[]>>
export type Measures = { recognition?: number; tps?: number }
type Legacy = { recognition?: number; execution?: number }
export type Card = {
  count: number
  failures: number
  slowRecognition: number
  slowExecution: number
  average?: Measures
  practice: Practice
  last: number
}
export type Result = Measures & {
  attempt: Drill
  failed: boolean
  slowRecognition: boolean
  slowExecution: boolean
  invalidTiming: boolean
}
export type Stats = {
  cards: Card[]
  average?: Measures
  legacy?: Legacy
  badges: Map<string, Progress>
  runs: Map<string, Result[]>
  count: number
  last?: Drill
}
