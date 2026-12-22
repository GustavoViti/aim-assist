/** Renderer -> worker. O bitmap ja chega recortado na mesa e reduzido, e e transferido (sem copia). */
export interface PedidoPipeline {
  readonly bitmap: ImageBitmap
}

/** Worker -> renderer. */
export interface ResultadoPipeline {
  readonly mesaParada: boolean
  readonly diferenca: number
  /** Tempo de processamento dentro do worker. */
  readonly ms: number
}
