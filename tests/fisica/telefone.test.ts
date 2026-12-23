import { describe, expect, it } from 'vitest'
import { CONFIG } from '../../src/nucleo/config'
import { normaliza, type Vetor } from '../../src/nucleo/fisica/geometria'
import { calculaTelefone, estimaAbertura } from '../../src/nucleo/fisica/telefone'
import { calculaMira, type Mesa } from '../../src/nucleo/fisica/trajetoria'

// Centro da bola anda em [0,100] x [0,50], raio 1.
const mesa: Mesa = { rebote: { x0: 0, y0: 0, x1: 100, y1: 50 }, raio: 1, cacapas: [] }
const opcoes = { tabelas: 0, tabelasAlvo: 1 }
const GRAUS = Math.PI / 180

const unitario = (x: number, y: number): Vetor => {
  const v = normaliza({ x, y })
  if (!v) throw new Error('vetor nulo')
  return v
}

/** Direcao do primeiro trecho (antes de qualquer tabela). */
function saida(t: { pontos: readonly Vetor[] } | null | undefined): Vetor | null {
  const [p, q] = t?.pontos ?? []
  return p && q ? normaliza({ x: q.x - p.x, y: q.y - p.y }) : null
}

function telefone(m: Mesa, branca: Vetor, direcao: Vetor, bolas: Vetor[], doJogo = true) {
  const r = calculaMira(m, branca, direcao, bolas, opcoes)
  return calculaTelefone(m, r, bolas, { tabelas: 1, direcaoDoJogo: doJogo })
}

describe('telefone', () => {
  it('batida cheia: B segue a mesma reta e A para', () => {
    const t = telefone(mesa, { x: 10, y: 25 }, { x: 1, y: 0 }, [
      { x: 30, y: 25 },
      { x: 50, y: 25 },
    ])
    expect(t).not.toBeNull()
    expect(t?.bola).toBe(1)
    expect(t?.contato.x).toBeCloseTo(48, 6)
    expect(saida(t?.trajetoria)?.x).toBeCloseTo(1, 6)
    expect(t?.depoisA).toBeNull()
    expect(t?.encostadas).toBe(false)
  })

  it('corte de 30 graus: B sai na linha dos centros e A pela tangente', () => {
    const b = { x: 48 + 2 * Math.cos(30 * GRAUS), y: 25 + 2 * Math.sin(30 * GRAUS) }
    const t = telefone(mesa, { x: 10, y: 25 }, { x: 1, y: 0 }, [{ x: 30, y: 25 }, b])
    const d = saida(t?.trajetoria)
    expect(d?.x).toBeCloseTo(Math.cos(30 * GRAUS), 4)
    expect(d?.y).toBeCloseTo(Math.sin(30 * GRAUS), 4)
    const a = saida(t?.depoisA)
    expect(a?.x).toBeCloseTo(0.5, 4)
    expect(a?.y).toBeCloseTo(-Math.sqrt(3) / 2, 4)
  })

  it('o indice de B vale na lista original, em qualquer ordem', () => {
    const a = { x: 30, y: 25 }
    const b = { x: 50, y: 25 }
    expect(telefone(mesa, { x: 10, y: 25 }, { x: 1, y: 0 }, [b, a])?.bola).toBe(0)
    expect(telefone(mesa, { x: 10, y: 25 }, { x: 1, y: 0 }, [a, { x: 70, y: 5 }, b])?.bola).toBe(2)
  })

  it('bolas encostadas: B sai na linha A -> B qualquer que seja a mira', () => {
    const a = { x: 30, y: 25 }
    const b = { x: 32, y: 25 }
    for (const y of [25, 24.6, 25.5]) {
      const branca = { x: 10, y }
      const t = telefone(mesa, branca, unitario(29 - branca.x, 25 - y), [a, b])
      expect(t?.encostadas).toBe(true)
      expect(saida(t?.trajetoria)?.x).toBeCloseTo(1, 6)
      expect(saida(t?.trajetoria)?.y).toBeCloseTo(0, 6)
    }
  })

  it('A batendo na tabela ou indo para a caçapa nao e telefone', () => {
    expect(telefone(mesa, { x: 10, y: 25 }, { x: 1, y: 0 }, [{ x: 30, y: 25 }])).toBeNull()
  })

  it('entra so quando o leque inteiro cai na caçapa', () => {
    const bolas = [
      { x: 30, y: 25 },
      { x: 50, y: 25 },
    ]
    const larga: Mesa = { ...mesa, cacapas: [{ centro: { x: 100, y: 25 }, raioCaptura: 8 }] }
    const estreita: Mesa = { ...mesa, cacapas: [{ centro: { x: 100, y: 25 }, raioCaptura: 0.3 }] }
    const t1 = telefone(larga, { x: 10, y: 25 }, { x: 1, y: 0 }, bolas)
    expect(t1?.trajetoria.fim).toBe('cacapa')
    expect(t1?.entra).toBe(true)
    const t2 = telefone(estreita, { x: 10, y: 25 }, { x: 1, y: 0 }, bolas)
    expect(t2?.trajetoria.fim).toBe('cacapa')
    expect(t2?.entra).toBe(false)
  })
})

describe('abertura do leque', () => {
  const T = CONFIG.telefone

  it('cresce com o corte e com o caminho de A', () => {
    const cheia = estimaAbertura(1, 100, 10, true)
    expect(estimaAbertura(0.5, 100, 10, true)).toBeGreaterThan(cheia)
    expect(estimaAbertura(1, 300, 10, true)).toBeGreaterThan(cheia)
    expect(estimaAbertura(1, 300, 10, false)).toBeGreaterThan(estimaAbertura(1, 300, 10, true))
  })

  it('fica entre o minimo e o maximo', () => {
    // So o erro de posicao das duas bolas, na batida cheia.
    expect(estimaAbertura(1, 0, 10, true)).toBeCloseTo((T.erroPosicao * Math.SQRT2) / 2, 9)
    expect(estimaAbertura(1, 0, 10, true)).toBeGreaterThanOrEqual(T.aberturaMinimaGraus * GRAUS)
    expect(estimaAbertura(0.01, 5000, 10, false)).toBeCloseTo(T.aberturaMaximaGraus * GRAUS, 9)
  })
})
