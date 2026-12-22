import { CONFIG } from '../../nucleo/config'
import { detectaBolas } from '../../nucleo/deteccao/bolas'
import { DetectorMesaParada } from '../../nucleo/deteccao/estadoMesa'
import { paraCinza } from '../../nucleo/imagem/cinza'
import type { PedidoPipeline, ResultadoPipeline } from '../pipeline/mensagens'

/*
 * Analise fora da thread da tela: estado da mesa em todo quadro e deteccao das bolas quando a
 * mesa para. Toda a logica esta no nucleo; aqui so ha a ponte com o canvas.
 */

const escopo = self as unknown as DedicatedWorkerGlobalScope
const detector = new DetectorMesaParada(CONFIG.mesaParada)
let tela: OffscreenCanvas | null = null
/** Com a mesa parada as bolas nao mudam: a deteccao e refeita so de tempos em tempos. */
let ultimaDeteccao = 0
const INTERVALO_DETECCAO_MS = 500

escopo.onmessage = (evento: MessageEvent<PedidoPipeline>) => {
  const inicio = performance.now()
  const { bitmap, opcoesBolas } = evento.data
  const { width: largura, height: altura } = bitmap

  if (tela === null || tela.width !== largura || tela.height !== altura) {
    tela = new OffscreenCanvas(largura, altura)
    detector.reinicia()
    ultimaDeteccao = 0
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

  let bolas: ResultadoPipeline['bolas'] = null
  let branca: number | null = null
  const agora = performance.now()
  if (opcoesBolas !== null && mesaParada && agora - ultimaDeteccao >= INTERVALO_DETECCAO_MS) {
    const resultado = detectaBolas({ largura, altura, dados: pixels }, opcoesBolas)
    bolas = resultado.bolas.map((b) => b.centro)
    branca = resultado.branca
    ultimaDeteccao = agora
  }
  if (!mesaParada) ultimaDeteccao = 0

  const resposta: ResultadoPipeline = {
    mesaParada,
    diferenca: detector.ultimaDiferenca,
    ms: performance.now() - inicio,
    bolas,
    branca,
  }
  escopo.postMessage(resposta)
}
