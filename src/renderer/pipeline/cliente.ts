import type { Retangulo } from '../../nucleo/fisica/geometria'
import type { PedidoPipeline, ResultadoPipeline } from './mensagens'

/**
 * Manda frames para o worker sem enfileirar: enquanto o worker processa um frame, os seguintes
 * sao descartados. Assim a analise nunca fica atrasada em relacao ao video.
 */
export class ClientePipeline {
  private readonly worker: Worker
  private ocupado = false

  constructor(aoResultado: (resultado: ResultadoPipeline) => void) {
    this.worker = new Worker(new URL('../worker/pipeline.worker.ts', import.meta.url), {
      type: 'module',
    })
    this.worker.onmessage = (evento: MessageEvent<ResultadoPipeline>) => {
      this.ocupado = false
      aoResultado(evento.data)
    }
    this.worker.onerror = (evento) => {
      this.ocupado = false
      console.error('Erro no worker do pipeline:', evento.message)
    }
  }

  enviar(origem: HTMLVideoElement | HTMLImageElement, roi: Retangulo | null): void {
    if (this.ocupado) return
    this.ocupado = true
    createImageBitmap(origem)
      .then((bitmap) => {
        const pedido: PedidoPipeline = { bitmap, roi }
        this.worker.postMessage(pedido, [bitmap])
      })
      .catch(() => {
        this.ocupado = false
      })
  }
}
