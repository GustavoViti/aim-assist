/** Converte RGBA (ImageData.data) para cinza com pesos inteiros aproximando BT.601. */
export function paraCinza(rgba: Uint8ClampedArray | Uint8Array, totalPixels: number): Uint8Array {
  const cinza = new Uint8Array(totalPixels)
  for (let i = 0, j = 0; i < totalPixels; i++, j += 4) {
    const r = rgba[j] ?? 0
    const g = rgba[j + 1] ?? 0
    const b = rgba[j + 2] ?? 0
    cinza[i] = (r * 77 + g * 150 + b * 29) >> 8
  }
  return cinza
}

/** Media da diferenca absoluta entre duas imagens em cinza do mesmo tamanho. */
export function diferencaMedia(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) throw new Error('Imagens de tamanhos diferentes')
  if (a.length === 0) return 0
  let soma = 0
  for (let i = 0; i < a.length; i++) {
    soma += Math.abs((a[i] ?? 0) - (b[i] ?? 0))
  }
  return soma / a.length
}
