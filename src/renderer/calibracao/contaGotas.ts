import {
  amostrarFeltro,
  estimarFeltroAutomatico,
  mascaraFeltro,
  type AmostraFeltro,
  type Regiao as RegiaoNucleo,
} from '../../nucleo/imagem/amostragem'
import { type ImagemRGBA } from '../../nucleo/imagem/imagem'
import { type ModeloFeltro } from '../../nucleo/imagem/cor'
import type { Vetor } from '../../nucleo/fisica/geometria'
import { criaMascara, type Mascara } from '../../nucleo/imagem/imagem'

export interface Regiao {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

/** Lado do quadrado de amostragem em volta do ponto clicado (16x16 pixels = 8 em cada lado). */
const LADO_AMOSTRA = 16

/** Estado da UI do conta-gotas. Tudo serializavel para depuracao. */
export interface EstadoContaGotas {
  readonly ativo: boolean
  readonly regiao: Regiao | null
  readonly feltro: ModeloFeltro | null
  readonly modoAutomatico: boolean
  readonly mascaraVisivel: boolean
  readonly amostras: readonly AmostraFeltro[] /** Todas as amostras de clique acumuladas. */
  readonly numCliques: number /** Quantas vezes o usuario clicou no feltro. */
}

/**
 * Logica da calibracao manual da cor da mesa por conta-gotas.
 * O usuario clica em um ou mais pontos do feltro; cada clique amostra uma regiao
 * de 16x16 pixels ao redor. As amostras sao combinadas (mediana circular do H,
 * mediana de S e V) para formar o feltro final. Isso funciona melhor em mesas
 * escuras, onde o matiz pode variar entre areas.
 * Sem DOM: so estado e calculos, para ser testavel em Vitest.
 */
export class ContaGotas {
  private ativo_ = false
  private amostras: AmostraFeltro[] = []
  private feltroManual: ModeloFeltro | null = null
  private usarAutomatico = true
  private mascaraVisivel = false

  get estado(): EstadoContaGotas {
    return {
      ativo: this.ativo_,
      regiao: this.regiao,
      feltro: this.feltroAtual,
      modoAutomatico: this.usarAutomatico,
      mascaraVisivel: this.mascaraVisivel,
      amostras: this.amostras,
      numCliques: this.amostras.length,
    }
  }

  /** Regiao de 16x16 pixels centrada no ultimo ponto clicado (nao usada no renderer atualmente). */
  readonly regiao: Regiao | null = null

  /** Feltro a usar: manual (H/S/V ajustados) > combinado das amostras > automatico (null = estimaFeltro). */
  get feltroAtual(): ModeloFeltro | null {
    if (this.feltroManual) return this.feltroManual
    if (this.amostras.length > 0) return this.combinarAmostras(this.amostras).feltro
    return null
  }

  get ativo(): boolean {
    return this.ativo_
  }

  /** Quantos pixels da regiao sao necessarios para uma amostra valida. */
  static readonly PIXEL_MINIMO = 8

  ativar(): void {
    this.ativo_ = true
    this.amostras = []
    this.usarAutomatico = false
    this.feltroManual = null
    this.mascaraVisivel = true
  }

  desativar(): void {
    this.ativo_ = false
    this.amostras = []
    this.feltroManual = null
    this.usarAutomatico = true
    this.mascaraVisivel = false
  }

  alternar(): void {
    if (this.ativo_) this.desativar()
    else this.ativar()
  }

  /**
   * Clique no feltro: amostra a regiao de 16x16 ao redor do ponto e acumula.
   * Muitos cliques em areas diferentes do feltro melhoram a precisao em mesas
   * com matiz variavel (ex: mesas escuras com sombras).
   */
  clicar(p: Vetor, img: ImagemRGBA): AmostraFeltro | null {
    if (!this.ativo_) return null
    const metade = LADO_AMOSTRA / 2
    const regiao: Regiao = {
      x0: p.x - metade,
      y0: p.y - metade,
      x1: p.x + metade,
      y1: p.y + metade,
    }
    const amostra = amostrarFeltro(img, regiao)
    if (amostra === null) return null
    this.amostras.push(amostra)
    this.usarAutomatico = false
    this.feltroManual = null
    return amostra
  }

  /** Limpa todas as amostras sem desativar o conta-gotas. */
  limparSelecao(): void {
    this.amostras = []
    this.feltroManual = null
  }

  /** Desfaz a ultima amostra. */
  desfazerUltima(): void {
    this.amostras.pop()
    if (this.amostras.length === 0) {
      this.usarAutomatico = true
      this.feltroManual = null
    }
  }

  /** Ajusta o matiz do feltro manual (graus 0-360). */
  setMatiz(matiz: number): void {
    const h = Math.max(0, Math.min(360, matiz))
    this.usarAutomatico = false
    const base = this.feltroManual ??
      this.feltroAtual ?? {
        matiz: h,
        tolerancia: 12,
        saturacaoMinima: 0.18,
        valorMinimo: 0.2,
      }
    this.feltroManual = { ...base, matiz: h }
  }

  /** Ajusta a tolerancia do matiz (graus). */
  setTolerancia(tolerancia: number): void {
    const t = Math.max(1, Math.min(90, tolerancia))
    this.usarAutomatico = false
    const base = this.feltroManual ??
      this.feltroAtual ?? {
        matiz: 195,
        tolerancia: t,
        saturacaoMinima: 0.18,
        valorMinimo: 0.2,
      }
    this.feltroManual = { ...base, tolerancia: t }
  }

  /** Ajusta a saturacao minima (0-1). */
  setSaturacaoMinima(s: number): void {
    const v = Math.max(0, Math.min(1, s))
    this.usarAutomatico = false
    const base = this.feltroManual ??
      this.feltroAtual ?? {
        matiz: 195,
        tolerancia: 12,
        saturacaoMinima: v,
        valorMinimo: 0.2,
      }
    this.feltroManual = { ...base, saturacaoMinima: v }
  }

  /** Ajusta o valor minimo (0-1). */
  setValorMinimo(v: number): void {
    const val = Math.max(0, Math.min(1, v))
    this.usarAutomatico = false
    const base = this.feltroManual ??
      this.feltroAtual ?? {
        matiz: 195,
        tolerancia: 12,
        saturacaoMinima: 0.18,
        valorMinimo: val,
      }
    this.feltroManual = { ...base, valorMinimo: val }
  }

  /** Volta para estimacao automatica por quadro (estimaFeltro). */
  usarEstimacaoAutomatica(): void {
    this.usarAutomatico = true
    this.feltroManual = null
  }

  /** Define o feltro manualmente (usado pela estimativa automatica e pelos inputs H/S/V). */
  definirFeltro(feltro: ModeloFeltro): void {
    this.usarAutomatico = false
    this.feltroManual = { ...feltro }
    this.amostras = []
  }

  /** Roda a estimativa automatica de cor na imagem e aplica o resultado. Devolve a amostra ou null. */
  aplicarEstimativaAutomatica(img: ImagemRGBA): AmostraFeltro | null {
    const amostra = estimarFeltroAutomatico(img)
    if (amostra === null) return null
    this.definirFeltro(amostra.feltro)
    this.amostras = [amostra]
    return amostra
  }

  /** Mostra/oculta a mascara de segmento. */
  alternarMascara(): void {
    this.mascaraVisivel = !this.mascaraVisivel
  }

  /**
   * Combina varias amostras em um feltro unico: mediana circular do H,
   * mediana de S e V, tolerancia baseada no desvio entre as amostras.
   */
  private combinarAmostras(amostras: readonly AmostraFeltro[]): AmostraFeltro {
    const matizes = amostras.map((a) => a.feltro.matiz)
    const saturacoes = amostras.map((a) => a.feltro.saturacaoMinima)
    const valores = amostras.map((a) => a.feltro.valorMinimo)
    const tolerancias = amostras.map((a) => a.feltro.tolerancia)

    // Mediana circular do matiz
    const referencia = matizes[0]
    const ajustados = matizes.map((h) => {
      let a = h - referencia
      while (a <= -180) a += 360
      while (a >= 180) a -= 360
      return a
    })
    const medianaAjustada = mediana(ajustados)
    let matiz = referencia + (medianaAjustada ?? 0)
    while (matiz < 0) matiz += 360
    while (matiz >= 360) matiz -= 360

    const saturacaoMinima = mediana(saturacoes) ?? 0.18
    const valorMinimo = mediana(valores) ?? 0.2
    const tolerancia = mediana(tolerancias) ?? 12

    const feltro: ModeloFeltro = { matiz, tolerancia, saturacaoMinima, valorMinimo }

    const total = amostras.reduce((s, a) => s + a.total, 0)
    const usados = amostras.reduce((s, a) => s + a.usados, 0)
    const descartados = amostras.reduce((s, a) => s + a.descartados, 0)

    return {
      feltro,
      total,
      usados,
      descartados,
      varianciaH: 0, // nao eh relevante para amostras combinadas
    }
  }

  /** Calcula a mascara de segmento (1 = feltro) para a imagem e feltro informados. */
  mascara(img: ImagemRGBA, feltro: ModeloFeltro): Mascara {
    return mascaraFeltro(img, feltro)
  }

  /** Mascara vazia do tamanho da imagem (para quando nao ha feltro definido). */
  mascaraVazia(largura: number, altura: number): Mascara {
    return criaMascara(largura, altura)
  }

  /** Fração de pixels classificados como feltro (0 a 1). Usado para validar a calibracao. */
  coberturaFeltro(img: ImagemRGBA, feltro: ModeloFeltro): number {
    const mascara = mascaraFeltro(img, feltro)
    let nFeltro = 0
    for (const v of mascara.dados) nFeltro += v
    return nFeltro / mascara.dados.length
  }
}

function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null
  const ordenados = [...valores].sort((a, b) => a - b)
  return ordenados[Math.floor(ordenados.length / 2)] ?? null
}

function regiaoParaNucleo(r: Regiao): RegiaoNucleo {
  return { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 }
}

export { regiaoParaNucleo }
