import type { Vetor } from '../fisica/geometria'
import { eBranco, estimaFeltro, mascaraNaoFeltro, type ModeloFeltro } from '../imagem/cor'
import {
  distanciaNoComponente,
  rotula,
  type Componente,
  type Rotulagem,
} from '../imagem/componentes'
import type { ImagemRGBA } from '../imagem/imagem'
import { abre } from '../imagem/morfologia'

export interface ZonaExcluida {
  readonly centro: Vetor
  readonly raio: number
}

export interface OpcoesDeteccaoBolas {
  /** Raio da bola em pixels DESTA imagem. */
  readonly raio: number
  /** Regioes ignoradas (as caçapas, que tambem sao manchas escuras do tamanho de uma bola). */
  readonly zonasExcluidas: readonly ZonaExcluida[]
  /** Cor do feltro; se ausente, e estimada na propria imagem. */
  readonly feltro?: ModeloFeltro
}

export interface BolaDetectada {
  readonly centro: Vetor
  /** Fracao de pixels brancos no disco (branca ~1, listradas ~0.3-0.7, lisas ~0). */
  readonly fracaoBranca: number
  /** Fracao de pixels de cor forte no disco (branca ~0, listradas e lisas altas). */
  readonly fracaoColorida: number
}

/** Uma mesa de 8 Ball tem no maximo 15 bolas e a branca. */
export const BOLAS_NA_MESA = 16

/**
 * Mais bolas do que cabem na mesa: algo cobre a mesa (a faixa "Suas bolas sao listradas!" no
 * comeco da partida tem letras brancas que parecem bolas, f0028 do teste5). A deteccao nao vale.
 */
export function deteccaoPlausivel(resultado: ResultadoBolas): boolean {
  return resultado.bolas.length <= BOLAS_NA_MESA
}

export interface ResultadoBolas {
  readonly bolas: readonly BolaDetectada[]
  /** Indice da bola branca em `bolas`, ou null (escondida, encaçapada, fora da imagem). */
  readonly branca: number | null
  readonly feltro: ModeloFeltro
  /** Raio medido pela area das bolas isoladas (mediana), ou null. Serve para conferir a calibracao. */
  readonly raioMedido: number | null
}

const LIMITES = {
  /** Area minima de uma mancha, em areas de bola. */
  areaMinima: 0.45,
  /** Ate esta area, com formato de disco, a mancha e uma bola so. */
  areaUmaBola: 1.55,
  /** Acima disto a mancha nem e examinada (so para limitar o custo). */
  areaMaxima: 80,
  /** Para uma bola so: proporcao maxima da caixa e preenchimento minimo da caixa. */
  proporcaoMaxima: 1.5,
  preenchimentoMinimo: 0.55,
  /**
   * Em manchas maiores (bolas encostadas, bola + linha-guia + brilho do taco): o centro de cada
   * bola e um maximo local da distancia ao fundo, com valor perto de 1 raio. Linhas e brilho sao
   * finos (abaixo do minimo); caixas grandes de aviso sao grossas demais (acima do maximo).
   */
  picoMinimo: 0.6,
  picoMaximo: 1.35,
  /** Separacao minima entre centros num grupo, em raios. */
  separacaoMinima: 1.5,
  /** Fracao minima do disco preenchida pela mancha para aceitar uma bola de um grupo. */
  preenchimentoDisco: 0.6,
  /**
   * A branca: o que a separa das listradas e a falta de cor (medido: branca 0.00-0.02, listradas
   * 0.18 ou mais). A fracao de branco cai para ~0.58 durante a mira (sombra, linha e brilho por cima).
   */
  brancaMinimo: 0.45,
  coloridaMaximo: 0.08,
} as const

function dentroDeZona(p: Vetor, zonas: readonly ZonaExcluida[]): boolean {
  return zonas.some((z) => Math.hypot(p.x - z.centro.x, p.y - z.centro.y) < z.raio)
}

/** Centroide dos pixels do componente dentro de um disco: refina o centro de uma bola num grupo. */
function centroNoDisco(
  rotulagem: Rotulagem,
  largura: number,
  c: Componente,
  semente: Vetor,
  raio: number,
): { centro: Vetor; preenchimento: number } {
  let sx = 0
  let sy = 0
  let n = 0
  const r2 = raio * raio
  const x0 = Math.max(c.x0, Math.floor(semente.x - raio))
  const x1 = Math.min(c.x1, Math.ceil(semente.x + raio))
  const y0 = Math.max(c.y0, Math.floor(semente.y - raio))
  const y1 = Math.min(c.y1, Math.ceil(semente.y + raio))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - semente.x
      const dy = y + 0.5 - semente.y
      if (dx * dx + dy * dy > r2) continue
      if (rotulagem.rotulos[y * largura + x] !== c.rotulo) continue
      sx += x + 0.5
      sy += y + 0.5
      n++
    }
  }
  if (n === 0) return { centro: semente, preenchimento: 0 }
  return { centro: { x: sx / n, y: sy / n }, preenchimento: n / (Math.PI * r2) }
}

/** Centros de bola dentro de uma mancha grande, pelos maximos locais da distancia ao fundo. */
function centrosNaMancha(
  rotulagem: Rotulagem,
  largura: number,
  c: Componente,
  raio: number,
): Vetor[] {
  const d = distanciaNoComponente(rotulagem, largura, c)
  const w = c.x1 - c.x0 + 3
  const h = c.y1 - c.y0 + 3
  const minimo = LIMITES.picoMinimo * raio
  const maximo = LIMITES.picoMaximo * raio
  const candidatos: { x: number; y: number; d: number }[] = []
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x
      const v = d[p]
      if (v < minimo || v > maximo) continue
      if (
        v < d[p - 1] ||
        v < d[p + 1] ||
        v < d[p - w] ||
        v < d[p + w] ||
        v < d[p - w - 1] ||
        v < d[p - w + 1] ||
        v < d[p + w - 1] ||
        v < d[p + w + 1]
      ) {
        continue
      }
      candidatos.push({ x: c.x0 + x - 1 + 0.5, y: c.y0 + y - 1 + 0.5, d: v })
    }
  }
  candidatos.sort((a, b) => b.d - a.d)
  const escolhidos: Vetor[] = []
  const separacao = LIMITES.separacaoMinima * raio
  for (const p of candidatos) {
    if (escolhidos.every((e) => Math.hypot(e.x - p.x, e.y - p.y) >= separacao)) escolhidos.push(p)
  }
  return escolhidos
}

function coresNoDisco(
  img: ImagemRGBA,
  centro: Vetor,
  raio: number,
): { branca: number; colorida: number } {
  let brancos = 0
  let coloridos = 0
  let total = 0
  const r = raio * 0.8
  const r2 = r * r
  for (let y = Math.floor(centro.y - r); y <= Math.ceil(centro.y + r); y++) {
    if (y < 0 || y >= img.altura) continue
    for (let x = Math.floor(centro.x - r); x <= Math.ceil(centro.x + r); x++) {
      if (x < 0 || x >= img.largura) continue
      const dx = x + 0.5 - centro.x
      const dy = y + 0.5 - centro.y
      if (dx * dx + dy * dy > r2) continue
      const i = (y * img.largura + x) * 4
      const vr = img.dados[i]
      const vg = img.dados[i + 1]
      const vb = img.dados[i + 2]
      total++
      if (eBranco(vr, vg, vb)) brancos++
      const max = Math.max(vr, vg, vb)
      if (max >= 80 && (max - Math.min(vr, vg, vb)) / max >= 0.5) coloridos++
    }
  }
  if (total === 0) return { branca: 0, colorida: 0 }
  return { branca: brancos / total, colorida: coloridos / total }
}

function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null
  const ordenados = [...valores].sort((a, b) => a - b)
  return ordenados[Math.floor(ordenados.length / 2)] ?? null
}

/**
 * Detecta as bolas numa imagem recortada na area jogavel. Ver estudo, secao 5.1.
 */
export function detectaBolas(img: ImagemRGBA, opcoes: OpcoesDeteccaoBolas): ResultadoBolas {
  const { raio, zonasExcluidas } = opcoes
  const feltro = opcoes.feltro ?? estimaFeltro(img)
  const raioAbertura = Math.max(1, Math.round(raio * 0.15))
  const mascara = abre(mascaraNaoFeltro(img, feltro), raioAbertura)
  const rotulagem = rotula(mascara)
  const areaBola = Math.PI * raio * raio

  const centros: Vetor[] = []
  const raiosIsolados: number[] = []
  for (const c of rotulagem.componentes) {
    const area = c.area / areaBola
    if (area < LIMITES.areaMinima || area > LIMITES.areaMaxima) continue

    if (area <= LIMITES.areaUmaBola) {
      const largura = c.x1 - c.x0 + 1
      const altura = c.y1 - c.y0 + 1
      const proporcao = Math.max(largura, altura) / Math.min(largura, altura)
      const preenchimento = c.area / (largura * altura)
      if (proporcao <= LIMITES.proporcaoMaxima && preenchimento >= LIMITES.preenchimentoMinimo) {
        centros.push({ x: c.cx, y: c.cy })
        raiosIsolados.push(Math.sqrt(c.area / Math.PI))
        continue
      }
    }

    for (const semente of centrosNaMancha(rotulagem, mascara.largura, c, raio)) {
      const { centro, preenchimento } = centroNoDisco(rotulagem, mascara.largura, c, semente, raio)
      if (preenchimento >= LIMITES.preenchimentoDisco) centros.push(centro)
    }
  }

  const bolas = centros
    .filter((centro) => !dentroDeZona(centro, zonasExcluidas))
    .map((centro) => {
      const cores = coresNoDisco(img, centro, raio)
      return { centro, fracaoBranca: cores.branca, fracaoColorida: cores.colorida }
    })

  let branca: number | null = null
  bolas.forEach((b, i) => {
    if (b.fracaoBranca < LIMITES.brancaMinimo || b.fracaoColorida > LIMITES.coloridaMaximo) return
    if (branca === null || b.fracaoBranca > (bolas[branca]?.fracaoBranca ?? 0)) branca = i
  })

  return { bolas, branca, feltro, raioMedido: mediana(raiosIsolados) }
}
