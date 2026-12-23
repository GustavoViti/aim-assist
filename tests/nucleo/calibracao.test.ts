import { describe, expect, it } from 'vitest'
import {
  mesaEmPixels,
  nomeDeCalibracaoValido,
  validaCalibracao,
  type CalibracaoNormalizada,
} from '../../src/nucleo/calibracao'

const valida: CalibracaoNormalizada = {
  versao: 1,
  nome: 'mesa-londres',
  jogavel: { x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8 },
  raioBola: 0.01,
}

describe('validaCalibracao', () => {
  it('aceita uma calibracao valida', () => {
    expect(validaCalibracao(valida)).toEqual(valida)
  })

  it.each([
    ['nulo', null],
    ['texto', 'oi'],
    ['versao errada', { ...valida, versao: 2 }],
    ['nome com barra', { ...valida, nome: '../etc' }],
    ['nome maiusculo', { ...valida, nome: 'Mesa' }],
    ['retangulo invertido', { ...valida, jogavel: { x0: 0.9, y0: 0.2, x1: 0.1, y1: 0.8 } }],
    ['fora de 0..1', { ...valida, jogavel: { x0: -0.1, y0: 0.2, x1: 0.9, y1: 0.8 } }],
    ['raio absurdo', { ...valida, raioBola: 0.5 }],
    ['raio NaN', { ...valida, raioBola: Number.NaN }],
  ])('rejeita %s', (_nome, dado) => {
    expect(validaCalibracao(dado)).toBeNull()
  })

  it('descarta campos extras', () => {
    expect(validaCalibracao({ ...valida, extra: 'x' })).toEqual(valida)
  })
})

describe('nomeDeCalibracaoValido', () => {
  it('so aceita minusculas, numeros e hifen', () => {
    expect(nomeDeCalibracaoValido('padrao')).toBe(true)
    expect(nomeDeCalibracaoValido('mesa-2')).toBe(true)
    expect(nomeDeCalibracaoValido('')).toBe(false)
    expect(nomeDeCalibracaoValido('a b')).toBe(false)
    expect(nomeDeCalibracaoValido('..')).toBe(false)
  })
})

describe('mesaEmPixels', () => {
  const mesa = mesaEmPixels(valida, 1000, 500)

  it('converte para pixels', () => {
    expect(mesa.jogavel).toEqual({ x0: 100, y0: 100, x1: 900, y1: 400 })
    expect(mesa.raio).toBeCloseTo(10)
  })

  it('recua a area de rebote em 1 raio', () => {
    expect(mesa.rebote.x0).toBeCloseTo(110)
    expect(mesa.rebote.y0).toBeCloseTo(110)
    expect(mesa.rebote.x1).toBeCloseTo(890)
    expect(mesa.rebote.y1).toBeCloseTo(390)
  })

  it('o ajuste de rebote move so a borda da fisica, para dentro', () => {
    const ajustada = mesaEmPixels(
      { ...valida, ajusteRebote: { x0: 0.1, y0: 0, x1: 0, y1: 0.5 } },
      1000,
      500,
    )
    expect(ajustada.rebote.x0).toBeCloseTo(111)
    expect(ajustada.rebote.y1).toBeCloseTo(385)
    expect(ajustada.rebote.y0).toBeCloseTo(110)
    expect(ajustada.jogavel).toEqual(mesa.jogavel)
    expect(ajustada.cacapas).toEqual(mesa.cacapas)
  })

  it('tem 6 caçapas, com as do meio nos lados compridos', () => {
    expect(mesa.cacapas).toHaveLength(6)
    const meios = mesa.cacapas.slice(4).map((c) => c.centro)
    expect(meios).toEqual([
      { x: 500, y: 100 },
      { x: 500, y: 400 },
    ])
  })
})
