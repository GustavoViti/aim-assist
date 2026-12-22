import type { Vetor } from '../fisica/geometria'

export interface ConfigEstabilizador {
  /** Mudancas menores que isso sao ruido de leitura e nao mexem na linha, em graus. */
  readonly zonaMortaGraus: number
  /** Por quanto tempo a ultima direcao vale depois que a guia some, em ms. */
  readonly seguraMs: number
}

function anguloEntre(a: Vetor, b: Vetor): number {
  const cos = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))
  return (Math.acos(cos) * 180) / Math.PI
}

/**
 * Deixa a direcao lida na guia estavel na tela. Nao usa media movel: a leitura ja erra menos de
 * 0,1 grau, e a media so atrasaria a linha quando o jogador gira a mira. Em vez disso:
 * - mudancas dentro da zona morta sao ignoradas (a linha nao treme com o ruido do video);
 * - fora dela, a direcao nova vale na hora;
 * - um quadro sem guia (brilho, notificacao passando) nao apaga a linha antes de `seguraMs`.
 */
export class EstabilizadorMira {
  private atual: Vetor | null = null
  private vistoEm = 0

  constructor(private readonly config: ConfigEstabilizador) {}

  /** `direcao` e unitaria, ou null quando o quadro nao teve guia. Devolve a direcao a usar. */
  atualiza(direcao: Vetor | null, agoraMs: number): Vetor | null {
    if (direcao) {
      if (!this.atual || anguloEntre(this.atual, direcao) >= this.config.zonaMortaGraus) {
        this.atual = direcao
      }
      this.vistoEm = agoraMs
      return this.atual
    }
    if (this.atual && agoraMs - this.vistoEm > this.config.seguraMs) this.atual = null
    return this.atual
  }

  reinicia(): void {
    this.atual = null
  }
}
