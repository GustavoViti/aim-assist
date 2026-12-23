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
  /**
   * Anel vermelho (com um risco): o jogo usa quando a bola atingida nao e a do jogador. Medido no
   * teste6: R 130-210, G e B abaixo de 40.
   */
  vermelhoMinimo: 130,
  vermelhoOutros: 60,
  /**
   * Raio (em raios) e fracao maxima de cor do anel no miolo: anel e oco, bola e cheia (~100%). O
   * risco do anel vermelho e a ponta da guia entram no miolo, por isso o limite e alto.
   */
  miolo: 0.45,
  mioloMaximo: 0.7,
  /**
   * Onde medir o desvio lateral do miolo da guia, em raios a partir da branca, e ate onde procurar
   * para o lado. Com a bola na mao, o icone da mao deforma a branca e o centro detectado sai ~3 px
   * da linha (f0061-63 do teste6): seguir a reta do centro perdia a guia logo no comeco.
   */
  desvioDe: 1.5,
  desvioAte: 4.5,
  desvioLado: 0.6,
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
  folgaToque: 0.6,
  /** Setor da linha da bola alvo em volta da direcao anel->bola, em graus. */
  setorLinha: 25,
  /** A linha lida so vale ate esta diferenca da direcao anel->bola, em graus. */
  concordaLinha: 10,
  /** Alcance da leitura da linha da bola alvo, em raios. */
  alcanceLinha: 8,
} as const

function pixel(img: ImagemRGBA, x: number, y: number): readonly [number, number, number] | null {
  // Pixel i cobre [i, i+1), como no resto do nucleo.
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  if (xi < 0 || yi < 0 || xi >= img.largura || yi >= img.altura) return null
  const i = (yi * img.largura + xi) * 4
  return [img.dados[i] ?? 0, img.dados[i + 1] ?? 0, img.dados[i + 2] ?? 0]
}

function eBranco(img: ImagemRGBA, x: number, y: number): boolean {
  const p = pixel(img, x, y)
  if (!p) return false
  const menor = Math.min(p[0], p[1], p[2])
  return (
    menor >= LIMITES_CONTATO.brancoMinimo &&
    Math.max(p[0], p[1], p[2]) - menor <= LIMITES_CONTATO.brancoSaturacao
  )
}

/** Cor de anel: branco ou o vermelho do anel de bola proibida. */
function eAnel(img: ImagemRGBA, x: number, y: number): boolean {
  if (eBranco(img, x, y)) return true
  const p = pixel(img, x, y)
  return (
    p !== null &&
    p[0] >= LIMITES_CONTATO.vermelhoMinimo &&
    Math.max(p[1], p[2]) <= LIMITES_CONTATO.vermelhoOutros
  )
}

/**
 * Quanto o miolo branco da guia esta para o lado da reta que sai do centro detectado da branca
 * (mesma convencao de `l` do achaAnel). Mediana das medidas perto da branca; 0 se nao der.
 */
function desvioDaGuia(
  img: ImagemRGBA,
  branca: Vetor,
  direcao: Vetor,
  comprimento: number,
  raio: number,
): number {
  const medidas: number[] = []
  const ate = Math.min(raio * LIMITES_CONTATO.desvioAte, comprimento)
  const lado = raio * LIMITES_CONTATO.desvioLado
  for (let t = raio * LIMITES_CONTATO.desvioDe; t <= ate; t += 1) {
    let soma = 0
    let n = 0
    for (let l = -lado; l <= lado; l += 0.25) {
      if (
        eBranco(
          img,
          branca.x + direcao.x * t - direcao.y * l,
          branca.y + direcao.y * t + direcao.x * l,
        )
      ) {
        soma += l
        n++
      }
    }
    // Miolo da guia: poucos pixels de largura. Mais que isso e outra coisa branca (bola, mao).
    if (n > 0 && n <= 16) medidas.push(soma / n)
  }
  if (medidas.length < 4) return 0
  medidas.sort((a, b) => a - b)
  return medidas[medidas.length >> 1] ?? 0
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

function fracaoNoCirculo(img: ImagemRGBA, c: Vetor, raio: number, pontos: number): number {
  let n = 0
  for (let k = 0; k < pontos; k++) {
    const a = (k / pontos) * 2 * Math.PI
    if (eAnel(img, c.x + Math.cos(a) * raio, c.y + Math.sin(a) * raio)) n++
  }
  return n / pontos
}

/** Fracao do contorno com cor de anel; 0 se o miolo tambem tiver (e uma bola, nao um anel). */
function notaAnel(img: ImagemRGBA, c: Vetor, raio: number, pontos: number): number {
  const contorno = fracaoNoCirculo(img, c, raio, pontos)
  if (contorno < LIMITES_CONTATO.anelMinimo) return contorno
  const miolo = fracaoNoCirculo(img, c, raio * LIMITES_CONTATO.miolo, 16)
  return miolo > LIMITES_CONTATO.mioloMaximo ? 0 : contorno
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
  const desvio = desvioDaGuia(img, branca, direcao, comprimento, raio)
  const origem = { x: branca.x - direcao.y * desvio, y: branca.y + direcao.x * desvio }
  const fim = fimDaGuia(img, origem, direcao, comprimento * 0.8, raio)
  const fantasma = achaAnel(img, origem, direcao, fim, raio)
  if (!fantasma) return null

  // A bola atingida encosta no anel (centros a 2 raios) e fica na frente dele. A distancia ao
  // anel e o teste robusto: o ponto de impacto calculado erra muito numa batida de raspao (1 px
  // na bola vira 2 px ao longo da guia, f0191 do teste6).
  const tAnel = (fantasma.x - branca.x) * direcao.x + (fantasma.y - branca.y) * direcao.y
  const candidatas: { bola: Vetor; impacto: number; toque: number }[] = []
  for (const b of bolas) {
    const bx = b.x - branca.x
    const by = b.y - branca.y
    if (Math.hypot(bx, by) < raio) continue
    const toque = Math.abs(Math.hypot(b.x - fantasma.x, b.y - fantasma.y) - 2 * raio)
    const ao = bx * direcao.x + by * direcao.y
    if (toque > raio * LIMITES_CONTATO.folgaToque || ao <= tAnel) continue
    const lado = Math.abs(bx * direcao.y - by * direcao.x)
    const impacto = lado < 2 * raio ? ao - Math.sqrt(4 * raio * raio - lado * lado) : ao
    candidatas.push({ bola: b, impacto, toque })
  }
  if (candidatas.length === 0) return null
  candidatas.sort((p, q) => p.impacto - q.impacto)

  // Num grupo, duas ou tres bolas encostam no anel, e a linha branca do jogo tira o centro da
  // bola atingida do lugar (f0112 do teste6). O jogo so desenha a linha curta nessa bola, entao
  // vale a primeira, na ordem em que a branca as encontra, que tem a linha (f0083 do teste5). Sem
  // linha nenhuma (anel vermelho), a que fica mais perto de encostar.
  for (const { bola } of candidatas) {
    const linha = linhaDaBola(img, fantasma, bola, raio)
    if (linha) return { fantasma, alvo: bola, direcaoAlvo: linha }
  }
  let melhor = candidatas[0]
  for (const c of candidatas) if (melhor && c.toque < melhor.toque) melhor = c
  if (!melhor) return null
  return { fantasma, alvo: melhor.bola, direcaoAlvo: doAnel(fantasma, melhor.bola) }
}

function doAnel(fantasma: Vetor, bola: Vetor): Vetor {
  const dx = bola.x - fantasma.x
  const dy = bola.y - fantasma.y
  const n = Math.hypot(dx, dy)
  return { x: dx / n, y: dy / n }
}

/** Linha curta que o jogo desenha saindo da bola atingida, se estiver la e concordar com o anel. */
function linhaDaBola(img: ImagemRGBA, fantasma: Vetor, bola: Vetor, raio: number): Vetor | null {
  const esperada = doAnel(fantasma, bola)
  const linha = detectaMira(img, bola, {
    raio,
    alcance: LIMITES_CONTATO.alcanceLinha,
    setor: { direcao: esperada, graus: LIMITES_CONTATO.setorLinha },
  })
  if (!linha) return null
  const cos = linha.direcao.x * esperada.x + linha.direcao.y * esperada.y
  return cos >= Math.cos((LIMITES_CONTATO.concordaLinha * Math.PI) / 180) ? linha.direcao : null
}
