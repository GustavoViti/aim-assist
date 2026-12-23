import { describe, expect, it } from 'vitest'
import { leContato } from '../../src/nucleo/deteccao/contato'
import type { Vetor } from '../../src/nucleo/fisica/geometria'
import type { ImagemRGBA } from '../../src/nucleo/imagem/imagem'

const LARGURA = 400
const ALTURA = 240
const RAIO = 10
const BRANCO = [250, 250, 250] as const
const CONTORNO = [20, 40, 45] as const

function mesa(): ImagemRGBA {
  const dados = new Uint8ClampedArray(LARGURA * ALTURA * 4)
  for (let i = 0; i < LARGURA * ALTURA; i++) {
    dados.set([40, 150, 170, 255], i * 4)
  }
  return { largura: LARGURA, altura: ALTURA, dados }
}

function pinta(img: ImagemRGBA, cor: readonly number[], dentro: (x: number, y: number) => boolean) {
  for (let y = 0; y < ALTURA; y++) {
    for (let x = 0; x < LARGURA; x++) {
      if (dentro(x + 0.5, y + 0.5)) img.dados.set(cor, (y * LARGURA + x) * 4)
    }
  }
}

/** Segmento com miolo branco e contorno escuro, como as linhas do jogo. */
function traco(img: ImagemRGBA, de: Vetor, ate: Vetor): void {
  const dx = ate.x - de.x
  const dy = ate.y - de.y
  const n = Math.hypot(dx, dy)
  const ux = dx / n
  const uy = dy / n
  const perto = (meia: number) => (x: number, y: number) => {
    const t = (x - de.x) * ux + (y - de.y) * uy
    return t >= 0 && t <= n && Math.abs(-(x - de.x) * uy + (y - de.y) * ux) <= meia
  }
  pinta(img, CONTORNO, perto(3))
  pinta(img, BRANCO, perto(1.5))
}

function bola(img: ImagemRGBA, c: Vetor, cor: readonly number[]): void {
  pinta(img, cor, (x, y) => Math.hypot(x - c.x, y - c.y) <= RAIO)
}

function anel(img: ImagemRGBA, c: Vetor): void {
  pinta(img, BRANCO, (x, y) => Math.abs(Math.hypot(x - c.x, y - c.y) - RAIO) <= 1.2)
}

describe('leitura do contato desenhado pelo jogo', () => {
  const branca = { x: 60, y: 120 }
  const fantasma = { x: 200, y: 120 }
  const alvo = { x: 200 + 2 * RAIO * Math.cos(0.5), y: 120 - 2 * RAIO * Math.sin(0.5) }

  function cena(comLinhaAlvo: boolean): ImagemRGBA {
    const img = mesa()
    traco(img, { x: branca.x + RAIO, y: 120 }, { x: fantasma.x - RAIO, y: 120 })
    bola(img, alvo, [200, 30, 30])
    anel(img, fantasma)
    bola(img, branca, [240, 236, 225])
    if (comLinhaAlvo) {
      // O jogo desenha a saida um pouco diferente da reta anel->bola (o que a conta erraria).
      const a = -0.55
      const inicio = { x: alvo.x + RAIO * 1.2 * Math.cos(a), y: alvo.y + RAIO * 1.2 * Math.sin(a) }
      traco(img, inicio, { x: alvo.x + RAIO * 6 * Math.cos(a), y: alvo.y + RAIO * 6 * Math.sin(a) })
    }
    return img
  }

  it('acha o anel, a bola atingida e a linha da bola alvo', () => {
    const c = leContato(cena(true), branca, { x: 1, y: 0 }, 60, [branca, alvo], RAIO)
    expect(c).not.toBeNull()
    expect(
      Math.hypot((c?.fantasma.x ?? 0) - fantasma.x, (c?.fantasma.y ?? 0) - fantasma.y),
    ).toBeLessThan(0.6)
    expect(c?.alvo).toEqual(alvo)
    const angulo = Math.atan2(c?.direcaoAlvo.y ?? 0, c?.direcaoAlvo.x ?? 0)
    expect(Math.abs(angulo - -0.55)).toBeLessThan(0.02)
  })

  it('sem a linha da bola alvo, usa a reta do anel ate a bola', () => {
    const c = leContato(cena(false), branca, { x: 1, y: 0 }, 60, [branca, alvo], RAIO)
    const angulo = Math.atan2(c?.direcaoAlvo.y ?? 0, c?.direcaoAlvo.x ?? 0)
    expect(Math.abs(angulo - -0.5)).toBeLessThan(0.05)
  })

  it('sem anel nao ha contato', () => {
    const img = mesa()
    traco(img, { x: branca.x + RAIO, y: 120 }, { x: 300, y: 120 })
    bola(img, branca, [240, 236, 225])
    expect(leContato(img, branca, { x: 1, y: 0 }, 60, [branca], RAIO)).toBeNull()
  })

  it('anel sem bola encostada (tabela) nao e contato com bola', () => {
    const img = cena(false)
    expect(leContato(img, branca, { x: 1, y: 0 }, 60, [branca], RAIO)).toBeNull()
  })

  it('num grupo encostado no anel, vale a bola que tem a linha do jogo', () => {
    const img = mesa()
    const outra = { x: 200 + 2 * RAIO * Math.cos(0.6), y: 120 + 2 * RAIO * Math.sin(0.6) }
    traco(img, { x: branca.x + RAIO, y: 120 }, { x: fantasma.x - RAIO, y: 120 })
    bola(img, alvo, [30, 140, 40])
    bola(img, outra, [30, 60, 200])
    anel(img, fantasma)
    bola(img, branca, [240, 236, 225])
    const inicio = {
      x: outra.x + RAIO * 1.2 * Math.cos(0.6),
      y: outra.y + RAIO * 1.2 * Math.sin(0.6),
    }
    traco(img, inicio, {
      x: outra.x + RAIO * 6 * Math.cos(0.6),
      y: outra.y + RAIO * 6 * Math.sin(0.6),
    })
    const c = leContato(img, branca, { x: 1, y: 0 }, 60, [branca, alvo, outra], RAIO)
    expect(c?.alvo).toEqual(outra)
    const angulo = Math.atan2(c?.direcaoAlvo.y ?? 0, c?.direcaoAlvo.x ?? 0)
    expect(Math.abs(angulo - 0.6)).toBeLessThan(0.03)
  })

  it('com a branca detectada fora da linha (bola na mao), acha a guia ao lado e o anel', () => {
    const deslocada = { x: branca.x, y: branca.y + 3 }
    const c = leContato(cena(true), deslocada, { x: 1, y: 0 }, 60, [deslocada, alvo], RAIO)
    expect(c).not.toBeNull()
    expect(
      Math.hypot((c?.fantasma.x ?? 0) - fantasma.x, (c?.fantasma.y ?? 0) - fantasma.y),
    ).toBeLessThan(0.6)
    expect(c?.alvo).toEqual(alvo)
  })
})
