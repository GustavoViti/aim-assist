import { describe, expect, it } from 'vitest'
import { normaliza, produtoEscalar, type Vetor } from '../../src/nucleo/fisica/geometria'
import { calculaMira, tracaRaio, type Mesa } from '../../src/nucleo/fisica/trajetoria'

// Mesa de teste: centro da bola anda em [0,100] x [0,50], raio 1, sem caçapas.
const mesaSemCacapas: Mesa = { rebote: { x0: 0, y0: 0, x1: 100, y1: 50 }, raio: 1, cacapas: [] }

const unitario = (x: number, y: number): Vetor => {
  const v = normaliza({ x, y })
  if (!v) throw new Error('vetor nulo')
  return v
}

function pertoDe(p: Vetor | undefined, x: number, y: number): void {
  expect(p).toBeDefined()
  expect(p?.x).toBeCloseTo(x, 6)
  expect(p?.y).toBeCloseTo(y, 6)
}

describe('tracaRaio com tabelas', () => {
  it('sem tabelas para na primeira parede', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 50, y: 25 }, { x: 1, y: 0 }, [], 0)
    expect(t.fim).toBe('limite')
    expect(t.pontos).toHaveLength(2)
    pertoDe(t.pontos[1], 100, 25)
  })

  it('reflete com angulo de entrada igual ao de saida', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 50, y: 25 }, unitario(1, 1), [], 1)
    // Sai de (50,25) a 45 graus: bate em y=50 em x=75, volta e bate em x=100 em y=25.
    pertoDe(t.pontos[1], 75, 50)
    pertoDe(t.pontos[2], 100, 25)
    expect(t.direcaoFinal.x).toBeCloseTo(Math.SQRT1_2)
    expect(t.direcaoFinal.y).toBeCloseTo(-Math.SQRT1_2)
  })

  it('respeita o numero maximo de tabelas', () => {
    for (const n of [0, 1, 2, 3]) {
      const t = tracaRaio(mesaSemCacapas, { x: 50, y: 25 }, unitario(3, 1), [], n)
      expect(t.pontos).toHaveLength(n + 2)
    }
  })

  it('canto exato volta pelo mesmo caminho', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 75, y: 25 }, unitario(1, 1), [], 1)
    pertoDe(t.pontos[1], 100, 50)
    pertoDe(t.pontos[2], 50, 0)
  })

  it('direcao paralela a tabela nao entra em loop', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 50, y: 0 }, { x: 1, y: 0 }, [], 3)
    pertoDe(t.pontos[1], 100, 0)
    pertoDe(t.pontos[2], 0, 0)
    expect(t.pontos).toHaveLength(5)
  })

  it('origem fora da area de rebote e puxada para dentro', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 101, y: 25 }, { x: -1, y: 0 }, [], 0)
    pertoDe(t.pontos[0], 100, 25)
    pertoDe(t.pontos[1], 0, 25)
  })

  it('direcao nula devolve so a origem', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 50, y: 25 }, { x: 0, y: 0 }, [], 2)
    expect(t.pontos).toHaveLength(1)
    expect(t.fim).toBe('limite')
  })
})

describe('tracaRaio com caçapas', () => {
  const mesa: Mesa = {
    ...mesaSemCacapas,
    cacapas: [
      { centro: { x: 100, y: 50 }, raioCaptura: 2 },
      { centro: { x: 50, y: 0 }, raioCaptura: 2 },
    ],
  }

  it('encaçapa no canto', () => {
    const t = tracaRaio(mesa, { x: 75, y: 25 }, unitario(1, 1), [], 3)
    expect(t.fim).toBe('cacapa')
    expect(t.cacapa).toBe(0)
  })

  it('encaçapa no meio depois de uma tabela', () => {
    // De (25,25) para cima a 45 graus: bate em y=0 em x=50, a boca da caçapa do meio.
    const t = tracaRaio(mesa, { x: 25, y: 25 }, unitario(1, -1), [], 3)
    expect(t.fim).toBe('cacapa')
    expect(t.cacapa).toBe(1)
    expect(t.pontos).toHaveLength(2)
  })

  it('tabela longe da caçapa reflete normalmente', () => {
    const t = tracaRaio(mesa, { x: 50, y: 25 }, { x: 1, y: 0 }, [], 1)
    expect(t.fim).toBe('limite')
    expect(t.pontos).toHaveLength(3)
  })
})

describe('tracaRaio com bolas', () => {
  it('para na bola-fantasma (centros a 2 raios)', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 10, y: 25 }, { x: 1, y: 0 }, [{ x: 30, y: 25 }], 2)
    expect(t.fim).toBe('bola')
    expect(t.bola).toBe(0)
    pertoDe(t.pontos[1], 28, 25)
  })

  it('acha a bola depois de uma tabela', () => {
    const t = tracaRaio(mesaSemCacapas, { x: 90, y: 25 }, { x: 1, y: 0 }, [{ x: 50, y: 25 }], 2)
    expect(t.fim).toBe('bola')
    pertoDe(t.pontos[1], 100, 25)
    pertoDe(t.pontos[2], 52, 25)
  })

  it('escolhe a bola mais proxima', () => {
    const bolas = [
      { x: 60, y: 25 },
      { x: 40, y: 25 },
    ]
    const t = tracaRaio(mesaSemCacapas, { x: 10, y: 25 }, { x: 1, y: 0 }, bolas, 0)
    expect(t.bola).toBe(1)
  })
})

describe('calculaMira', () => {
  const opcoes = { tabelas: 2, tabelasAlvo: 1 }

  it('batida reta: alvo segue a direcao e a branca para', () => {
    const r = calculaMira(
      mesaSemCacapas,
      { x: 10, y: 25 },
      { x: 1, y: 0 },
      [{ x: 30, y: 25 }],
      opcoes,
    )
    expect(r.contato?.bola).toBe(0)
    pertoDe(r.contato?.fantasma, 28, 25)
    // Primeiro trecho do alvo: sai do centro (30,25) direto para a direita ate a tabela.
    pertoDe(r.alvo?.pontos[0], 30, 25)
    pertoDe(r.alvo?.pontos[1], 100, 25)
    expect(r.brancaDepois).toBeNull()
  })

  it('corte: branca sai a 90 graus da bola alvo', () => {
    // Branca levemente acima da linha: corta a bola alvo para baixo.
    const r = calculaMira(
      mesaSemCacapas,
      { x: 10, y: 26 },
      { x: 1, y: 0 },
      [{ x: 30, y: 25 }],
      opcoes,
    )
    const fantasma = r.contato?.fantasma
    if (!fantasma || !r.alvo || !r.brancaDepois) throw new Error('esperava contato com corte')
    const direcaoAlvo = unitario(30 - fantasma.x, 25 - fantasma.y)
    const inicioAlvo = r.alvo.pontos[1]
    const inicioBranca = r.brancaDepois.pontos[1]
    if (!inicioAlvo || !inicioBranca) throw new Error('trajetorias vazias')
    const saidaAlvo = unitario(inicioAlvo.x - 30, inicioAlvo.y - 25)
    const saidaBranca = unitario(inicioBranca.x - fantasma.x, inicioBranca.y - fantasma.y)
    expect(produtoEscalar(saidaAlvo, direcaoAlvo)).toBeCloseTo(1)
    expect(produtoEscalar(saidaAlvo, saidaBranca)).toBeCloseTo(0)
    // Alvo vai para baixo-direita, branca para cima-direita.
    expect(saidaAlvo.y).toBeLessThan(0)
    expect(saidaBranca.y).toBeGreaterThan(0)
  })

  it('sem bolas no caminho nao ha contato', () => {
    const r = calculaMira(
      mesaSemCacapas,
      { x: 10, y: 25 },
      { x: 0, y: 1 },
      [{ x: 30, y: 25 }],
      opcoes,
    )
    expect(r.contato).toBeNull()
    expect(r.alvo).toBeNull()
  })

  it('a bola alvo encaçapa', () => {
    const mesa: Mesa = {
      ...mesaSemCacapas,
      cacapas: [{ centro: { x: 100, y: 25 }, raioCaptura: 2 }],
    }
    const r = calculaMira(mesa, { x: 10, y: 25 }, { x: 1, y: 0 }, [{ x: 50, y: 25 }], opcoes)
    expect(r.alvo?.fim).toBe('cacapa')
  })
})

describe('calculaMira com o contato desenhado pelo jogo', () => {
  const opcoes = { tabelas: 2, tabelasAlvo: 1 }
  const branca = { x: 10, y: 25 }
  const bolas = [{ x: 50, y: 25.6 }]

  it('usa o anel e a direcao do jogo em vez da conta', () => {
    const direcaoAlvo = unitario(1, -0.2)
    const r = calculaMira(mesaSemCacapas, branca, { x: 1, y: 0 }, bolas, {
      ...opcoes,
      contatoDoJogo: { fantasma: { x: 48.2, y: 25.1 }, alvo: { x: 50.1, y: 25.5 }, direcaoAlvo },
    })
    pertoDe(r.contato?.fantasma, 48.2, 25.1)
    expect(r.contato?.bola).toBe(0)
    const [inicio, proximo] = r.alvo?.pontos ?? []
    pertoDe(inicio, 50, 25.6)
    const saida = unitario((proximo?.x ?? 0) - 50, (proximo?.y ?? 0) - 25.6)
    expect(produtoEscalar(saida, direcaoAlvo)).toBeCloseTo(1)
  })

  it('ignora o contato do jogo se a bola dele nao foi detectada', () => {
    const r = calculaMira(mesaSemCacapas, branca, { x: 1, y: 0 }, bolas, {
      ...opcoes,
      contatoDoJogo: {
        fantasma: { x: 70, y: 40 },
        alvo: { x: 72, y: 41 },
        direcaoAlvo: { x: 1, y: 0 },
      },
    })
    // Volta para a conta: a branca bate na bola detectada.
    expect(r.contato?.bola).toBe(0)
    expect(r.contato?.fantasma.x).toBeLessThan(50)
  })
})
