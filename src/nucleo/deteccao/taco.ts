import type { Vetor } from '../fisica/geometria'
import { criaMascara, type ImagemRGBA, type Mascara } from '../imagem/imagem'

/**
 * Direcao da mira lida no taco, que o jogo desenha atras da branca no eixo da tacada. Serve de
 * reserva quando a guia nao da leitura: branca encostada numa bola ou na tabela (guia curta
 * demais) ou a mao da bola na mao cobrindo o comeco da guia.
 *
 * Nao depende do visual do taco: marca os pixels que destoam do fundo local (media numa janela
 * de alguns raios) e procura, em volta da branca, o raio estreito com mais pixels marcados. A cor
 * do feltro nao serve: o taco eletrico do jogo e ciano claro, com matiz e saturacao de feltro.
 * Uma tabela ou um grupo de bolas ocupam uma faixa larga de angulos; o taco e uma faixa estreita,
 * e e isso que o contraste com os vizinhos mede.
 */
export interface OpcoesTaco {
  /** Raio da bola na imagem analisada, em pixels. */
  readonly raio: number
  /**
   * Procura so perto desta direcao de mira (+-setorGraus). Sem isso a guia, se estiver visivel,
   * tambem e um raio estreito que destoa do fundo e pode ganhar do taco.
   */
  readonly perto?: Vetor
  readonly setorGraus?: number
}

export interface Taco {
  /** Vetor unitario, da branca para onde ela vai (o contrario de onde o taco esta). */
  readonly direcao: Vetor
  /** Fracao de pixels que destoam do fundo no raio do taco (0 a 1). */
  readonly ocupacao: number
  /** Ocupacao do taco menos a dos angulos vizinhos: quanto ele se destaca do fundo. */
  readonly contraste: number
}

export const LIMITES_TACO = {
  /** Faixa do raio examinada, em raios a partir do centro da branca. */
  de: 1.6,
  ate: 12,
  /** Passo da votacao, em graus. */
  passoGraus: 1,
  /** Vizinhos usados no contraste: de 8 a 16 graus de cada lado. */
  vizinhoDe: 8,
  vizinhoAte: 16,
  /** Ocupacao minima no raio do taco. */
  ocupacaoMinima: 0.5,
  /** Contraste minimo com os vizinhos. */
  contrasteMinimo: 0.3,
  /** Amostras minimas dentro da imagem, em raios (branca colada na borda da imagem). */
  comprimentoMinimo: 4,
  /** Meia largura da faixa do ajuste fino, em raios. */
  meiaFaixa: 0.6,
  /** Lado da janela do fundo local, em raios. */
  janela: 2.5,
  /** Diferenca minima (maior canal) para o pixel destoar do fundo. */
  destoa: 40,
  /** Meia abertura do setor oposto a mira onde o taco e procurado, em graus. */
  setorOposto: 20,
  /**
   * Raio com essa fracao de branco puro e guia, nao taco. Medido no teste4 (1,6 a 4,8 raios): guia
   * com mediana 0,85; taco eletrico com mediana 0 e maximo 0,5.
   */
  brancuraGuia: 0.25,
  brancoMinimo: 170,
  brancoSaturacao: 50,
  /**
   * Sem mira de referencia, o contraste precisa ser maior. Medido no teste4: falsos positivos com
   * a mesa parada de 0,32 a 0,45; tacos de verdade de 0,55 a 0,77.
   */
  contrasteLivre: 0.5,
  /** Leituras seguidas na mesma direcao para o taco valer sozinho. */
  leiturasSeguidas: 3,
  /** Diferenca maxima entre leituras seguidas, em graus. */
  toleranciaSeguidas: 2,
} as const

/**
 * 1 onde o pixel destoa da media de uma janela em volta (imagem integral), so na caixa em volta
 * da branca. Fora da caixa fica 0.
 */
function mascaraDestoa(img: ImagemRGBA, centro: Vetor, alcance: number, raio: number): Mascara {
  const { largura, altura, dados } = img
  const mascara = criaMascara(largura, altura)
  const meia = Math.max(2, Math.round((raio * LIMITES_TACO.janela) / 2))
  const x0 = Math.max(0, Math.floor(centro.x - alcance) - meia)
  const x1 = Math.min(largura - 1, Math.ceil(centro.x + alcance) + meia)
  const y0 = Math.max(0, Math.floor(centro.y - alcance) - meia)
  const y1 = Math.min(altura - 1, Math.ceil(centro.y + alcance) + meia)
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  if (w <= 0 || h <= 0) return mascara
  // Integral por canal, com uma linha e uma coluna de zeros na frente.
  const integrais = [0, 1, 2].map(() => new Float64Array((w + 1) * (h + 1)))
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      const integral = integrais[c]
      if (!integral) continue
      let linha = 0
      for (let x = 0; x < w; x++) {
        linha += dados[((y + y0) * largura + x + x0) * 4 + c] ?? 0
        integral[(y + 1) * (w + 1) + x + 1] = (integral[y * (w + 1) + x + 1] ?? 0) + linha
      }
    }
  }
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - meia)
    const yb = Math.min(h, y + meia + 1)
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - meia)
      const xb = Math.min(w, x + meia + 1)
      const area = (yb - ya) * (xb - xa)
      const i = ((y + y0) * largura + x + x0) * 4
      let maior = 0
      for (let c = 0; c < 3; c++) {
        const t = integrais[c]
        if (!t) continue
        const soma =
          (t[yb * (w + 1) + xb] ?? 0) -
          (t[ya * (w + 1) + xb] ?? 0) -
          (t[yb * (w + 1) + xa] ?? 0) +
          (t[ya * (w + 1) + xa] ?? 0)
        maior = Math.max(maior, Math.abs((dados[i + c] ?? 0) - soma / area))
      }
      if (maior > LIMITES_TACO.destoa) mascara.dados[(y + y0) * largura + x + x0] = 1
    }
  }
  return mascara
}

function ocupacaoNoAngulo(
  mascara: Mascara,
  centro: Vetor,
  angulo: number,
  de: number,
  ate: number,
): { fracao: number; amostras: number } {
  const dx = Math.cos(angulo)
  const dy = Math.sin(angulo)
  let fora = 0
  let amostras = 0
  for (let s = de; s <= ate; s += 1) {
    const x = Math.round(centro.x + dx * s)
    const y = Math.round(centro.y + dy * s)
    if (x < 0 || y < 0 || x >= mascara.largura || y >= mascara.altura) break
    amostras++
    fora += mascara.dados[y * mascara.largura + x] ?? 0
  }
  return { fracao: amostras > 0 ? fora / amostras : 0, amostras }
}

/**
 * Ajuste fino: eixo principal (ancorado no centro da branca) dos pixels fora do feltro numa faixa
 * em volta do raio escolhido. O ancoramento vale porque o jogo alinha o taco com o centro da bola.
 */
function refina(
  mascara: Mascara,
  centro: Vetor,
  angulo: number,
  de: number,
  ate: number,
  meiaFaixa: number,
): number {
  const dx = Math.cos(angulo)
  const dy = Math.sin(angulo)
  let sxx = 0
  let sxy = 0
  let syy = 0
  const x0 = Math.max(0, Math.floor(centro.x - ate))
  const x1 = Math.min(mascara.largura - 1, Math.ceil(centro.x + ate))
  const y0 = Math.max(0, Math.floor(centro.y - ate))
  const y1 = Math.min(mascara.altura - 1, Math.ceil(centro.y + ate))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!mascara.dados[y * mascara.largura + x]) continue
      const px = x + 0.5 - centro.x
      const py = y + 0.5 - centro.y
      const ao = px * dx + py * dy
      if (ao < de || ao > ate) continue
      if (Math.abs(-px * dy + py * dx) > meiaFaixa) continue
      sxx += px * px
      sxy += px * py
      syy += py * py
    }
  }
  if (sxx + syy === 0) return angulo
  // Autovetor principal da matriz de segundo momento; mantem o sentido do raio original.
  const eixo = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const c = Math.cos(eixo)
  const s = Math.sin(eixo)
  return c * dx + s * dy >= 0 ? eixo : eixo + Math.PI
}

/** Fracao de pixels com o branco puro da guia ao longo de um raio (a guia e sempre assim). */
function brancura(img: ImagemRGBA, centro: Vetor, angulo: number, de: number, ate: number): number {
  const dx = Math.cos(angulo)
  const dy = Math.sin(angulo)
  let brancos = 0
  let n = 0
  for (let s = de; s <= ate; s += 1) {
    const x = Math.round(centro.x + dx * s)
    const y = Math.round(centro.y + dy * s)
    if (x < 0 || y < 0 || x >= img.largura || y >= img.altura) break
    const i = (y * img.largura + x) * 4
    const r = img.dados[i] ?? 0
    const g = img.dados[i + 1] ?? 0
    const b = img.dados[i + 2] ?? 0
    const menor = Math.min(r, g, b)
    n++
    if (
      menor >= LIMITES_TACO.brancoMinimo &&
      Math.max(r, g, b) - menor <= LIMITES_TACO.brancoSaturacao
    )
      brancos++
  }
  return n > 0 ? brancos / n : 0
}

interface Pico {
  readonly indice: number
  readonly contraste: number
}

/** Raio estreito com mais pixels destoando; com setor, so nele (centro e meia abertura, graus). */
function melhorPico(
  fracoes: Float64Array,
  validos: Uint8Array,
  setor: { readonly centro: number; readonly meia: number } | null,
  contrasteMinimo: number,
): Pico | null {
  const passos = fracoes.length
  const vDe = Math.round(LIMITES_TACO.vizinhoDe / LIMITES_TACO.passoGraus)
  const vAte = Math.round(LIMITES_TACO.vizinhoAte / LIMITES_TACO.passoGraus)
  let melhor: Pico | null = null
  for (let k = 0; k < passos; k++) {
    if (setor) {
      const d = Math.abs(((k * LIMITES_TACO.passoGraus - setor.centro + 540) % 360) - 180)
      if (d > setor.meia) continue
    }
    if (!validos[k] || (fracoes[k] ?? 0) < LIMITES_TACO.ocupacaoMinima) continue
    let soma = 0
    let n = 0
    for (let v = vDe; v <= vAte; v++) {
      soma += (fracoes[(k + v) % passos] ?? 0) + (fracoes[(k - v + passos) % passos] ?? 0)
      n += 2
    }
    const contraste = (fracoes[k] ?? 0) - soma / n
    if (contraste >= contrasteMinimo && (!melhor || contraste > melhor.contraste)) {
      melhor = { indice: k, contraste }
    }
  }
  return melhor
}

const radianos = (graus: number): number => (graus * Math.PI) / 180

export function detectaTaco(img: ImagemRGBA, branca: Vetor, opcoes: OpcoesTaco): Taco | null {
  const { raio } = opcoes
  const de = raio * LIMITES_TACO.de
  const ate = raio * LIMITES_TACO.ate
  const mascara = mascaraDestoa(img, branca, ate, raio)
  const passos = Math.round(360 / LIMITES_TACO.passoGraus)
  const fracoes = new Float64Array(passos)
  const validos = new Uint8Array(passos)
  for (let k = 0; k < passos; k++) {
    const r = ocupacaoNoAngulo(mascara, branca, radianos(k * LIMITES_TACO.passoGraus), de, ate)
    fracoes[k] = r.fracao
    validos[k] = r.amostras >= raio * LIMITES_TACO.comprimentoMinimo ? 1 : 0
  }

  const meia = opcoes.setorGraus ?? LIMITES_TACO.setorOposto
  // O taco fica do lado oposto da mira.
  const oposto = (mira: Vetor): { centro: number; meia: number } => ({
    centro: (Math.atan2(-mira.y, -mira.x) * 180) / Math.PI,
    meia,
  })
  const minimo = opcoes.perto ? LIMITES_TACO.contrasteMinimo : LIMITES_TACO.contrasteLivre
  let pico = melhorPico(fracoes, validos, opcoes.perto ? oposto(opcoes.perto) : null, minimo)
  if (!pico) return null
  if (!opcoes.perto) {
    // Sem mira de referencia o raio vencedor pode ser um resto de guia (branco puro): ai o taco
    // e procurado do outro lado. Confundir os dois inverteria a mira.
    const anguloPico = radianos(pico.indice * LIMITES_TACO.passoGraus)
    if (brancura(img, branca, anguloPico, de, ate * 0.4) >= LIMITES_TACO.brancuraGuia) {
      pico = melhorPico(
        fracoes,
        validos,
        oposto({ x: Math.cos(anguloPico), y: Math.sin(anguloPico) }),
        minimo,
      )
      if (!pico) return null
    }
  }

  const bruto = radianos(pico.indice * LIMITES_TACO.passoGraus)
  const angulo = refina(mascara, branca, bruto, de, ate, raio * LIMITES_TACO.meiaFaixa)
  return {
    direcao: { x: -Math.cos(angulo), y: -Math.sin(angulo) },
    ocupacao: fracoes[pico.indice] ?? 0,
    contraste: pico.contraste,
  }
}

/**
 * O taco so vale sozinho depois de algumas leituras seguidas na mesma direcao: um falso positivo
 * (sombra, bola rolando) raramente se repete no mesmo angulo.
 */
export class ConfirmaTaco {
  private seguidas = 0
  private ultima: Vetor | null = null

  atualiza(direcao: Vetor | null): Vetor | null {
    if (!direcao) {
      this.reinicia()
      return null
    }
    const anterior = this.ultima
    const limite = Math.cos((LIMITES_TACO.toleranciaSeguidas * Math.PI) / 180)
    const mesma = anterior !== null && anterior.x * direcao.x + anterior.y * direcao.y >= limite
    this.seguidas = mesma ? this.seguidas + 1 : 1
    this.ultima = direcao
    return this.seguidas >= LIMITES_TACO.leiturasSeguidas ? direcao : null
  }

  reinicia(): void {
    this.seguidas = 0
    this.ultima = null
  }
}
