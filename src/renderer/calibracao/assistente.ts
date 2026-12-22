import type { CalibracaoNormalizada } from '../../nucleo/calibracao'
import { distancia, type Vetor } from '../../nucleo/fisica/geometria'

const PASSOS = [
  'Clique no canto SUPERIOR ESQUERDO da area jogavel (onde a bola encosta na tabela, nao na madeira).',
  'Clique no canto INFERIOR DIREITO da area jogavel.',
  'Clique no CENTRO de uma bola.',
  'Clique na BORDA dessa mesma bola.',
] as const

/** Passo a passo de clique da calibracao manual (ADR-02). */
export class AssistenteCalibracao {
  private readonly pontos: Vetor[] = []

  get instrucao(): string {
    return PASSOS[this.pontos.length] ?? 'Pronto. De um nome para esta mesa e salve.'
  }

  get concluido(): boolean {
    return this.pontos.length >= PASSOS.length
  }

  get pontosMarcados(): readonly Vetor[] {
    return this.pontos
  }

  clicar(p: Vetor): void {
    if (!this.concluido) this.pontos.push(p)
  }

  desfazer(): void {
    this.pontos.pop()
  }

  gerar(nome: string, larguraFrame: number, alturaFrame: number): CalibracaoNormalizada | null {
    const [a, b, centro, borda] = this.pontos
    if (!a || !b || !centro || !borda) return null
    const raio = distancia(centro, borda)
    if (raio < 1) return null
    return {
      versao: 1,
      nome,
      jogavel: {
        x0: Math.min(a.x, b.x) / larguraFrame,
        y0: Math.min(a.y, b.y) / alturaFrame,
        x1: Math.max(a.x, b.x) / larguraFrame,
        y1: Math.max(a.y, b.y) / alturaFrame,
      },
      raioBola: raio / larguraFrame,
    }
  }
}
