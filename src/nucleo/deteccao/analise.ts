import { mesaEmPixels, type CalibracaoNormalizada } from '../calibracao'
import type { ModeloFeltro } from '../imagem/cor'
import type { Retangulo, Vetor } from '../fisica/geometria'
import { recorta, reduz, type ImagemRGBA } from '../imagem/imagem'
import type { OpcoesDeteccaoBolas } from './bolas'

/** Raio de bola desejado na imagem analisada: o bastante para detectar, pouco para ser rapido. */
const RAIO_ALVO = 9

export interface ParametrosAnalise {
  /** Recorte do frame (pixels inteiros) que vai para a analise: a area jogavel. */
  readonly roi: Retangulo
  /** Fator inteiro de reducao aplicado ao recorte. */
  readonly fator: number
  /** Opcoes da deteccao de bolas, ja em coordenadas da imagem reduzida. */
  readonly opcoesBolas: OpcoesDeteccaoBolas
}

/**
 * Converte a calibracao em parametros de analise. O app (worker) e os testes usam isto, para que
 * os dois analisem exatamente o mesmo recorte na mesma escala.
 *
 * @param feltro Cor do feltro para usar na deteccao. Ausente = estimacao automatica por quadro
 *   (estimaFeltro), preservando o comportamento atual.
 */
export function parametrosAnalise(
  calibracao: CalibracaoNormalizada,
  larguraFrame: number,
  alturaFrame: number,
  feltro?: ModeloFeltro,
): ParametrosAnalise {
  const mesa = mesaEmPixels(calibracao, larguraFrame, alturaFrame)
  const roi: Retangulo = {
    x0: Math.floor(mesa.jogavel.x0),
    y0: Math.floor(mesa.jogavel.y0),
    x1: Math.ceil(mesa.jogavel.x1),
    y1: Math.ceil(mesa.jogavel.y1),
  }
  const fator = Math.max(1, Math.round(mesa.raio / RAIO_ALVO))
  const paraAnalise = (p: Vetor): Vetor => ({
    x: (p.x - roi.x0) / fator,
    y: (p.y - roi.y0) / fator,
  })
  return {
    roi,
    fator,
    opcoesBolas: {
      raio: mesa.raio / fator,
      // Uma bola dentro da boca da caçapa ja esta caindo: nao interessa para a mira.
      zonasExcluidas: mesa.cacapas.map((c) => ({
        centro: paraAnalise(c.centro),
        raio: (c.raioCaptura * 0.8) / fator,
      })),
      ...(feltro !== undefined ? { feltro } : {}),
    },
  }
}

/** Ponto da imagem analisada de volta para pixels do frame. */
export function paraFrame(p: Vetor, parametros: ParametrosAnalise): Vetor {
  return {
    x: parametros.roi.x0 + p.x * parametros.fator,
    y: parametros.roi.y0 + p.y * parametros.fator,
  }
}

/** Recorte + reducao em CPU (testes e ferramentas). No app, a GPU faz isso no createImageBitmap. */
export function prepararAnalise(
  frame: ImagemRGBA,
  calibracao: CalibracaoNormalizada,
): ParametrosAnalise & { readonly imagem: ImagemRGBA } {
  const parametros = parametrosAnalise(calibracao, frame.largura, frame.altura)
  const { roi, fator } = parametros
  const imagem = reduz(recorta(frame, roi.x0, roi.y0, roi.x1, roi.y1), fator)
  return { ...parametros, imagem }
}
