import { describe, expect, it } from 'vitest'
import {
  amostrarFeltro,
  estimarFeltroAutomatico,
  mascaraFeltro,
  type Regiao,
} from '../../../src/nucleo/imagem/amostragem'
import { type ImagemRGBA } from '../../../src/nucleo/imagem/imagem'

function hsvParaRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let r: number
  let g: number
  let b: number
  if (h >= 0 && h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

function imagemSintetica(
  largura: number,
  altura: number,
  cor: (x: number, y: number) => [number, number, number],
): ImagemRGBA {
  const dados = new Uint8ClampedArray(largura * altura * 4)
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = (y * largura + x) * 4
      const [r, g, b] = cor(x, y)
      dados[i] = r
      dados[i + 1] = g
      dados[i + 2] = b
      dados[i + 3] = 255
    }
  }
  return { largura, altura, dados }
}

const regiaoCheia: Regiao = { x0: 0, y0: 0, x1: 100, y1: 100 }

function matizPertoDe(valor: number, esperado: number): void {
  expect(valor).toBeGreaterThan(esperado - 3)
  expect(valor).toBeLessThan(esperado + 3)
}

describe('amostrarFeltro', () => {
  it('deteta feltro azul-verde uniforme com pouca variação', () => {
    const img = imagemSintetica(100, 100, () => hsvParaRgb(195, 0.4, 0.5))
    const amostra = amostrarFeltro(img, regiaoCheia)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    expect(amostra.usados).toBe(amostra.total)
    expect(amostra.descartados).toBe(0)
    matizPertoDe(amostra.feltro.matiz, 195)
    expect(amostra.feltro.tolerancia).toBeGreaterThanOrEqual(6)
    expect(amostra.feltro.tolerancia).toBeLessThanOrEqual(40)
    expect(amostra.feltro.saturacaoMinima).toBeGreaterThan(0)
    expect(amostra.feltro.valorMinimo).toBeGreaterThan(0)
  })

  it('descarta sombras (V baixo) e preserva o matiz do feltro', () => {
    const img = imagemSintetica(100, 100, (x) => {
      const sombra = x < 20 ? 0.02 : 0.5 // metade esquerda muito escura (abaixo do limite 0.04)
      return hsvParaRgb(195, 0.4, sombra)
    })
    const amostra = amostrarFeltro(img, regiaoCheia)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    expect(amostra.usados).toBe(80 * 100) // só a parte direita é útil
    expect(amostra.descartados).toBe(0)
    expect(amostra.total).toBe(amostra.usados + amostra.descartados)
    matizPertoDe(amostra.feltro.matiz, 195)
  })

  it('descarta reflexos cinza (S baixo) e preserva o matiz', () => {
    const img = imagemSintetica(100, 100, (x) => {
      const reflexo = x < 30 // branco/cinza à esquerda
      return reflexo ? hsvParaRgb(0, 0.05, 0.9) : hsvParaRgb(195, 0.4, 0.5)
    })
    const amostra = amostrarFeltro(img, regiaoCheia)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    expect(amostra.usados).toBe(70 * 100)
    matizPertoDe(amostra.feltro.matiz, 195)
  })

  it('ignora uma mancha de outra cor (bola vermelha) dentro da região', () => {
    const img = imagemSintetica(100, 100, (x, y) => {
      const dentro = x >= 40 && x < 60 && y >= 40 && y < 60 // bola vermelha no centro
      return dentro ? hsvParaRgb(0, 0.9, 0.6) : hsvParaRgb(195, 0.4, 0.5)
    })
    const amostra = amostrarFeltro(img, regiaoCheia)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    expect(amostra.descartados).toBeGreaterThan(0)
    matizPertoDe(amostra.feltro.matiz, 195)
    expect(amostra.feltro.matiz).toBeGreaterThan(30) // não virou vermelho
  })

  it('devolve null quando a região está toda escura (sombra)', () => {
    const img = imagemSintetica(100, 100, () => hsvParaRgb(195, 0.4, 0.02))
    expect(amostrarFeltro(img, regiaoCheia)).toBeNull()
  })

  it('deteta feltro escuro/preto (V baixo mas acima do limite)', () => {
    const img = imagemSintetica(100, 100, () => hsvParaRgb(200, 0.5, 0.15))
    const amostra = amostrarFeltro(img, regiaoCheia)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    matizPertoDe(amostra.feltro.matiz, 200)
    expect(amostra.feltro.valorMinimo).toBeLessThan(0.1)
  })

  it('deteta feltro muito escuro com limites automaticamente relaxados', () => {
    const img = imagemSintetica(100, 100, () => hsvParaRgb(200, 0.3, 0.08))
    const amostra = amostrarFeltro(img, regiaoCheia)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    matizPertoDe(amostra.feltro.matiz, 200)
  })

  it('devolve null quando a região está toda cinza (sem cor)', () => {
    const img = imagemSintetica(100, 100, () => hsvParaRgb(0, 0, 0.5))
    expect(amostrarFeltro(img, regiaoCheia)).toBeNull()
  })

  it('devolve null quando a região é vazia', () => {
    const img = imagemSintetica(100, 100, () => hsvParaRgb(195, 0.4, 0.5))
    expect(amostrarFeltro(img, { x0: 50, y0: 50, x1: 50, y1: 50 })).toBeNull()
  })

  it('limita a região aos bordos da imagem', () => {
    const img = imagemSintetica(50, 50, () => hsvParaRgb(195, 0.4, 0.5))
    const amostra = amostrarFeltro(img, { x0: -100, y0: -100, x1: 200, y1: 200 })
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    expect(amostra.usados).toBe(50 * 50)
  })
})

describe('estimarFeltroAutomatico', () => {
  it('deteta feltro em imagem uniforme', () => {
    const img = imagemSintetica(120, 120, () => hsvParaRgb(195, 0.4, 0.5))
    const amostra = estimarFeltroAutomatico(img)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    matizPertoDe(amostra.feltro.matiz, 195)
    expect(amostra.usados).toBeGreaterThan(0)
  })

  it('escolhe a regiao com mais pixels uteis quando ha areas inuteis', () => {
    const img = imagemSintetica(120, 120, (x) => {
      // Metade esquerda e inutil (cinza escuro), metade direita e feltro
      if (x < 40) return hsvParaRgb(0, 0, 0.05)
      return hsvParaRgb(195, 0.4, 0.5)
    })
    const amostra = estimarFeltroAutomatico(img)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    matizPertoDe(amostra.feltro.matiz, 195)
  })

  it('devolve null quando a imagem nao tem feltro valido', () => {
    const img = imagemSintetica(120, 120, () => hsvParaRgb(0, 0, 0.5))
    expect(estimarFeltroAutomatico(img)).toBeNull()
  })
})

describe('mascaraFeltro', () => {
  it('segmenta feltro vs bola vermelha corretamente', () => {
    const img = imagemSintetica(100, 100, (x, y) => {
      const dentro = x >= 40 && x < 60 && y >= 40 && y < 60
      return dentro ? hsvParaRgb(0, 0.9, 0.6) : hsvParaRgb(195, 0.4, 0.5)
    })
    const amostra = amostrarFeltro(img, regiaoCheia)
    expect(amostra).not.toBeNull()
    if (!amostra) throw new Error('sem amostra')
    const mascara = mascaraFeltro(img, amostra.feltro)
    expect(mascara.largura).toBe(100)
    expect(mascara.altura).toBe(100)
    expect(mascara.dados[50 * 100 + 50]).toBe(0) // bola vermelha não é feltro
    expect(mascara.dados[10 * 100 + 10]).toBe(1) // feltro
  })
})
