export const randomHex = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join(
    ''
  )
export const uid = () => randomHex(16)
export const validId = (id: string) => /^[0-9a-f]{32}$/.test(id)
