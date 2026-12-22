import { CONFIG } from '../../nucleo/config'
import { DetectorMesaParada } from '../../nucleo/deteccao/estadoMesa'
import { paraCinza } from '../../nucleo/imagem/cinza'
import type { PedidoPipeline, ResultadoPipeline } from '../pipeline/mensagens'

/*
 * Pipeline de analise fora da thread da tela. Por enquanto so diz se a mesa esta parada;
 * a deteccao de bolas (F4) e da mira (F5) entra aqui, sempre chamando funcoes do nucleo.
 */

const escopo = self as unknown as DedicatedWorkerGlobalScope
const detector = new DetectorMesaParada(CONFIG.mesaParada)
let reduzido: OffscreenCanvas | null = null

escopo.onmessage = (evento: MessageEvent<PedidoPipeline>) => {
  const inicio = performance.now()
  const { bitmap, roi } = evento.data
  const r = roi ?? { x0: 0, y0: 0, x1: bitmap.width, y1: bitmap.height }
  const larguraRoi = Math.max(1, r.x1 - r.x0)
  const alturaRoi = Math.max(1, r.y1 - r.y0)
  const largura = Math.max(1, Math.round(larguraRoi * CONFIG.mesaParada.escala))
  const altura = Math.max(1, Math.round(alturaRoi * CONFIG.mesaParada.escala))

  if (reduzido === null || reduzido.width !== largura || reduzido.height !== altura) {
    reduzido = new OffscreenCanvas(largura, altura)
    detector.reinicia()
  }
  const ctx = reduzido.getContext('2d', { willReadFrequently: true })
  if (ctx === null) {
    bitmap.close()
    return
  }

  // A reducao de tamanho e feita pelo drawImage (rapido); o nucleo so ve a imagem pequena.
  ctx.drawImage(bitmap, r.x0, r.y0, larguraRoi, alturaRoi, 0, 0, largura, altura)
  bitmap.close()
  const pixels = ctx.getImageData(0, 0, largura, altura).data
  const mesaParada = detector.atualiza(paraCinza(pixels, largura * altura))

  const resultado: ResultadoPipeline = {
    mesaParada,
    diferenca: detector.ultimaDiferenca,
    ms: performance.now() - inicio,
  }
  escopo.postMessage(resultado)
}
