import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validaCalibracao } from '../../src/nucleo/calibracao'
import { paraFrame, prepararAnalise } from '../../src/nucleo/deteccao/analise'
import { detectaBolas } from '../../src/nucleo/deteccao/bolas'
import { estimaFeltro } from '../../src/nucleo/imagem/cor'
import { lerImagem } from '../../tools/imagens'

/**
 * Regressao: deteccao de bolas com feltro informado manualmente (calibracao de cor)
 * sobre frames reais do modo treino. O feltro vem da estimacao automatica existente
 * (estimaFeltro) e e repassado como opcoesBolas.feltro, sem alterar detectaBolas.
 */

const PASTA = join(__dirname, '..', 'fixtures', 'treino')
const TOLERANCIA = 2

const calibracao = validaCalibracao(
  JSON.parse(readFileSync(join(PASTA, 'calibracao.json'), 'utf8')),
)
const gabarito = JSON.parse(readFileSync(join(PASTA, 'gabarito-bolas.json'), 'utf8')) as Record<
  string,
  { branca: [number, number] | null; bolas: [number, number][] }
>

describe('deteccao de bolas com feltro manual (calibracao de cor)', () => {
  it('tem calibracao e gabarito', () => {
    expect(calibracao).not.toBeNull()
    expect(Object.keys(gabarito).length).toBeGreaterThanOrEqual(15)
  })

  it.each(Object.entries(gabarito))('%s', (arquivo, esperado) => {
    if (!calibracao) throw new Error('sem calibracao')
    const analise = prepararAnalise(lerImagem(join(PASTA, arquivo)), calibracao)
    const feltro = estimaFeltro(analise.imagem)
    const resultado = detectaBolas(analise.imagem, { ...analise.opcoesBolas, feltro })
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

  it('nao lança excecao com feltro deliberadamente errado', () => {
    if (!calibracao) throw new Error('sem calibracao')
    const analise = prepararAnalise(lerImagem(join(PASTA, 't001.jpg')), calibracao)
    const feltroErrado = { ...estimaFeltro(analise.imagem), matiz: 0 } // vermelho, nao e feltro
    expect(() =>
      detectaBolas(analise.imagem, { ...analise.opcoesBolas, feltro: feltroErrado }),
    ).not.toThrow()
  })
})
