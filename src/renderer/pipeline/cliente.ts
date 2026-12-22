import { CONFIG } from '../../nucleo/config'
import { paraFrame, type ParametrosAnalise } from '../../nucleo/deteccao/analise'
import type { Vetor } from '../../nucleo/fisica/geometria'
import type { ContatoDoJogo } from '../../nucleo/fisica/trajetoria'
import type { PedidoPipeline, RespostaPipeline } from './mensagens'

export interface Deteccao {
  /** Centros das bolas, em pixels do frame. */
  readonly bolas: readonly Vetor[]
  readonly branca: Vetor | null
}

export interface ResultadoAnalise {
  readonly mesaParada: boolean
  readonly msWorker: number
  /** Partes do tempo: criar o bitmap reduzido (GPU), copiar os pixels no worker, bolas e mira. */
  readonly tempos: {
    readonly bitmap: number
    readonly leitura: number
    readonly bolas: number
    readonly mira: number
  }
  /** Do pedido ate a resposta: recorte + reducao (GPU) + transferencia + worker. */
  readonly msTotal: number
  /** null quando a deteccao nao rodou neste quadro. */
  readonly deteccao: Deteccao | null
  /** Direcao lida na guia do jogo; a escala da analise e uniforme, entao vale igual no frame. */
  readonly mira: Vetor | null
  readonly origemMira: 'guia' | 'taco' | null
  /** Primeiro contato desenhado pelo jogo, em pixels do frame. */
  readonly contato: ContatoDoJogo | null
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
  private msBitmap = 0
  /** Le direto do VideoFrame (captura ao vivo). Desliga sozinho se o worker nao conseguir. */
  private usarQuadro = true
  private ultimoPedidoFoiQuadro = false

  constructor(aoResultado: (resultado: ResultadoAnalise) => void) {
    this.worker = new Worker(new URL('../worker/pipeline.worker.ts', import.meta.url), {
      type: 'module',
    })
    this.worker.onmessage = (evento: MessageEvent<RespostaPipeline>) => {
      this.ocupado = false
      const r = evento.data
      if ('falhou' in r) {
        if (this.ultimoPedidoFoiQuadro) this.usarQuadro = false
        return
      }
      const parametros = this.parametrosPedido
      let deteccao: Deteccao | null = null
      if (r.bolas !== null && parametros !== null) {
        const bolas = r.bolas.map((p) => paraFrame(p, parametros))
        deteccao = { bolas, branca: r.branca === null ? null : (bolas[r.branca] ?? null) }
      }
      aoResultado({
        mesaParada: r.mesaParada,
        msWorker: r.ms,
        tempos: { bitmap: this.msBitmap, leitura: r.msLeitura, bolas: r.msBolas, mira: r.msMira },
        msTotal: performance.now() - this.inicioPedido,
        deteccao,
        mira: r.mira,
        origemMira: r.origemMira,
        contato:
          r.contato && parametros
            ? {
                fantasma: paraFrame(r.contato.fantasma, parametros),
                alvo: paraFrame(r.contato.alvo, parametros),
                direcaoAlvo: r.contato.direcaoAlvo,
              }
            : null,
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
    if (
      this.usarQuadro &&
      parametros !== null &&
      parametros.fator === 1 &&
      origem instanceof HTMLVideoElement &&
      origem.srcObject !== null
    ) {
      this.enviarQuadro(origem, larguraFrame, alturaFrame, sx, sy, sw, sh, parametros)
      return
    }
    this.ultimoPedidoFoiQuadro = false

    const largura = parametros ? Math.floor(sw / parametros.fator) : sw * CONFIG.mesaParada.escala
    const altura = parametros ? Math.floor(sh / parametros.fator) : sh * CONFIG.mesaParada.escala

    createImageBitmap(origem, sx, sy, sw, sh, {
      resizeWidth: Math.max(1, Math.round(largura)),
      resizeHeight: Math.max(1, Math.round(altura)),
      resizeQuality: 'medium',
    })
      .then((bitmap) => {
        this.msBitmap = performance.now() - this.inicioPedido
        const pedido: PedidoPipeline = {
          tipo: 'bitmap',
          bitmap,
          opcoesBolas: parametros?.opcoesBolas ?? null,
        }
        this.worker.postMessage(pedido, [bitmap])
      })
      .catch(() => {
        this.ocupado = false
      })
  }

  /**
   * Captura ao vivo sem reducao (fator 1): manda o VideoFrame e o worker copia so a mesa. O I420
   * exige retangulo em pixels pares, entao copia um pouco a mais e o worker recorta.
   */
  private enviarQuadro(
    video: HTMLVideoElement,
    larguraFrame: number,
    alturaFrame: number,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    parametros: ParametrosAnalise,
  ): void {
    this.ultimoPedidoFoiQuadro = true
    let quadro: VideoFrame
    try {
      quadro = new VideoFrame(video)
    } catch {
      this.usarQuadro = false
      this.ocupado = false
      return
    }
    const visivel = quadro.visibleRect
    const x = sx - (sx % 2)
    const y = sy - (sy % 2)
    const x1 = Math.min(larguraFrame, sx + sw + ((sx + sw) % 2))
    const y1 = Math.min(alturaFrame, sy + sh + ((sy + sh) % 2))
    this.msBitmap = performance.now() - this.inicioPedido
    const pedido: PedidoPipeline = {
      tipo: 'quadro',
      quadro,
      copia: {
        x: x + (visivel?.x ?? 0),
        y: y + (visivel?.y ?? 0),
        largura: x1 - x,
        altura: y1 - y,
      },
      recorte: { x: sx - x, y: sy - y, largura: sw, altura: sh },
      opcoesBolas: parametros.opcoesBolas,
    }
    this.worker.postMessage(pedido, [quadro])
  }
}
