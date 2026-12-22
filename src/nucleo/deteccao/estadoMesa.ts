import { diferencaMedia } from '../imagem/cinza'

export interface OpcoesMesaParada {
  readonly limiarDiferenca: number
  readonly quadrosParaParar: number
}

/**
 * Diz se a mesa esta parada (nenhuma bola rolando), comparando cada frame com o anterior.
 * A previsao so e desenhada com a mesa parada.
 */
export class DetectorMesaParada {
  private anterior: Uint8Array | null = null
  private iguaisSeguidos = 0
  private diferenca = Number.POSITIVE_INFINITY

  constructor(private readonly opcoes: OpcoesMesaParada) {}

  get ultimaDiferenca(): number {
    return this.diferenca
  }

  atualiza(cinza: Uint8Array): boolean {
    if (this.anterior !== null && this.anterior.length === cinza.length) {
      this.diferenca = diferencaMedia(this.anterior, cinza)
      this.iguaisSeguidos =
        this.diferenca < this.opcoes.limiarDiferenca ? this.iguaisSeguidos + 1 : 0
    } else {
      this.diferenca = Number.POSITIVE_INFINITY
      this.iguaisSeguidos = 0
    }
    this.anterior = cinza
    return this.iguaisSeguidos >= this.opcoes.quadrosParaParar
  }

  reinicia(): void {
    this.anterior = null
    this.iguaisSeguidos = 0
    this.diferenca = Number.POSITIVE_INFINITY
  }
}
