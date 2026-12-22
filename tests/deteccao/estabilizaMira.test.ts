import { describe, expect, it } from 'vitest'
import { EstabilizadorMira } from '../../src/nucleo/deteccao/estabilizaMira'

const config = { zonaMortaGraus: 0.1, seguraMs: 250 }

function direcao(graus: number): { x: number; y: number } {
  const r = (graus * Math.PI) / 180
  return { x: Math.cos(r), y: Math.sin(r) }
}

describe('EstabilizadorMira', () => {
  it('ignora ruido dentro da zona morta', () => {
    const e = new EstabilizadorMira(config)
    const primeira = e.atualiza(direcao(30), 0)
    expect(e.atualiza(direcao(30.05), 16)).toBe(primeira)
    expect(e.atualiza(direcao(29.96), 33)).toBe(primeira)
  })

  it('segue na hora uma mudanca de verdade, sem atraso de media', () => {
    const e = new EstabilizadorMira(config)
    e.atualiza(direcao(30), 0)
    const nova = e.atualiza(direcao(31), 16)
    expect(nova?.x).toBeCloseTo(direcao(31).x, 10)
    expect(nova?.y).toBeCloseTo(direcao(31).y, 10)
  })

  it('segura a direcao por um instante quando a guia some', () => {
    const e = new EstabilizadorMira(config)
    const d = e.atualiza(direcao(10), 0)
    expect(e.atualiza(null, 200)).toBe(d)
    expect(e.atualiza(null, 300)).toBeNull()
  })

  it('reinicia', () => {
    const e = new EstabilizadorMira(config)
    e.atualiza(direcao(10), 0)
    e.reinicia()
    expect(e.atualiza(null, 1)).toBeNull()
  })
})
