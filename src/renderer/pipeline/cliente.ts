import { CONFIG } from '../../nucleo/config'
import { paraFrame, type ParametrosAnalise } from '../../nucleo/deteccao/analise'
import type { Vetor } from '../../nucleo/fisica/geometria'
import type { PedidoPipeline, ResultadoPipeline } from './mensagens'

export interface Deteccao {
  /** Centros das bolas, em pixels do frame. */
  readonly bolas: readonly Vetor[]
  readonly branca: Vetor | null
}

export interface ResultadoAnalise {
  readonly mesaParada: boolean
  readonly msWorker: number
  /** Do pedido ate a resposta: recorte + reducao (GPU) + transferencia + worker. */
  readonly msTotal: number
  /** null quando a deteccao nao rodou neste quadro. */
  readonly deteccao: Deteccao | null
  /** Direcao lida na guia do jogo; a escala da analise e uniforme, entao vale igual no frame. */
  readonly mira: Vetor | null
}

/**
 * Manda frames para o worker sem enfileirar: enquanto o worker processa um frame, os seguintes
 * sao descartados. Assim a analise nunca fica atrasada em relacao ao video.
 */
export class ClientePipeline {
  private readonly worker: Worker
  private ocupado = false
  private inicioPedido = 0
  private parametrosPedido: ParametrosAnalise | null = null

  constructor(aoResultado: (resultado: ResultadoAnalise) => void) {
    this.worker = new Worker(new URL('../worker/pipeline.worker.ts', import.meta.url), {
      type: 'module',
    })
    this.worker.onmessage = (evento: MessageEvent<ResultadoPipeline>) => {
      this.ocupado = false
      const r = evento.data
      const parametros = this.parametrosPedido
      let deteccao: Deteccao | null = null
      if (r.bolas !== null && parametros !== null) {
        const bolas = r.bolas.map((p) => paraFrame(p, parametros))
        deteccao = { bolas, branca: r.branca === null ? null : (bolas[r.branca] ?? null) }
      }
      aoResultado({
        mesaParada: r.mesaParada,
        msWorker: r.ms,
        msTotal: performance.now() - this.inicioPedido,
        deteccao,
        mira: r.mira,
      })
    }
    this.worker.onerror = (evento) => {
      this.ocupado = false
      console.error('Erro no worker do pipeline:', evento.message)
    }
  }

  /**
   * Recorta e reduz ja no createImageBitmap (feito pela GPU): mandar o frame inteiro (2556x1180
   * no iPhone 16) e reduzir no worker custava ~49 ms por quadro. Com calibracao, o recorte e a
   * escala sao os mesmos dos testes (parametrosAnalise); sem calibracao, so o estado da mesa.
   */
  enviar(
    origem: HTMLVideoElement | HTMLImageElement,
    larguraFrame: number,
    alturaFrame: number,
    parametros: ParametrosAnalise | null,
  ): void {
    if (this.ocupado) return
    this.ocupado = true
    this.inicioPedido = performance.now()
    this.parametrosPedido = parametros

    const r = parametros?.roi ?? { x0: 0, y0: 0, x1: larguraFrame, y1: alturaFrame }
    const sx = Math.max(0, r.x0)
    const sy = Math.max(0, r.y0)
    const sw = Math.max(1, Math.min(larguraFrame, r.x1) - sx)
    const sh = Math.max(1, Math.min(alturaFrame, r.y1) - sy)
    const largura = parametros ? Math.floor(sw / parametros.fator) : sw * CONFIG.mesaParada.escala
    const altura = parametros ? Math.floor(sh / parametros.fator) : sh * CONFIG.mesaParada.escala

    createImageBitmap(origem, sx, sy, sw, sh, {
      resizeWidth: Math.max(1, Math.round(largura)),
      resizeHeight: Math.max(1, Math.round(altura)),
      resizeQuality: 'medium',
    })
      .then((bitmap) => {
        const pedido: PedidoPipeline = { bitmap, opcoesBolas: parametros?.opcoesBolas ?? null }
        this.worker.postMessage(pedido, [bitmap])
      })
      .catch(() => {
        this.ocupado = false
      })
  }
}
