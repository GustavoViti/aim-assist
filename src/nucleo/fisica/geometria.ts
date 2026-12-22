export interface Vetor {
  readonly x: number
  readonly y: number
}

/** Retangulo alinhado aos eixos, com x0 < x1 e y0 < y1. */
export interface Retangulo {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

export type EixoParede = 'x' | 'y' | 'canto'

export interface SaidaRetangulo {
  /** Distancia percorrida ate a parede, em unidades de comprimento (a direcao e unitaria). */
  readonly t: number
  /** 'x' = parede vertical (inverte d.x), 'y' = parede horizontal (inverte d.y), 'canto' = as duas. */
  readonly eixo: EixoParede
}

export const EPSILON = 1e-9

export const vetor = (x: number, y: number): Vetor => ({ x, y })
export const soma = (a: Vetor, b: Vetor): Vetor => ({ x: a.x + b.x, y: a.y + b.y })
export const subtrai = (a: Vetor, b: Vetor): Vetor => ({ x: a.x - b.x, y: a.y - b.y })
export const escala = (a: Vetor, k: number): Vetor => ({ x: a.x * k, y: a.y * k })
export const produtoEscalar = (a: Vetor, b: Vetor): number => a.x * b.x + a.y * b.y
export const comprimento = (a: Vetor): number => Math.hypot(a.x, a.y)
export const distancia = (a: Vetor, b: Vetor): number => Math.hypot(a.x - b.x, a.y - b.y)

/** Devolve o vetor unitario, ou null se o vetor for (quase) nulo. */
export function normaliza(a: Vetor): Vetor | null {
  const c = comprimento(a)
  if (c < EPSILON) return null
  return { x: a.x / c, y: a.y / c }
}

export function pontoNoRaio(origem: Vetor, direcao: Vetor, t: number): Vetor {
  return { x: origem.x + direcao.x * t, y: origem.y + direcao.y * t }
}

export function limitaAoRetangulo(p: Vetor, r: Retangulo): Vetor {
  return {
    x: Math.min(Math.max(p.x, r.x0), r.x1),
    y: Math.min(Math.max(p.y, r.y0), r.y1),
  }
}

/**
 * Menor t >= 0 em que o raio origem + t*direcao toca o circulo (centro, raio).
 * A direcao precisa ser unitaria. Se a origem ja esta dentro do circulo, devolve 0 quando o raio
 * vai na direcao do centro (as bolas ja se encostam) e null quando se afasta.
 */
export function intersecaoRaioCirculo(
  origem: Vetor,
  direcao: Vetor,
  centro: Vetor,
  raio: number,
): number | null {
  const m = subtrai(origem, centro)
  const b = produtoEscalar(m, direcao)
  const c = produtoEscalar(m, m) - raio * raio
  if (c <= 0) return b < 0 ? 0 : null
  if (b >= 0) return null
  const discriminante = b * b - c
  if (discriminante < 0) return null
  return -b - Math.sqrt(discriminante)
}

/** Onde um raio que parte de dentro do retangulo sai dele. Direcao unitaria. */
export function saidaRaioRetangulo(
  origem: Vetor,
  direcao: Vetor,
  r: Retangulo,
): SaidaRetangulo | null {
  const tx =
    direcao.x > EPSILON
      ? (r.x1 - origem.x) / direcao.x
      : direcao.x < -EPSILON
        ? (r.x0 - origem.x) / direcao.x
        : Number.POSITIVE_INFINITY
  const ty =
    direcao.y > EPSILON
      ? (r.y1 - origem.y) / direcao.y
      : direcao.y < -EPSILON
        ? (r.y0 - origem.y) / direcao.y
        : Number.POSITIVE_INFINITY

  if (!Number.isFinite(tx) && !Number.isFinite(ty)) return null

  const t = Math.max(0, Math.min(tx, ty))
  const tolerancia = EPSILON * Math.max(1, t) * 1e3
  if (Math.abs(tx - ty) <= tolerancia) return { t, eixo: 'canto' }
  return { t, eixo: tx < ty ? 'x' : 'y' }
}

export function refleteNaParede(direcao: Vetor, eixo: EixoParede): Vetor {
  switch (eixo) {
    case 'x':
      return { x: -direcao.x, y: direcao.y }
    case 'y':
      return { x: direcao.x, y: -direcao.y }
    case 'canto':
      return { x: -direcao.x, y: -direcao.y }
  }
}
