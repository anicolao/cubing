export const description = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function work(
  this: { busy: string; error: string },
  label: string,
  action: () => Promise<void>,
  format: (error: unknown) => string = description
) {
  if (this.busy) return
  this.busy = label
  this.error = ''
  try {
    await action()
  } catch (e) {
    this.error = format(e)
  } finally {
    this.busy = ''
  }
}

export const newTask = () => ({ busy: '', error: '', work })
