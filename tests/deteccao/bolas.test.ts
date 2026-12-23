import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validaCalibracao } from '../../src/nucleo/calibracao'
import { paraFrame, prepararAnalise } from '../../src/nucleo/deteccao/analise'
import {
  BOLAS_NA_MESA,
  deteccaoPlausivel,
  detectaBolas,
  type ResultadoBolas,
} from '../../src/nucleo/deteccao/bolas'
import { lerImagem } from '../../tools/imagens'

/*
 * Regressao da deteccao de bolas sobre frames reais do modo treino (iPhone 16, 2556x1180).
 * O gabarito foi gerado pela propria deteccao depois de conferido no olho, frame a frame
 * (22/12/2026): bolas e branca certas em todos, inclusive bola na mao, mira encostada em bola,
 * brilho do taco grudado na branca e o icone de "proibido" do jogo.
 */

const PASTA = join(__dirname, '..', 'fixtures', 'treino')
/** Tolerancia de posicao, em pixels do frame original (a analise roda reduzida 2x). */
const TOLERANCIA = 2

const calibracao = validaCalibracao(
  JSON.parse(readFileSync(join(PASTA, 'calibracao.json'), 'utf8')),
)
const gabarito = JSON.parse(readFileSync(join(PASTA, 'gabarito-bolas.json'), 'utf8')) as Record<
  string,
  { branca: [number, number] | null; bolas: [number, number][] }
>

describe('deteccao de bolas nas fixtures do modo treino', () => {
  it('tem calibracao e gabarito', () => {
    expect(calibracao).not.toBeNull()
    expect(Object.keys(gabarito).length).toBeGreaterThanOrEqual(15)
  })

  it.each(Object.entries(gabarito))('%s', (arquivo, esperado) => {
    if (!calibracao) throw new Error('sem calibracao')
    const analise = prepararAnalise(lerImagem(join(PASTA, arquivo)), calibracao)
    const resultado = detectaBolas(analise.imagem, analise.opcoesBolas)
    const achadas = resultado.bolas.map((b) => paraFrame(b.centro, analise))

    expect(achadas).toHaveLength(esperado.bolas.length)
    for (const [x, y] of esperado.bolas) {
      const maisPerto = Math.min(...achadas.map((p) => Math.hypot(p.x - x, p.y - y)))
      expect(maisPerto).toBeLessThanOrEqual(TOLERANCIA)
    }

    const branca = resultado.branca === null ? null : achadas[resultado.branca]
    if (esperado.branca === null) {
      expect(branca).toBeNull()
    } else {
      expect(branca).toBeDefined()
      expect(
        Math.hypot((branca?.x ?? 0) - esperado.branca[0], (branca?.y ?? 0) - esperado.branca[1]),
      ).toBeLessThanOrEqual(TOLERANCIA)
    }
  })
})

describe('deteccao plausivel', () => {
  const com = (n: number): ResultadoBolas =>
    ({
      bolas: Array.from({ length: n }, (_, i) => ({
        centro: { x: i, y: 0 },
        fracaoBranca: 0,
        fracaoColorida: 1,
      })),
      branca: 0,
      feltro: {},
      raioMedido: null,
    }) as unknown as ResultadoBolas

  it('aceita ate a mesa cheia e recusa mais bolas do que cabem', () => {
    expect(deteccaoPlausivel(com(BOLAS_NA_MESA))).toBe(true)
    expect(deteccaoPlausivel(com(27))).toBe(false)
  })
})
