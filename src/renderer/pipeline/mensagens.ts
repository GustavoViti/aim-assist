import type { Retangulo } from '../../nucleo/fisica/geometria'

/** Renderer -> worker. O bitmap e transferido (sem copia). */
export interface PedidoPipeline {
  readonly bitmap: ImageBitmap
  /** Area da mesa em pixels do frame; null = frame inteiro. */
  readonly roi: Retangulo | null
}

/** Worker -> renderer. */
export interface ResultadoPipeline {
  readonly mesaParada: boolean
  readonly diferenca: number
  /** Tempo de processamento no worker. */
  readonly ms: number
}
