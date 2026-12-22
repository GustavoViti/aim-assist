import type { ContatoDoJogo } from '../../nucleo/fisica/trajetoria'
import type { OpcoesDeteccaoBolas } from '../../nucleo/deteccao/bolas'
import type { Vetor } from '../../nucleo/fisica/geometria'

/**
 * Renderer -> worker, em uma de duas formas (ambas transferidas, sem copia):
 * - bitmap: ja recortado na mesa e reduzido pela GPU (videos gravados, quadros grandes);
 * - quadro: o VideoFrame da captura de janela, que ja chega na memoria (I420). Copiar so o recorte
 *   da mesa com copyTo leva ~2 ms, contra 13-25 ms do bitmap (medido com o LonelyScreen).
 */
export type PedidoPipeline =
  | {
      readonly tipo: 'bitmap'
      readonly bitmap: ImageBitmap
      /** Sem calibracao nao ha deteccao, so o estado da mesa. */
      readonly opcoesBolas: OpcoesDeteccaoBolas | null
    }
  | {
      readonly tipo: 'quadro'
      readonly quadro: VideoFrame
      /** Retangulo copiado do quadro, alinhado em pixels pares (exigencia do I420). */
      readonly copia: {
        readonly x: number
        readonly y: number
        readonly largura: number
        readonly altura: number
      }
      /** Recorte da mesa dentro da copia: o que vai para a analise. */
      readonly recorte: {
        readonly x: number
        readonly y: number
        readonly largura: number
        readonly altura: number
      }
      readonly opcoesBolas: OpcoesDeteccaoBolas | null
    }

/** Worker -> renderer. Coordenadas na imagem analisada (o renderer converte para o frame). */
export interface ResultadoPipeline {
  readonly mesaParada: boolean
  readonly diferenca: number
  /** Tempo de processamento dentro do worker. */
  readonly ms: number
  /** Partes do tempo do worker: copiar os pixels do bitmap, detectar bolas (0 se nao rodou), mira. */
  readonly msLeitura: number
  readonly msBolas: number
  readonly msMira: number
  /** null quando a deteccao nao rodou neste quadro (mesa em movimento ou sem calibracao). */
  readonly bolas: readonly Vetor[] | null
  /** Indice da branca em `bolas`. */
  readonly branca: number | null
  /** Direcao da mira (unitaria), ou null. Roda em todo quadro. */
  readonly mira: Vetor | null
  /** Primeiro contato desenhado pelo jogo (anel e linha da bola alvo), em pixels da analise. */
  readonly contato: ContatoDoJogo | null
  /** De onde veio a mira: a guia do jogo ou, sem ela, o taco atras da branca. */
  readonly origemMira: 'guia' | 'taco' | null
}

/** O worker responde isto quando nao conseguiu ler o quadro (o cliente volta para o bitmap). */
export interface FalhaPipeline {
  readonly falhou: true
}

export type RespostaPipeline = ResultadoPipeline | FalhaPipeline
