import type { ContatoDoJogo } from '../fisica/trajetoria'
import type { Vetor } from '../fisica/geometria'
import type { ImagemRGBA } from '../imagem/imagem'
import { detectaMira } from './mira'

/**
 * Le o primeiro contato que o jogo desenha: a guia termina num anel branco (a bola-fantasma) e,
 * se ele encosta numa bola, sai dela uma linha curta com a direcao da bola alvo. Usar o desenho
 * do jogo em vez da conta evita o erro da posicao detectada das bolas (1-2 px, que davam de 2 a
 * 13 graus na bola alvo no teste5).
 */
export const LIMITES_CONTATO = {
  /** Branco do anel e da guia: canal minimo e diferenca maxima entre canais. */
  brancoMinimo: 170,
  brancoSaturacao: 60,
  /** Falha tolerada ao seguir a guia ate o fim, em raios. */
  falhaGuia: 0.35,
  /** Onde procurar o centro do anel, em raios a partir do fim da guia (antes e depois). */
  anelAntes: 1.5,
  anelDepois: 2.5,
  /** Desvio lateral do anel em relacao a guia, em raios. */
  anelLado: 0.4,
  /** Fracao minima de pontos brancos no contorno para valer como anel. */
  anelMinimo: 0.75,
  /** Distancia entre o anel e a bola atingida: 2 raios, com esta folga (em raios). */
  folgaToque: 0.7,
  /** Setor da linha da bola alvo em volta da direcao anel->bola, em graus. */
  setorLinha: 25,
  /** A linha lida so vale ate esta diferenca da direcao anel->bola, em graus. */
  concordaLinha: 10,
  /** Alcance da leitura da linha da bola alvo, em raios. */
  alcanceLinha: 8,
} as const

function eBranco(img: ImagemRGBA, x: number, y: number): boolean {
  // Pixel i cobre [i, i+1), como no resto do nucleo.
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  if (xi < 0 || yi < 0 || xi >= img.largura || yi >= img.altura) return false
  const i = (yi * img.largura + xi) * 4
  const r = img.dados[i] ?? 0
  const g = img.dados[i + 1] ?? 0
  const b = img.dados[i + 2] ?? 0
  const menor = Math.min(r, g, b)
  return (
    menor >= LIMITES_CONTATO.brancoMinimo &&
    Math.max(r, g, b) - menor <= LIMITES_CONTATO.brancoSaturacao
  )
}

/** Segue o miolo branco da guia a partir de `de` (px) e devolve onde ele acaba. */
function fimDaGuia(
  img: ImagemRGBA,
  branca: Vetor,
  direcao: Vetor,
  de: number,
  raio: number,
): number {
  const falha = raio * LIMITES_CONTATO.falhaGuia
  const maximo = Math.hypot(img.largura, img.altura)
  let ultimo = de
  for (let s = de; s < maximo && s - ultimo <= falha; s += 0.5) {
    const x = branca.x + direcao.x * s
    const y = branca.y + direcao.y * s
    if (x < 0 || y < 0 || x >= img.largura || y >= img.altura) break
    // A guia tem poucos pixels de largura: aceita o branco a ate 1 px para o lado.
    if (
      eBranco(img, x, y) ||
      eBranco(img, x - direcao.y, y + direcao.x) ||
      eBranco(img, x + direcao.y, y - direcao.x)
    ) {
      ultimo = s
    }
  }
  return ultimo
}

function notaAnel(img: ImagemRGBA, c: Vetor, raio: number, pontos: number): number {
  let brancos = 0
  for (let k = 0; k < pontos; k++) {
    const a = (k / pontos) * 2 * Math.PI
    if (eBranco(img, c.x + Math.cos(a) * raio, c.y + Math.sin(a) * raio)) brancos++
  }
  return brancos / pontos
}

/** Centro do anel perto do fim da guia: busca grossa e depois fina. */
function achaAnel(
  img: ImagemRGBA,
  branca: Vetor,
  direcao: Vetor,
  fim: number,
  raio: number,
): Vetor | null {
  const ponto = (t: number, l: number): Vetor => ({
    x: branca.x + direcao.x * t - direcao.y * l,
    y: branca.y + direcao.y * t + direcao.x * l,
  })
  const lado = raio * LIMITES_CONTATO.anelLado
  let melhor = { nota: -1, t: 0, l: 0 }
  for (
    let t = fim - raio * LIMITES_CONTATO.anelAntes;
    t <= fim + raio * LIMITES_CONTATO.anelDepois;
    t += 0.5
  ) {
    for (let l = -lado; l <= lado; l += 0.5) {
      const nota = notaAnel(img, ponto(t, l), raio, 24)
      if (nota > melhor.nota) melhor = { nota, t, l }
    }
  }
  // O traco do anel tem espessura: varios centros vizinhos empatam na nota maxima. O centro do
  // anel e o meio desse plato, nao o primeiro ponto dele.
  const grosso = melhor
  const notas: { nota: number; t: number; l: number }[] = []
  let maxima = -1
  for (let t = grosso.t - 1.5; t <= grosso.t + 1.5; t += 0.125) {
    for (let l = grosso.l - 1.5; l <= grosso.l + 1.5; l += 0.125) {
      const nota = notaAnel(img, ponto(t, l), raio, 48)
      notas.push({ nota, t, l })
      maxima = Math.max(maxima, nota)
    }
  }
  if (maxima < LIMITES_CONTATO.anelMinimo) return null
  let somaT = 0
  let somaL = 0
  let n = 0
  for (const p of notas) {
    if (p.nota < maxima - 0.01) continue
    somaT += p.t
    somaL += p.l
    n++
  }
  return ponto(somaT / n, somaL / n)
}

/**
 * @param comprimento ate onde a guia ja foi lida, em px a partir do centro da branca
 * @param bolas centros das bolas detectadas (a branca pode estar na lista: fica de fora)
 */
export function leContato(
  img: ImagemRGBA,
  branca: Vetor,
  direcao: Vetor,
  comprimento: number,
  bolas: readonly Vetor[],
  raio: number,
): ContatoDoJogo | null {
  const fim = fimDaGuia(img, branca, direcao, comprimento * 0.8, raio)
  const fantasma = achaAnel(img, branca, direcao, fim, raio)
  if (!fantasma) return null

  // A bola atingida tem o ponto de impacto (centros a 2 raios) perto do anel. Num grupo, duas
  // bolas podem encostar nele (f0083 do teste5): vale a primeira que a branca encontra.
  const tAnel = (fantasma.x - branca.x) * direcao.x + (fantasma.y - branca.y) * direcao.y
  let alvo: Vetor | null = null
  let primeiro = Infinity
  for (const b of bolas) {
    const bx = b.x - branca.x
    const by = b.y - branca.y
    if (Math.hypot(bx, by) < raio) continue
    const lado = Math.abs(bx * direcao.y - by * direcao.x)
    if (lado >= 2 * raio) continue
    const tImpacto = bx * direcao.x + by * direcao.y - Math.sqrt(4 * raio * raio - lado * lado)
    if (Math.abs(tImpacto - tAnel) <= raio * LIMITES_CONTATO.folgaToque && tImpacto < primeiro) {
      primeiro = tImpacto
      alvo = b
    }
  }
  if (!alvo) return null

  const dx = alvo.x - fantasma.x
  const dy = alvo.y - fantasma.y
  const n = Math.hypot(dx, dy)
  const doAnel = { x: dx / n, y: dy / n }
  const linha = detectaMira(img, alvo, {
    raio,
    alcance: LIMITES_CONTATO.alcanceLinha,
    setor: { direcao: doAnel, graus: LIMITES_CONTATO.setorLinha },
  })
  const concorda =
    linha !== null &&
    linha.direcao.x * doAnel.x + linha.direcao.y * doAnel.y >=
      Math.cos((LIMITES_CONTATO.concordaLinha * Math.PI) / 180)
  return { fantasma, alvo, direcaoAlvo: concorda ? linha.direcao : doAnel }
}
