import { criaMascara, type ImagemRGBA, type Mascara } from './imagem'

/**
 * Cor do feltro. Medido no modo treino (iPhone 16): matiz 190-203 graus em toda a mesa, inclusive
 * no halo da bola na mao (so a saturacao cai, para ~0.29). A bola azul fica em ~218 graus.
 */
export interface ModeloFeltro {
  /** Matiz central, em graus. */
  readonly matiz: number
  /** Distancia maxima de matiz, em graus, para ainda ser feltro. */
  readonly tolerancia: number
  /** Saturacao minima (0 a 1) para ser feltro. */
  readonly saturacaoMinima: number
  /** Valor minimo (0 a 1) para ser feltro. */
  readonly valorMinimo: number
}

export const FELTRO_PADRAO: Omit<ModeloFeltro, 'matiz'> = {
  tolerancia: 12,
  saturacaoMinima: 0.18,
  valorMinimo: 0.2,
}

/** Matiz em graus (0 a 360) de um pixel; -1 quando o pixel e cinza. */
export function matiz(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d === 0) return -1
  let h: number
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h *= 60
  return h < 0 ? h + 360 : h
}

export function distanciaMatiz(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/** Matiz dominante entre os pixels saturados: numa imagem recortada na mesa, e o feltro. */
export function estimaFeltro(img: ImagemRGBA): ModeloFeltro {
  const caixas = new Float64Array(180)
  const { dados } = img
  for (let i = 0; i < dados.length; i += 4 * 3) {
    const r = dados[i] ?? 0
    const g = dados[i + 1] ?? 0
    const b = dados[i + 2] ?? 0
    const max = Math.max(r, g, b)
    if (max < 64 || (max - Math.min(r, g, b)) / max < 0.25) continue
    const h = matiz(r, g, b)
    if (h >= 0) caixas[Math.min(179, Math.floor(h / 2))] += 1
  }
  let pico = 0
  for (let i = 1; i < 180; i++) if (caixas[i] > caixas[pico]) pico = i
  // Refina com a media ponderada em volta do pico (+-8 graus), tratando a volta do 360.
  let soma = 0
  let peso = 0
  for (let k = -4; k <= 4; k++) {
    const indice = (pico + k + 180) % 180
    const w = caixas[indice]
    soma += (pico + k) * 2 * w + w
    peso += w
  }
  const centro = peso > 0 ? soma / peso : pico * 2 + 1
  return { matiz: (centro + 360) % 360, ...FELTRO_PADRAO }
}

/** 1 onde o pixel NAO e feltro (bolas, linhas, buracos), 0 no feltro. */
export function mascaraNaoFeltro(img: ImagemRGBA, feltro: ModeloFeltro): Mascara {
  const mascara = criaMascara(img.largura, img.altura)
  const { dados } = img
  const valorMinimo = feltro.valorMinimo * 255
  for (let p = 0, i = 0; p < mascara.dados.length; p++, i += 4) {
    const r = dados[i] ?? 0
    const g = dados[i + 1] ?? 0
    const b = dados[i + 2] ?? 0
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const eFeltro =
      max >= valorMinimo &&
      (max - min) / max >= feltro.saturacaoMinima &&
      distanciaMatiz(matiz(r, g, b), feltro.matiz) <= feltro.tolerancia
    mascara.dados[p] = eFeltro ? 0 : 1
  }
  return mascara
}

/** Pixel "branco" da bola branca (que e creme no jogo: saturacao ~0.11). */
export function eBranco(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b)
  return max >= 190 && (max - Math.min(r, g, b)) / max <= 0.25
}
