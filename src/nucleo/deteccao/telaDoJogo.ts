import type { CalibracaoNormalizada } from '../calibracao'
import type { Retangulo } from '../fisica/geometria'
import type { ImagemRGBA } from '../imagem/imagem'

/**
 * Calibracao automatica: o modo treino tem sempre a mesma tela, entao basta achar onde a tela do
 * iPhone esta dentro da imagem capturada (a janela do receptor AirPlay tem barra de titulo e
 * faixas pretas em volta) e encaixar nela a calibracao medida uma vez na gravacao.
 */

/**
 * Modo treino no iPhone 16 deitado (2556x1180), medido na gravacao da tela. Igual a
 * tests/fixtures/treino/calibracao.json (um teste garante).
 */
export const TELA_TREINO = {
  proporcao: 2556 / 1180,
  calibracao: {
    versao: 1,
    nome: 'treino',
    jogavel: { x0: 0.20423, y0: 0.22458, x1: 0.79577, y1: 0.8678 },
    raioBola: 0.0088,
    // Medido no teste5 e no teste6 (60 anéis na tabela): sem isto, o anel do jogo na tabela de
    // baixo ficava 0,12 raio acima da nossa borda, e na esquerda 0,05 raio para dentro.
    ajusteRebote: { x0: 0.05, y0: 0.025, x1: 0.015, y1: 0.125 },
  },
} as const satisfies { proporcao: number; calibracao: CalibracaoNormalizada }

const LIMITES = {
  /** Pixel de conteudo: a faixa preta do receptor e 0; o fundo do jogo fica perto de (18,23,36). */
  brilhoMinimo: 10,
  /** Fracao de pixels de conteudo para uma linha ou coluna contar como parte da tela. */
  fracaoLinha: 0.5,
  /** Linhas escuras seguidas toleradas dentro da tela (cena escura em uma linha so). */
  falhaMaxima: 3,
  /** Diferenca maxima de proporcao em relacao a tela esperada. */
  toleranciaProporcao: 0.04,
} as const

function eConteudo(dados: Uint8ClampedArray | Uint8Array, i: number): boolean {
  return Math.max(dados[i] ?? 0, dados[i + 1] ?? 0, dados[i + 2] ?? 0) > LIMITES.brilhoMinimo
}

/** Maior sequencia de indices verdadeiros, tolerando buracos curtos. Fim exclusivo. */
function maiorSequencia(marcado: readonly boolean[]): { de: number; ate: number } | null {
  let melhor: { de: number; ate: number } | null = null
  let de = -1
  let ultimo = -1
  const fecha = (): void => {
    if (de >= 0 && (!melhor || ultimo + 1 - de > melhor.ate - melhor.de)) {
      melhor = { de, ate: ultimo + 1 }
    }
  }
  for (let i = 0; i < marcado.length; i++) {
    if (!marcado[i]) continue
    if (de < 0 || i - ultimo - 1 > LIMITES.falhaMaxima) {
      fecha()
      de = i
    }
    ultimo = i
  }
  fecha()
  return melhor
}

/**
 * Acha o retangulo da tela do jogo: a maior faixa de linhas com conteudo e, dentro dela, a maior
 * faixa de colunas. Devolve null se a proporcao nao bate com a esperada (outra tela, menu escuro).
 */
export function achaTelaDoJogo(img: ImagemRGBA, proporcao: number): Retangulo | null {
  const { largura, altura, dados } = img
  const linhas: boolean[] = []
  for (let y = 0; y < altura; y++) {
    let n = 0
    for (let x = 0; x < largura; x++) if (eConteudo(dados, (y * largura + x) * 4)) n++
    linhas.push(n >= largura * LIMITES.fracaoLinha)
  }
  const faixaY = maiorSequencia(linhas)
  if (!faixaY) return null

  const colunas: boolean[] = []
  const alturaFaixa = faixaY.ate - faixaY.de
  for (let x = 0; x < largura; x++) {
    let n = 0
    for (let y = faixaY.de; y < faixaY.ate; y++) if (eConteudo(dados, (y * largura + x) * 4)) n++
    colunas.push(n >= alturaFaixa * LIMITES.fracaoLinha)
  }
  const faixaX = maiorSequencia(colunas)
  if (!faixaX) return null

  const tela = { x0: faixaX.de, y0: faixaY.de, x1: faixaX.ate, y1: faixaY.ate }
  const medida = (tela.x1 - tela.x0) / (tela.y1 - tela.y0)
  if (Math.abs(medida / proporcao - 1) > LIMITES.toleranciaProporcao) return null
  return tela
}

/** Leva a calibracao da tela do jogo para o frame capturado, onde a tela ocupa `tela`. */
export function calibracaoNaTela(
  base: CalibracaoNormalizada,
  tela: Retangulo,
  larguraFrame: number,
  alturaFrame: number,
  nome: string,
): CalibracaoNormalizada {
  const w = tela.x1 - tela.x0
  const h = tela.y1 - tela.y0
  const x = (v: number): number => (tela.x0 + v * w) / larguraFrame
  const y = (v: number): number => (tela.y0 + v * h) / alturaFrame
  return {
    versao: 1,
    nome,
    jogavel: {
      x0: x(base.jogavel.x0),
      y0: y(base.jogavel.y0),
      x1: x(base.jogavel.x1),
      y1: y(base.jogavel.y1),
    },
    raioBola: (base.raioBola * w) / larguraFrame,
    ...(base.ajusteRebote ? { ajusteRebote: base.ajusteRebote } : {}),
  }
}
