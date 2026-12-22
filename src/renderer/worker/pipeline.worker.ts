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
let tela: OffscreenCanvas | null = null

escopo.onmessage = (evento: MessageEvent<PedidoPipeline>) => {
  const inicio = performance.now()
  const { bitmap } = evento.data
  const { width: largura, height: altura } = bitmap

  if (tela === null || tela.width !== largura || tela.height !== altura) {
    tela = new OffscreenCanvas(largura, altura)
    detector.reinicia()
  }
  const ctx = tela.getContext('2d', { willReadFrequently: true })
  if (ctx === null) {
    bitmap.close()
    return
  }

  ctx.drawImage(bitmap, 0, 0)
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
