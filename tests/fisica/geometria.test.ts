import { describe, expect, it } from 'vitest'
import {
  intersecaoRaioCirculo,
  normaliza,
  refleteNaParede,
  saidaRaioRetangulo,
} from '../../src/nucleo/fisica/geometria'

const ret = { x0: 0, y0: 0, x1: 100, y1: 50 }

describe('intersecaoRaioCirculo', () => {
  it('acha o primeiro toque de frente', () => {
    expect(intersecaoRaioCirculo({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 10, y: 0 }, 2)).toBeCloseTo(8)
  })

  it('acha o toque de raspao', () => {
    const t = intersecaoRaioCirculo({ x: 0, y: 1.999 }, { x: 1, y: 0 }, { x: 10, y: 0 }, 2)
    expect(t).not.toBeNull()
    expect(t).toBeCloseTo(10, 0)
  })

  it('erra quando passa longe', () => {
    expect(intersecaoRaioCirculo({ x: 0, y: 3 }, { x: 1, y: 0 }, { x: 10, y: 0 }, 2)).toBeNull()
  })

  it('ignora circulo atras da origem', () => {
    expect(intersecaoRaioCirculo({ x: 20, y: 0 }, { x: 1, y: 0 }, { x: 10, y: 0 }, 2)).toBeNull()
  })

  it('bolas encostadas: 0 indo na direcao, null se afastando', () => {
    expect(intersecaoRaioCirculo({ x: 8.5, y: 0 }, { x: 1, y: 0 }, { x: 10, y: 0 }, 2)).toBe(0)
    expect(intersecaoRaioCirculo({ x: 8.5, y: 0 }, { x: -1, y: 0 }, { x: 10, y: 0 }, 2)).toBeNull()
  })
})

describe('saidaRaioRetangulo', () => {
  it('bate na parede vertical', () => {
    expect(saidaRaioRetangulo({ x: 50, y: 25 }, { x: 1, y: 0 }, ret)).toEqual({ t: 50, eixo: 'x' })
  })

  it('bate na parede horizontal', () => {
    expect(saidaRaioRetangulo({ x: 50, y: 25 }, { x: 0, y: -1 }, ret)).toEqual({ t: 25, eixo: 'y' })
  })

  it('reconhece o canto exato', () => {
    const d = normaliza({ x: 1, y: 1 })
    if (!d) throw new Error('direcao nula')
    const s = saidaRaioRetangulo({ x: 75, y: 25 }, d, ret)
    expect(s?.eixo).toBe('canto')
    expect(s?.t).toBeCloseTo(25 * Math.SQRT2)
  })

  it('direcao nula nao sai', () => {
    expect(saidaRaioRetangulo({ x: 50, y: 25 }, { x: 0, y: 0 }, ret)).toBeNull()
  })
})

describe('refleteNaParede', () => {
  it('inverte so a componente da parede', () => {
    expect(refleteNaParede({ x: 0.6, y: 0.8 }, 'x')).toEqual({ x: -0.6, y: 0.8 })
    expect(refleteNaParede({ x: 0.6, y: 0.8 }, 'y')).toEqual({ x: 0.6, y: -0.8 })
    expect(refleteNaParede({ x: 0.6, y: 0.8 }, 'canto')).toEqual({ x: -0.6, y: -0.8 })
  })
})
