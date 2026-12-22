import type { OpcoesDeteccaoBolas } from '../../nucleo/deteccao/bolas'
import type { Vetor } from '../../nucleo/fisica/geometria'

/** Renderer -> worker. O bitmap ja chega recortado na mesa e reduzido, e e transferido (sem copia). */
export interface PedidoPipeline {
  readonly bitmap: ImageBitmap
  /** Sem calibracao nao ha deteccao, so o estado da mesa. */
  readonly opcoesBolas: OpcoesDeteccaoBolas | null
}

/** Worker -> renderer. Coordenadas na imagem analisada (o renderer converte para o frame). */
export interface ResultadoPipeline {
  readonly mesaParada: boolean
  readonly diferenca: number
  /** Tempo de processamento dentro do worker. */
  readonly ms: number
  /** null quando a deteccao nao rodou neste quadro (mesa em movimento ou sem calibracao). */
  readonly bolas: readonly Vetor[] | null
  /** Indice da branca em `bolas`. */
  readonly branca: number | null
  /** Direcao lida na guia do jogo (unitaria), ou null sem guia. Roda em todo quadro. */
  readonly mira: Vetor | null
}
