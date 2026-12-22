import type { Vetor } from '../fisica/geometria'
import type { ImagemRGBA } from '../imagem/imagem'

/**
 * Direcao da mira lida na linha-guia que o jogo desenha a partir da branca.
 *
 * Medido no modo treino (iPhone 16, frame de 2556 px): a guia e um traco reto com miolo branco puro
 * (~4 px, canais >= 220) e borda preta (~2 px de cada lado), que sai da borda da branca e vai ate a
 * tabela ou a primeira bola, onde o jogo desenha a bola-fantasma. Do lado oposto fica o efeito do
 * taco (no taco padrao do treino, um raio azul), que nao e branco puro nem continuo.
 */
export interface OpcoesMira {
  /** Raio da bola na imagem analisada, em pixels. */
  readonly raio: number
  /** Ate onde procurar a guia, em raios. Padrao 16: o bastante para menos de 1 grau de erro. */
  readonly alcance?: number
}

export interface Mira {
  /** Vetor unitario, da branca para onde ela vai. */
  readonly direcao: Vetor
  /** Comprimento da guia visivel a partir do centro da branca, em pixels da imagem analisada. */
  readonly comprimento: number
  /** Desvio medio dos pontos da guia em relacao a reta ajustada, em pixels (quanto menor, melhor). */
  readonly residuo: number
}

const LIMITES = {
  /** Onde a busca comeca, em raios a partir do centro da branca (a guia sai da borda dela). */
  inicio: 1.15,
  /** Ate onde a busca vai, em raios: o bastante para o ajuste, pouco para ser rapido. */
  alcance: 16,
  /** Quanto a guia pode comecar depois do inicio, em raios (mao da bola na mao por cima dela). */
  folgaInicio: 1.5,
  /** Falhas seguidas toleradas no traco (JPEG, numero de outra bola por baixo etc.), em raios. */
  falhaMaxima: 0.18,
  /** Trecho visivel mais curto que isso, em raios, nao da direcao confiavel. */
  comprimentoMinimo: 1.2,
  /** Meia largura da faixa usada no ajuste fino, em raios. */
  meiaFaixa: 0.27,
  /** O fim do traco (bola-fantasma, deflexoes) fica fora do ajuste, em raios. */
  margemFim: 0.8,
  /**
   * Faixa da perpendicular onde se procura o contorno escuro, em raios. Medido com raio de 22 px:
   * miolo branco de ~4 px e o contorno a ~4 px do centro da guia.
   */
  contornoDe: 0.09,
  contornoAte: 0.36,
  /** Passo da votacao, em graus. */
  passoGraus: 0.5,
} as const

/** Limites convertidos para pixels da imagem analisada. */
interface Escala {
  readonly falhaMaxima: number
  readonly meiaFaixa: number
  readonly contornoDe: number
  readonly contornoAte: number
}

function escalaPara(raio: number): Escala {
  return {
    falhaMaxima: Math.max(2, Math.round(raio * LIMITES.falhaMaxima)),
    meiaFaixa: Math.max(3, raio * LIMITES.meiaFaixa),
    contornoDe: Math.max(1, raio * LIMITES.contornoDe),
    contornoAte: Math.max(4, raio * LIMITES.contornoAte),
  }
}

/** Miolo da guia: claro e sem cor. O feltro mais claro tem o vermelho perto de 110. */
function eGuia(dados: Uint8ClampedArray | Uint8Array, i: number): boolean {
  const r = dados[i] ?? 0
  const g = dados[i + 1] ?? 0
  const b = dados[i + 2] ?? 0
  const min = Math.min(r, g, b)
  return min >= 170 && Math.max(r, g, b) - min <= 50
}

/** Quanto do pixel e "branco de guia", de 0 a 1, para o ajuste fino ponderado. */
function brancura(dados: Uint8ClampedArray | Uint8Array, i: number): number {
  const r = dados[i] ?? 0
  const g = dados[i + 1] ?? 0
  const b = dados[i + 2] ?? 0
  const min = Math.min(r, g, b)
  if (Math.max(r, g, b) - min > 70) return 0
  return Math.min(1, Math.max(0, (min - 130) / 100))
}

/** Contorno da guia: mais escuro que qualquer parte do feltro (o feltro mais escuro passa de 120). */
function eContorno(dados: Uint8ClampedArray | Uint8Array, i: number): boolean {
  return Math.max(dados[i] ?? 255, dados[i + 1] ?? 255, dados[i + 2] ?? 255) <= 100
}

/** Ha contorno escuro na perpendicular, de um lado (sinal +1) ou do outro (-1)? */
function temContorno(
  img: ImagemRGBA,
  x: number,
  y: number,
  px: number,
  py: number,
  sinal: number,
  escala: Escala,
): boolean {
  const { largura, altura, dados } = img
  for (let s = escala.contornoDe; s <= escala.contornoAte; s += 0.5) {
    const xs = Math.round(x + px * s * sinal)
    const ys = Math.round(y + py * s * sinal)
    if (xs < 0 || ys < 0 || xs >= largura || ys >= altura) continue
    if (eContorno(dados, (ys * largura + xs) * 4)) return true
  }
  return false
}

/** Trecho continuo da guia num angulo, em distancias a partir do centro da branca. */
interface Trecho {
  readonly de: number
  readonly ate: number
}

/**
 * Percorre o raio a partir da branca e devolve ate onde o traco da guia vai sem quebrar. Um ponto
 * conta quando e branco e tem contorno escuro dos dois lados: e isso que separa a guia do halo e da
 * mao da bola na mao, que sao claros mas sem contorno.
 */
function comprimentoNoAngulo(
  img: ImagemRGBA,
  origem: Vetor,
  dx: number,
  dy: number,
  inicio: number,
  folga: number,
  fim: number,
  escala: Escala,
): Trecho {
  const { largura, altura, dados } = img
  let primeiro = -1
  let ultimo = -1
  let falhas = 0
  for (let d = inicio; d <= fim; d++) {
    const xf = origem.x + dx * d
    const yf = origem.y + dy * d
    const x = Math.round(xf)
    const y = Math.round(yf)
    if (x < 0 || y < 0 || x >= largura || y >= altura) break
    if (
      eGuia(dados, (y * largura + x) * 4) &&
      temContorno(img, xf, yf, -dy, dx, 1, escala) &&
      temContorno(img, xf, yf, -dy, dx, -1, escala)
    ) {
      if (primeiro < 0) primeiro = d
      ultimo = d
      falhas = 0
    } else if (primeiro < 0) {
      // Antes do primeiro ponto valido: a mao da bola na mao pode cobrir o comeco da guia.
      if (d > inicio + folga) break
    } else if (++falhas > escala.falhaMaxima) {
      break
    }
  }
  return primeiro < 0 ? { de: 0, ate: -1 } : { de: primeiro, ate: ultimo }
}

/**
 * Ajuste fino: em cada passo ao longo da direcao grosseira, acha o centro (ponderado pela brancura)
 * do traco na perpendicular e ajusta uma reta nesses centros. Devolve o angulo corrigido e o residuo.
 */
function ajusta(
  img: ImagemRGBA,
  origem: Vetor,
  angulo: number,
  de: number,
  ate: number,
  meiaFaixa: number,
): { angulo: number; residuo: number } | null {
  const { largura, altura, dados } = img
  const ux = Math.cos(angulo)
  const uy = Math.sin(angulo)
  const px = -uy
  const py = ux
  const ts: number[] = []
  const ss: number[] = []
  for (let t = de; t <= ate; t++) {
    let soma = 0
    let peso = 0
    for (let s = -meiaFaixa; s <= meiaFaixa; s += 0.5) {
      // Amostragem bilinear para o centro sair com precisao de subpixel.
      const x = origem.x + ux * t + px * s - 0.5
      const y = origem.y + uy * t + py * s - 0.5
      const x0 = Math.floor(x)
      const y0 = Math.floor(y)
      if (x0 < 0 || y0 < 0 || x0 + 1 >= largura || y0 + 1 >= altura) continue
      const fx = x - x0
      const fy = y - y0
      const i00 = (y0 * largura + x0) * 4
      const i10 = i00 + 4
      const i01 = i00 + largura * 4
      const i11 = i01 + 4
      const w =
        brancura(dados, i00) * (1 - fx) * (1 - fy) +
        brancura(dados, i10) * fx * (1 - fy) +
        brancura(dados, i01) * (1 - fx) * fy +
        brancura(dados, i11) * fx * fy
      soma += w * s
      peso += w
    }
    if (peso < 0.8) continue
    ts.push(t)
    ss.push(soma / peso)
  }
  if (ts.length < 4) return null
  // Minimos quadrados de s = a + b t; a inclinacao b corrige o angulo.
  const n = ts.length
  let mt = 0
  let ms = 0
  for (let i = 0; i < n; i++) {
    mt += ts[i]
    ms += ss[i]
  }
  mt /= n
  ms /= n
  let stt = 0
  let sts = 0
  for (let i = 0; i < n; i++) {
    stt += (ts[i] - mt) ** 2
    sts += (ts[i] - mt) * (ss[i] - ms)
  }
  if (stt === 0) return null
  const b = sts / stt
  const a = ms - b * mt
  let residuo = 0
  for (let i = 0; i < n; i++) residuo += Math.abs(ss[i] - (a + b * ts[i]))
  return { angulo: angulo + Math.atan(b), residuo: residuo / n }
}

/**
 * Acha a guia do jogo em volta da branca. `branca` e o centro dela na imagem analisada.
 * Devolve null quando nao ha guia visivel (tacada em andamento, menu, guia curta demais).
 */
export function detectaMira(img: ImagemRGBA, branca: Vetor, opcoes: OpcoesMira): Mira | null {
  const { raio } = opcoes
  const inicio = Math.ceil(raio * LIMITES.inicio)
  const fim = Math.round(raio * (opcoes.alcance ?? LIMITES.alcance))
  const escala = escalaPara(raio)
  const passos = Math.round(360 / LIMITES.passoGraus)

  // Votacao: o angulo cujo raio tem o traco branco mais longo, saindo colado na branca.
  const folga = raio * LIMITES.folgaInicio
  const comprimentos = new Float64Array(passos)
  const trechos: Trecho[] = []
  for (let k = 0; k < passos; k++) {
    const a = (k / passos) * 2 * Math.PI
    const trecho = comprimentoNoAngulo(
      img,
      branca,
      Math.cos(a),
      Math.sin(a),
      inicio,
      folga,
      fim,
      escala,
    )
    trechos.push(trecho)
    comprimentos[k] = trecho.ate - trecho.de + 1
  }
  let melhor = 0
  for (let k = 1; k < passos; k++) if (comprimentos[k] > comprimentos[melhor]) melhor = k
  const comprimento = comprimentos[melhor]
  if (comprimento < raio * LIMITES.comprimentoMinimo) return null

  // O traco tem alguns pixels de largura: varios angulos vizinhos empatam. Pega o meio do platô.
  let esquerda = 0
  while (esquerda < passos / 4) {
    const k = (melhor - esquerda - 1 + passos) % passos
    if (comprimentos[k] < comprimento * 0.9) break
    esquerda++
  }
  let direita = 0
  while (direita < passos / 4) {
    const k = (melhor + direita + 1) % passos
    if (comprimentos[k] < comprimento * 0.9) break
    direita++
  }
  let angulo = ((melhor + (direita - esquerda) / 2) / passos) * 2 * Math.PI

  const { de, ate: fimTrecho } = trechos[melhor]
  const ate = Math.max(de + 3, fimTrecho - raio * LIMITES.margemFim)
  let residuo = Infinity
  for (let iteracao = 0; iteracao < 2; iteracao++) {
    const ajuste = ajusta(img, branca, angulo, de, ate, escala.meiaFaixa)
    if (!ajuste) return null
    angulo = ajuste.angulo
    residuo = ajuste.residuo
  }

  return {
    direcao: { x: Math.cos(angulo), y: Math.sin(angulo) },
    comprimento: fimTrecho,
    residuo,
  }
}
