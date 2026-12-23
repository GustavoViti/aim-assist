import { CONFIG } from '../config'
import { distancia, escala, normaliza, produtoEscalar, subtrai, type Vetor } from './geometria'
import { tracaRaio, type Mesa, type ResultadoMira, type Trajetoria } from './trajetoria'

/**
 * Telefone: a branca bate na bola A, A bate na bola B. Modelo ideal, o mesmo da branca: B sai na
 * linha dos centros no instante do contato, A sai pela tangente (estudo-telefone, secao 3).
 */
export interface Telefone {
  /** Indice da bola B na lista de bolas. */
  readonly bola: number
  /** Centro de A no instante em que encosta em B. */
  readonly contato: Vetor
  /** Caminho de B. */
  readonly trajetoria: Trajetoria
  /** Caminhos de B nas duas bordas do leque (direcao girada de -abertura e +abertura). */
  readonly bordas: readonly [Trajetoria, Trajetoria]
  /** Meia abertura do leque, em radianos: quanto a direcao de B pode estar errada. */
  readonly abertura: number
  /** B e as duas bordas do leque terminam na mesma caçapa. */
  readonly entra: boolean
  /** Caminho de A depois de bater em B; null se a batida for cheia (A para). */
  readonly depoisA: Trajetoria | null
  /** A ja estava encostada em B: a direcao de B quase nao depende da mira. */
  readonly encostadas: boolean
}

export interface OpcoesTelefone {
  /** Numero maximo de tabelas de B. */
  readonly tabelas: number
  /** A direcao de A veio da linha que o jogo desenha (mais precisa que a conta). */
  readonly direcaoDoJogo: boolean
}

/** Abaixo disto (seno do corte) a batida em B e cheia e A para. */
const LIMIAR_BATIDA_CHEIA = 1e-3

const GRAUS = Math.PI / 180

function gira(v: Vetor, angulo: number): Vetor {
  const c = Math.cos(angulo)
  const s = Math.sin(angulo)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}

function comprimentoDe(t: Trajetoria): number {
  let total = 0
  for (let i = 1; i < t.pontos.length; i++) {
    const a = t.pontos[i - 1]
    const b = t.pontos[i]
    if (a && b) total += distancia(a, b)
  }
  return total
}

/**
 * Quanto a direcao de B pode estar errada. O telefone amplifica erro: deslocar a reta de A de `e`
 * pixels gira B de cerca de e / (2R cos(corte)). `e` junta o erro de posicao de A e de B com o erro
 * de direcao de A ao longo do caminho dela.
 */
export function estimaAbertura(
  cosCorte: number,
  caminhoA: number,
  raio: number,
  direcaoDoJogo: boolean,
): number {
  const T = CONFIG.telefone
  const posicao = T.erroPosicao * raio * Math.SQRT2
  const direcao =
    caminhoA * (direcaoDoJogo ? T.erroDirecaoJogoGraus : T.erroDirecaoContaGraus) * GRAUS
  const e = Math.hypot(posicao, direcao)
  const abertura = e / (2 * raio * Math.max(cosCorte, T.corteMinimo))
  return Math.min(Math.max(abertura, T.aberturaMinimaGraus * GRAUS), T.aberturaMaximaGraus * GRAUS)
}

/**
 * Continua a previsao quando a bola atingida (A) para em outra bola (B). `bolas` e a mesma lista
 * passada a calculaMira.
 */
export function calculaTelefone(
  mesa: Mesa,
  resultado: ResultadoMira,
  bolas: readonly Vetor[],
  opcoes: OpcoesTelefone,
): Telefone | null {
  const alvo = resultado.alvo
  const contatoA = resultado.contato
  if (!alvo || !contatoA || alvo.fim !== 'bola' || alvo.bola === null) return null
  // A trajetoria de A foi tracada sem a propria A na lista: o indice dela esta deslocado.
  const indiceB = alvo.bola >= contatoA.bola ? alvo.bola + 1 : alvo.bola
  const a = bolas[contatoA.bola]
  const b = bolas[indiceB]
  const contato = alvo.pontos.at(-1)
  if (!a || !b || !contato) return null

  const normal = normaliza(subtrai(b, contato))
  if (!normal) return null
  const chegada = alvo.direcaoFinal
  const cosCorte = produtoEscalar(chegada, normal)
  const caminhoA = comprimentoDe(alvo)
  const abertura = estimaAbertura(cosCorte, caminhoA, mesa.raio, opcoes.direcaoDoJogo)

  // A esta no ponto de contato e sai para o lado: nao atrapalha B.
  const outras = bolas.filter((_, i) => i !== contatoA.bola && i !== indiceB)
  const trajetoria = tracaRaio(mesa, b, normal, outras, opcoes.tabelas)
  const bordas: [Trajetoria, Trajetoria] = [
    tracaRaio(mesa, b, gira(normal, -abertura), outras, opcoes.tabelas),
    tracaRaio(mesa, b, gira(normal, abertura), outras, opcoes.tabelas),
  ]
  const entra =
    trajetoria.fim === 'cacapa' &&
    bordas.every((t) => t.fim === 'cacapa' && t.cacapa === trajetoria.cacapa)

  const tangente = subtrai(chegada, escala(normal, cosCorte))
  const depoisA =
    Math.hypot(tangente.x, tangente.y) < LIMIAR_BATIDA_CHEIA
      ? null
      : tracaRaio(mesa, contato, tangente, outras, 0)

  const encostadas = distancia(a, b) <= 2 * mesa.raio * (1 + CONFIG.telefone.folgaEncostadas)

  return {
    bola: indiceB,
    contato,
    trajetoria,
    bordas,
    abertura,
    entra,
    depoisA,
    encostadas,
  }
}
