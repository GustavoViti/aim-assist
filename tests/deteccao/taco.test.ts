import { describe, expect, it } from 'vitest'
import { ConfirmaTaco, detectaTaco } from '../../src/nucleo/deteccao/taco'
import type { Vetor } from '../../src/nucleo/fisica/geometria'
import type { ImagemRGBA } from '../../src/nucleo/imagem/imagem'

const LADO = 320
const RAIO = 10
const CENTRO: Vetor = { x: 160, y: 160 }
const FELTRO = [40, 150, 170] as const
/** Taco eletrico do jogo: ciano claro, com matiz de feltro (medido no teste4). */
const TACO = [170, 240, 240] as const

type Cor = readonly [number, number, number]

function mesa(): ImagemRGBA {
  const dados = new Uint8ClampedArray(LADO * LADO * 4)
  for (let i = 0; i < LADO * LADO; i++) {
    // Um pouco de variacao, como o JPEG e o degrade do feltro.
    const v = ((i * 7919) % 9) - 4
    dados[i * 4] = FELTRO[0] + v
    dados[i * 4 + 1] = FELTRO[1] + v
    dados[i * 4 + 2] = FELTRO[2] + v
    dados[i * 4 + 3] = 255
  }
  return { largura: LADO, altura: LADO, dados }
}

function pinta(img: ImagemRGBA, dentro: (x: number, y: number) => Cor | null): void {
  for (let y = 0; y < img.altura; y++) {
    for (let x = 0; x < img.largura; x++) {
      const cor = dentro(x + 0.5, y + 0.5)
      if (!cor) continue
      const i = (y * img.largura + x) * 4
      img.dados[i] = cor[0]
      img.dados[i + 1] = cor[1]
      img.dados[i + 2] = cor[2]
    }
  }
}

function bolaBranca(img: ImagemRGBA): void {
  pinta(img, (x, y) =>
    Math.hypot(x - CENTRO.x, y - CENTRO.y) <= RAIO ? ([240, 236, 225] as const) : null,
  )
}

/** Faixa ao longo de um raio saindo da branca: de/ate em raios, meia largura em pixels. */
function faixa(img: ImagemRGBA, graus: number, de: number, ate: number, meia: number, cor: Cor) {
  const a = (graus * Math.PI) / 180
  const dx = Math.cos(a)
  const dy = Math.sin(a)
  pinta(img, (x, y) => {
    const px = x - CENTRO.x
    const py = y - CENTRO.y
    const ao = px * dx + py * dy
    return ao >= de * RAIO && ao <= ate * RAIO && Math.abs(-px * dy + py * dx) <= meia ? cor : null
  })
}

function grausDe(v: Vetor): number {
  return (Math.atan2(v.y, v.x) * 180) / Math.PI
}

function diferenca(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180)
}

describe('leitura da mira pelo taco', () => {
  it.each([0, 33.5, 90, 151, 222.25, 300])(
    'acha o taco atras da branca (mira %s graus)',
    (mira) => {
      const img = mesa()
      faixa(img, mira + 180, 1.8, 15, 4, TACO)
      bolaBranca(img)
      const taco = detectaTaco(img, CENTRO, { raio: RAIO })
      expect(taco).not.toBeNull()
      expect(diferenca(grausDe(taco?.direcao ?? { x: 0, y: 0 }), mira)).toBeLessThan(0.5)
    },
  )

  it('nao confunde um resto de guia (branco puro) com o taco', () => {
    const img = mesa()
    faixa(img, 40 + 180, 1.8, 15, 4, TACO)
    // Guia: miolo branco com contorno escuro, do lado da mira.
    faixa(img, 40, 1, 9, 3, [20, 40, 45])
    faixa(img, 40, 1, 9, 1.5, [250, 250, 250])
    bolaBranca(img)
    const taco = detectaTaco(img, CENTRO, { raio: RAIO })
    expect(diferenca(grausDe(taco?.direcao ?? { x: 0, y: 0 }), 40)).toBeLessThan(1)
  })

  it('procura so no setor oposto a uma mira de referencia', () => {
    const img = mesa()
    faixa(img, 200, 1.8, 15, 4, TACO)
    faixa(img, 80, 1.8, 15, 4, TACO)
    bolaBranca(img)
    const taco = detectaTaco(img, CENTRO, { raio: RAIO, perto: { x: 1, y: 0 } })
    expect(diferenca(grausDe(taco?.direcao ?? { x: 0, y: 0 }), 20)).toBeLessThan(0.5)
  })

  it('ignora mesa sem taco', () => {
    const img = mesa()
    bolaBranca(img)
    expect(detectaTaco(img, CENTRO, { raio: RAIO })).toBeNull()
  })

  it('ignora a tabela perto da branca (faixa larga, nao estreita)', () => {
    const img = mesa()
    pinta(img, (x) => (x > CENTRO.x + 3 * RAIO ? ([150, 30, 40] as const) : null))
    bolaBranca(img)
    expect(detectaTaco(img, CENTRO, { raio: RAIO })).toBeNull()
  })
})

describe('confirmacao do taco', () => {
  const leste: Vetor = { x: 1, y: 0 }
  const quaseLeste: Vetor = { x: Math.cos(0.01), y: Math.sin(0.01) }
  const norte: Vetor = { x: 0, y: -1 }

  it('so vale depois de 3 leituras seguidas na mesma direcao', () => {
    const c = new ConfirmaTaco()
    expect(c.atualiza(leste)).toBeNull()
    expect(c.atualiza(quaseLeste)).toBeNull()
    expect(c.atualiza(leste)).toEqual(leste)
  })

  it('recomeca quando a direcao pula ou some', () => {
    const c = new ConfirmaTaco()
    c.atualiza(leste)
    c.atualiza(leste)
    expect(c.atualiza(norte)).toBeNull()
    c.atualiza(norte)
    expect(c.atualiza(null)).toBeNull()
    expect(c.atualiza(norte)).toBeNull()
  })
})
