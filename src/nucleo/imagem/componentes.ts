import type { Mascara } from './imagem'

export interface Componente {
  readonly rotulo: number
  readonly area: number
  readonly cx: number
  readonly cy: number
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

export interface Rotulagem {
  /** Rotulo de cada pixel: 0 = fundo, k >= 1 = componente k. */
  readonly rotulos: Int32Array
  readonly componentes: readonly Componente[]
}

/** Componentes conexos (vizinhanca de 4) por preenchimento com pilha. */
export function rotula(m: Mascara): Rotulagem {
  const { largura: w, altura: h, dados } = m
  const rotulos = new Int32Array(w * h)
  const pilha = new Int32Array(w * h)
  const componentes: Componente[] = []

  for (let inicio = 0; inicio < dados.length; inicio++) {
    if (dados[inicio] !== 1 || rotulos[inicio] !== 0) continue
    const rotulo = componentes.length + 1
    let topo = 0
    pilha[topo++] = inicio
    rotulos[inicio] = rotulo
    let area = 0
    let sx = 0
    let sy = 0
    let x0 = w
    let y0 = h
    let x1 = -1
    let y1 = -1
    while (topo > 0) {
      const p = pilha[--topo]
      const x = p % w
      const y = (p - x) / w
      area++
      sx += x
      sy += y
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (x > 0 && dados[p - 1] === 1 && rotulos[p - 1] === 0) {
        rotulos[p - 1] = rotulo
        pilha[topo++] = p - 1
      }
      if (x < w - 1 && dados[p + 1] === 1 && rotulos[p + 1] === 0) {
        rotulos[p + 1] = rotulo
        pilha[topo++] = p + 1
      }
      if (y > 0 && dados[p - w] === 1 && rotulos[p - w] === 0) {
        rotulos[p - w] = rotulo
        pilha[topo++] = p - w
      }
      if (y < h - 1 && dados[p + w] === 1 && rotulos[p + w] === 0) {
        rotulos[p + w] = rotulo
        pilha[topo++] = p + w
      }
    }
    // +0.5: centro do pixel, para as coordenadas baterem com as do canvas.
    componentes.push({ rotulo, area, cx: sx / area + 0.5, cy: sy / area + 0.5, x0, y0, x1, y1 })
  }
  return { rotulos, componentes }
}

/**
 * Transformada de distancia (chanfro 3-4) dentro da caixa de um componente: para cada pixel do
 * componente, distancia aproximada ate o pixel de fundo mais proximo, em pixels.
 */
export function distanciaNoComponente(
  rotulagem: Rotulagem,
  largura: number,
  c: Componente,
): Float32Array {
  const w = c.x1 - c.x0 + 3
  const h = c.y1 - c.y0 + 3
  const grande = 1e9
  const d = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = c.x0 + x - 1
      const gy = c.y0 + y - 1
      const dentro =
        x > 0 &&
        y > 0 &&
        x < w - 1 &&
        y < h - 1 &&
        rotulagem.rotulos[gy * largura + gx] === c.rotulo
      d[y * w + x] = dentro ? grande : 0
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x
      if (d[p] === 0) continue
      d[p] = Math.min(d[p], d[p - 1] + 3, d[p - w] + 3, d[p - w - 1] + 4, d[p - w + 1] + 4)
    }
  }
  for (let y = h - 2; y >= 1; y--) {
    for (let x = w - 2; x >= 1; x--) {
      const p = y * w + x
      if (d[p] === 0) continue
      d[p] = Math.min(d[p], d[p + 1] + 3, d[p + w] + 3, d[p + w + 1] + 4, d[p + w - 1] + 4)
    }
  }
  for (let i = 0; i < d.length; i++) d[i] = d[i] / 3
  return d
}
