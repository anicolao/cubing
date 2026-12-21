export const grades = {
  correctness: 'Correctness only',
  recognition: 'Recognition only',
  execution: 'Execution only',
  combined: 'Combined'
}
export type Grading = keyof typeof grades
export const gradingModes = Object.keys(grades) as Grading[]
export type Targets = { ms?: number; tps?: number }
export type Challenge = Targets & { id: string }
export type TrainingOptions = {
  grading?: Grading
  badgeGoal?: number
  challenges?: Partial<Record<Variant, Challenge>>
}

export function gradingOf(options?: TrainingOptions) {
  const mode = options?.grading
  return mode && Object.hasOwn(grades, mode) ? mode : 'combined'
}
export const variants = {
  masked: 'Masked',
  plain: 'Full colour',
  shuffled: 'Shuffled'
}
export type Variant = keyof typeof variants
export type RecordedVariant = Variant | 'both'
export function variantOf(options?: { variant?: RecordedVariant }): Variant {
  const variant = options?.variant
  if (variant === 'both') return 'masked'
  return variant && Object.hasOwn(variants, variant) ? variant : 'plain'
}

export const defaultBadgeGoal = 5
export function validBadgeGoal(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 100
}

export const times = ['recognition', 'execution'] as const
export const timed = (mode: Grading, field: (typeof times)[number]) =>
  mode === field || mode === 'combined'
export function gradeTiming(
  mode: Grading,
  targets: Targets | undefined,
  recognition?: number,
  tps?: number
) {
  const slowRecognition =
    timed(mode, 'recognition') &&
    targets?.ms !== undefined &&
    recognition !== undefined &&
    recognition > targets.ms
  const slowExecution =
    timed(mode, 'execution') && targets?.tps !== undefined && tps !== undefined && tps < targets.tps
  return { slowRecognition, slowExecution }
}
