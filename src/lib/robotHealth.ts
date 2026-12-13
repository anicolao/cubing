// Bluetooth IDs are local to an adapter. The live advertisement is the
// suffix in brackets when CoreBluetooth also provides a cached name.
export const robotKey = (name: string) => name.split('[').at(-1)!.replace(/\]$/, '').trim().toUpperCase()
export const claws = 'RFDLB'
export const oneAxis = (enabled: string) =>
  !!enabled && ['RL', 'FB', 'D'].some((pair) => [...enabled].every((f) => pair.includes(f)))
export function motorSelection(value: unknown) {
  if (typeof value !== 'string' || !/^R?F?D?L?B?$/.test(value))
    throw Error('Invalid robot health settings.')
  return value
}
