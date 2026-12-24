import { criaMascara, type ImagemRGBA, type Mascara } from './imagem'
import { distanciaMatiz, matiz, type ModeloFeltro } from './cor'

export interface Regiao {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

export interface AmostraFeltro {
  readonly feltro: ModeloFeltro
  /** Total de pixels na região. */
  readonly total: number
  /** Pixels considerados úteis (não sombras, não cinza). */
  readonly usados: number
  /** Pixels descartados como outlier. */
  readonly descartados: number
  /** Desvio padrão circular do matiz (graus), após remover outliers. */
  readonly varianciaH: number
}

const LIMITE_PIXEL_MINIMO = 8
const SATURACAO_MINIMA_AMOSTRA = 0.06
const VALOR_MINIMO_AMOSTRA = 0.04
const LIMITE_H_GRAUS = 30
const FATORIZA_TOLERANCIA = 2.5
const TOLERANCIA_MINIMA = 6
const TOLERANCIA_MAXIMA = 40

interface OpcoesAmostragem {
  /** Saturacao mínima para considerar um pixel útil (0 a 1). Padrão 0.06. */
  readonly saturacaoMinima?: number
  /** Valor mínimo (brilho) para considerar um pixel útil (0 a 1). Padrão 0.04. */
  readonly valorMinimo?: number
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max)
}

function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null
  const ordenados = [...valores].sort((a, b) => a - b)
  return ordenados[Math.floor(ordenados.length / 2)] ?? null
}

function media(valores: number[]): number {
  if (valores.length === 0) return 0
  let soma = 0
  for (const v of valores) soma += v
  return soma / valores.length
}

function desvioPadrao(valores: number[], mediaVal: number): number {
  if (valores.length === 0) return 0
  let soma = 0
  for (const v of valores) soma += (v - mediaVal) * (v - mediaVal)
  return Math.sqrt(soma / valores.length)
}

/** Matiz dominante via mediana circular em torno de uma referência. */
function medianaCircularHue(hues: number[], referencia: number): number {
  if (hues.length === 0) return 0
  const ajustados = hues.map((h) => {
    let a = h - referencia
    while (a <= -180) a += 360
    while (a >= 180) a -= 360
    return a
  })
  const m = mediana(ajustados)
  if (m === null) return 0
  let h = referencia + m
  while (h < 0) h += 360
  while (h >= 360) h -= 360
  return h
}

/** Desvio padrão circular do matiz em graus, com wrap. */
function desvioPadraoCircularHue(hues: number[], centro: number): number {
  if (hues.length === 0) return 0
  let soma = 0
  for (const h of hues) {
    const d = distanciaMatiz(h, centro)
    soma += d * d
  }
  return Math.sqrt(soma / hues.length)
}

/** Extrai H (graus), S e V (0 a 1) de um pixel RGB. */
function hsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const v = max / 255
  const s = max === 0 ? 0 : d / max
  const h = d === 0 ? -1 : matiz(r, g, b)
  return { h, s, v }
}

/** Pixels úteis de uma região: descarta cinza (H indefinido), sombras (V baixo) e reflexos (S baixo). */
function pixelsUteis(
  img: ImagemRGBA,
  regiao: Regiao,
  opcoes: OpcoesAmostragem = {},
): { h: number[]; s: number[]; v: number[] } | null {
  const ax = Math.max(0, Math.floor(regiao.x0))
  const ay = Math.max(0, Math.floor(regiao.y0))
  const bx = Math.min(img.largura, Math.ceil(regiao.x1))
  const by = Math.min(img.altura, Math.ceil(regiao.y1))
  const largura = Math.max(0, bx - ax)
  const altura = Math.max(0, by - ay)
  if (largura === 0 || altura === 0) return null

  const hs: number[] = []
  const ss: number[] = []
  const vs: number[] = []
  const { dados } = img
  const satMin = opcoes.saturacaoMinima ?? SATURACAO_MINIMA_AMOSTRA
  const valMin = opcoes.valorMinimo ?? VALOR_MINIMO_AMOSTRA

  for (let y = ay; y < by; y++) {
    for (let x = ax; x < bx; x++) {
      const i = (y * img.largura + x) * 4
      const r = dados[i] ?? 0
      const g = dados[i + 1] ?? 0
      const b = dados[i + 2] ?? 0
      const { h, s, v } = hsv(r, g, b)
      if (h < 0) continue
      if (v < valMin) continue
      if (s < satMin) continue
      hs.push(h)
      ss.push(s)
      vs.push(v)
    }
  }

  if (hs.length < LIMITE_PIXEL_MINIMO) return null
  return { h: hs, s: ss, v: vs }
}

function removerOutliers(
  h: number[],
  s: number[],
  v: number[],
  centroH: number,
  mediaS: number,
  mediaV: number,
): { h: number[]; s: number[]; v: number[]; descartados: number } {
  const hs: number[] = []
  const ss: number[] = []
  const vs: number[] = []
  let descartados = 0
  const desvS = desvioPadrao(s, mediaS)
  const desvV = desvioPadrao(v, mediaV)
  const limS = Math.max(0.1, desvS * 2)
  const limV = Math.max(0.1, desvV * 2)
  for (let i = 0; i < h.length; i++) {
    const dh = distanciaMatiz(h[i], centroH)
    const ds = Math.abs(s[i] - mediaS)
    const dv = Math.abs(v[i] - mediaV)
    if (dh > LIMITE_H_GRAUS || ds > limS || dv > limV) {
      descartados++
      continue
    }
    hs.push(h[i])
    ss.push(s[i])
    vs.push(v[i])
  }
  return { h: hs, s: ss, v: vs, descartados }
}

/**
 * Amostra o feltro de uma região retangular da imagem.
 * Devolve null quando não há pixels úteis suficientes (região toda escura,
 * cinza, reflexo ou menor que o mínimo).
 * Em mesas muito escuras tenta automaticamente com limites de brilho mais baixos.
 */
export function amostrarFeltro(img: ImagemRGBA, regiao: Regiao): AmostraFeltro | null {
  let util = pixelsUteis(img, regiao)
  // Se falhou com os limites padrão (mesa escura), tenta com limites mais baixos.
  if (util === null) {
    util = pixelsUteis(img, regiao, { saturacaoMinima: 0.03, valorMinimo: 0.02 })
    if (util === null) return null
  }

  const { h, s, v } = util
  const mediaS = media(s)
  const mediaV = media(v)

  // Mediana circular do H, com referência no primeiro pixel para evitar wrap.
  const centroH = medianaCircularHue(h, h[0])

  const depois = removerOutliers(h, s, v, centroH, mediaS, mediaV)
  const hs = depois.h
  const ss = depois.s
  const vs = depois.v
  const descartados = depois.descartados

  if (hs.length < LIMITE_PIXEL_MINIMO) return null

  const mediaS2 = media(ss)
  const mediaV2 = media(vs)
  const centroH2 = medianaCircularHue(hs, hs[0])
  const varianciaH = desvioPadraoCircularHue(hs, centroH2)

  const tolerancia = clamp(varianciaH * FATORIZA_TOLERANCIA, TOLERANCIA_MINIMA, TOLERANCIA_MAXIMA)
  const saturacaoMinima = clamp(mediaS2 * 0.6, 0.05, 0.5)
  const valorMinimo = clamp(mediaV2 * 0.5, 0.05, 0.6)

  const feltro: ModeloFeltro = {
    matiz: centroH2,
    tolerancia,
    saturacaoMinima,
    valorMinimo,
  }

  return {
    feltro,
    total: h.length + descartados,
    usados: hs.length,
    descartados,
    varianciaH,
  }
}

/**
 * Estima o feltro automaticamente testando um grid de regiões sobre a imagem.
 * Para cada região válida, calcula a cobertura de feltro na imagem inteira e
 * escolhe a que dá cobertura no range ideal (20% a 70%). Isso evita escolher
 * um matiz localizado (ex: sombra ou bola) que não representa a mesa toda.
 * Em mesas escuras tenta grids mais finos e limites mais baixos de brilho/saturação.
 */
export function estimarFeltroAutomatico(img: ImagemRGBA, grade = 3): AmostraFeltro | null {
  const { largura, altura } = img
  interface AmostraComCobertura extends AmostraFeltro {
    readonly cobertura: number
  }
  const candidatos: AmostraComCobertura[] = []

  for (const g of [grade, grade * 2 - 1]) {
    const passoX = Math.floor(largura / g)
    const passoY = Math.floor(altura / g)
    if (passoX < 40 || passoY < 40) continue
    for (let gy = 0; gy < g; gy++) {
      for (let gx = 0; gx < g; gx++) {
        const regiao: Regiao = {
          x0: gx * passoX + passoX * 0.25,
          y0: gy * passoY + passoY * 0.25,
          x1: (gx + 1) * passoX - passoX * 0.25,
          y1: (gy + 1) * passoY - passoY * 0.25,
        }
        const amostra = amostrarFeltro(img, regiao)
        if (amostra !== null) {
          // Calcula a cobertura desse feltro na imagem inteira
          const mascara = mascaraFeltro(img, amostra.feltro)
          let nFeltro = 0
          for (const v of mascara.dados) nFeltro += v
          const cobertura = nFeltro / mascara.dados.length
          candidatos.push({ ...amostra, cobertura })
        }
      }
    }
    if (candidatos.length > 0) break // achou candidatos no grid mais grosso, nao precisa do fino
  }

  if (candidatos.length === 0) return null

  // Prefere cobertura entre 20% e 70% (range ideal de feltro de mesa).
  // Se nenhum bater, escolhe o mais perto de 45%.
  const alvo = 0.45
  let melhor: AmostraComCobertura = candidatos[0]
  let melhorDist = Math.abs(melhor.cobertura - alvo)
  for (const c of candidatos) {
    const dentroDoRange = c.cobertura >= 0.2 && c.cobertura <= 0.7
    const dist = Math.abs(c.cobertura - alvo)
    if (
      (dentroDoRange && !(melhor.cobertura >= 0.2 && melhor.cobertura <= 0.7)) ||
      (dentroDoRange === (melhor.cobertura >= 0.2 && melhor.cobertura <= 0.7) && dist < melhorDist)
    ) {
      melhor = c
      melhorDist = dist
    }
  }

  return melhor
}

/** Máscara 1 = é feltro (inversa legível de mascaraNaoFeltro), para visualização. */
export function mascaraFeltro(img: ImagemRGBA, feltro: ModeloFeltro): Mascara {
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
    mascara.dados[p] = eFeltro ? 1 : 0
  }
  return mascara
}
