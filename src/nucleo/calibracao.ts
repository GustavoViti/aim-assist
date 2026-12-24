import { CONFIG } from './config'
import { type ModeloFeltro } from './imagem/cor'
import type { Retangulo, Vetor } from './fisica/geometria'
import type { Cacapa, Mesa } from './fisica/trajetoria'

/**
 * Calibracao salva em disco. Tudo normalizado (0 a 1) em relacao ao frame, para valer em qualquer
 * resolucao de captura com a mesma proporcao.
 */
export interface CalibracaoNormalizada {
  readonly versao: 1
  readonly nome: string
  /** Cor do feltro, quando calibrada manualmente. Ausente = estimacao automatica por quadro. */
  readonly feltro?: ModeloFeltro
  /** Area jogavel: a linha onde a bola encosta na tabela (nao a madeira). */
  readonly jogavel: Retangulo
  /**
   * Ajuste fino da borda onde o centro da bola rebate, em raios, para dentro da mesa. Medido
   * contra o anel que o jogo desenha na tabela; so a fisica usa (o recorte da deteccao nao muda).
   */
  readonly ajusteRebote?: Retangulo
  /** Raio da bola como fracao da LARGURA do frame. */
  readonly raioBola: number
}

export interface MesaEmPixels extends Mesa {
  readonly jogavel: Retangulo
}

export const PADRAO_NOME_CALIBRACAO = /^[a-z0-9][a-z0-9-]{0,39}$/

export function nomeDeCalibracaoValido(nome: unknown): nome is string {
  return typeof nome === 'string' && PADRAO_NOME_CALIBRACAO.test(nome)
}

function numeroEntre(valor: unknown, min: number, max: number): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= min && valor <= max
}

/** Valida um dado vindo de fora (disco ou IPC). Devolve null se nao for uma calibracao valida. */
export function validaCalibracao(dado: unknown): CalibracaoNormalizada | null {
  if (typeof dado !== 'object' || dado === null) return null
  const c = dado as Record<string, unknown>
  if (c['versao'] !== 1 || !nomeDeCalibracaoValido(c['nome'])) return null
  const j = c['jogavel']
  if (typeof j !== 'object' || j === null) return null
  const r = j as Record<string, unknown>
  const { x0, y0, x1, y1 } = r
  if (!numeroEntre(x0, 0, 1) || !numeroEntre(y0, 0, 1)) return null
  if (!numeroEntre(x1, 0, 1) || !numeroEntre(y1, 0, 1)) return null
  if (x0 >= x1 || y0 >= y1) return null
  if (!numeroEntre(c['raioBola'], 0.001, 0.1)) return null
  const feltro = c['feltro'] as ModeloFeltro | undefined
  if (feltro !== undefined) {
    const f = feltro as unknown as Record<string, unknown>
    const matiz = f['matiz']
    const tolerancia = f['tolerancia']
    const saturacaoMinima = f['saturacaoMinima']
    const valorMinimo = f['valorMinimo']
    const feltroValido =
      typeof matiz === 'number' &&
      Number.isFinite(matiz) &&
      matiz >= 0 &&
      matiz <= 360 &&
      typeof tolerancia === 'number' &&
      Number.isFinite(tolerancia) &&
      tolerancia > 0 &&
      typeof saturacaoMinima === 'number' &&
      Number.isFinite(saturacaoMinima) &&
      saturacaoMinima >= 0 &&
      saturacaoMinima <= 1 &&
      typeof valorMinimo === 'number' &&
      Number.isFinite(valorMinimo) &&
      valorMinimo >= 0 &&
      valorMinimo <= 1
    if (!feltroValido) return null
  }
  return {
    versao: 1,
    nome: c['nome'],
    jogavel: { x0, y0, x1, y1 },
    raioBola: c['raioBola'],
    ...(feltro !== undefined ? { feltro } : {}),
  }
}

/** Seis caçapas: quatro cantos e duas no meio dos lados compridos. */
export function cacapasDaMesa(jogavel: Retangulo, raio: number): Cacapa[] {
  const canto = CONFIG.raioCapturaCanto * raio
  const meio = CONFIG.raioCapturaMeio * raio
  const largura = jogavel.x1 - jogavel.x0
  const altura = jogavel.y1 - jogavel.y0
  const cantos: Vetor[] = [
    { x: jogavel.x0, y: jogavel.y0 },
    { x: jogavel.x1, y: jogavel.y0 },
    { x: jogavel.x0, y: jogavel.y1 },
    { x: jogavel.x1, y: jogavel.y1 },
  ]
  const meios: Vetor[] =
    largura >= altura
      ? [
          { x: jogavel.x0 + largura / 2, y: jogavel.y0 },
          { x: jogavel.x0 + largura / 2, y: jogavel.y1 },
        ]
      : [
          { x: jogavel.x0, y: jogavel.y0 + altura / 2 },
          { x: jogavel.x1, y: jogavel.y0 + altura / 2 },
        ]
  return [
    ...cantos.map((centro) => ({ centro, raioCaptura: canto })),
    ...meios.map((centro) => ({ centro, raioCaptura: meio })),
  ]
}

export function mesaEmPixels(
  calibracao: CalibracaoNormalizada,
  larguraFrame: number,
  alturaFrame: number,
): MesaEmPixels {
  const jogavel: Retangulo = {
    x0: calibracao.jogavel.x0 * larguraFrame,
    y0: calibracao.jogavel.y0 * alturaFrame,
    x1: calibracao.jogavel.x1 * larguraFrame,
    y1: calibracao.jogavel.y1 * alturaFrame,
  }
  const raio = calibracao.raioBola * larguraFrame
  // O centro da bola nunca chega na tabela visivel: ele para a 1 raio dela.
  const ajuste = calibracao.ajusteRebote
  const rebote: Retangulo = {
    x0: jogavel.x0 + raio * (1 + (ajuste?.x0 ?? 0)),
    y0: jogavel.y0 + raio * (1 + (ajuste?.y0 ?? 0)),
    x1: jogavel.x1 - raio * (1 + (ajuste?.x1 ?? 0)),
    y1: jogavel.y1 - raio * (1 + (ajuste?.y1 ?? 0)),
  }
  return { jogavel, rebote, raio, cacapas: cacapasDaMesa(jogavel, raio) }
}
