import { CONFIG } from '../../nucleo/config'
import type { Retangulo } from '../../nucleo/fisica/geometria'
import type { PedidoPipeline, ResultadoPipeline } from './mensagens'

export interface ResultadoComTempo extends ResultadoPipeline {
  /** Do pedido ate a resposta: recorte + reducao (GPU) + transferencia + worker. */
  readonly msTotal: number
}

/**
 * Manda frames para o worker sem enfileirar: enquanto o worker processa um frame, os seguintes
 * sao descartados. Assim a analise nunca fica atrasada em relacao ao video.
 */
export class ClientePipeline {
  private readonly worker: Worker
  private ocupado = false
  private inicioPedido = 0

  constructor(aoResultado: (resultado: ResultadoComTempo) => void) {
    this.worker = new Worker(new URL('../worker/pipeline.worker.ts', import.meta.url), {
      type: 'module',
    })
    this.worker.onmessage = (evento: MessageEvent<ResultadoPipeline>) => {
      this.ocupado = false
      aoResultado({ ...evento.data, msTotal: performance.now() - this.inicioPedido })
    }
    this.worker.onerror = (evento) => {
      this.ocupado = false
      console.error('Erro no worker do pipeline:', evento.message)
    }
  }

  /**
   * Recorta a mesa e reduz o tamanho ja no createImageBitmap (feito pela GPU). Mandar o frame
   * inteiro (2556x1180 no iPhone 16) e reduzir no worker custava ~49 ms por quadro.
   */
  enviar(
    origem: HTMLVideoElement | HTMLImageElement,
    larguraFrame: number,
    alturaFrame: number,
    roi: Retangulo | null,
  ): void {
    if (this.ocupado) return
    this.ocupado = true
    this.inicioPedido = performance.now()
    const r = roi ?? { x0: 0, y0: 0, x1: larguraFrame, y1: alturaFrame }
    const sx = Math.max(0, Math.floor(r.x0))
    const sy = Math.max(0, Math.floor(r.y0))
    const sw = Math.max(1, Math.min(larguraFrame, Math.ceil(r.x1)) - sx)
    const sh = Math.max(1, Math.min(alturaFrame, Math.ceil(r.y1)) - sy)
    const fator = CONFIG.mesaParada.escala
    createImageBitmap(origem, sx, sy, sw, sh, {
      resizeWidth: Math.max(1, Math.round(sw * fator)),
      resizeHeight: Math.max(1, Math.round(sh * fator)),
      resizeQuality: 'low',
    })
      .then((bitmap) => {
        const pedido: PedidoPipeline = { bitmap }
        this.worker.postMessage(pedido, [bitmap])
      })
      .catch(() => {
        this.ocupado = false
      })
  }
}
