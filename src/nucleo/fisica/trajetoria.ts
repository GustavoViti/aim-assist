import {
  distancia,
  intersecaoRaioCirculo,
  limitaAoRetangulo,
  normaliza,
  pontoNoRaio,
  produtoEscalar,
  refleteNaParede,
  saidaRaioRetangulo,
  escala,
  subtrai,
  type Retangulo,
  type Vetor,
} from './geometria'

export interface Cacapa {
  readonly centro: Vetor
  /** Distancia ate o centro em que uma bola que bate na tabela e considerada encacapada. */
  readonly raioCaptura: number
}

/** Mesa em coordenadas de pixel do frame. */
export interface Mesa {
  /** Area onde o CENTRO da bola pode estar: a area jogavel recuada de 1 raio. */
  readonly rebote: Retangulo
  readonly raio: number
  readonly cacapas: readonly Cacapa[]
}

export type FimTrajetoria = 'cacapa' | 'bola' | 'limite'

export interface Trajetoria {
  /** Primeiro ponto = origem; cada ponto seguinte = um impacto (tabela, bola ou caçapa). */
  readonly pontos: readonly Vetor[]
  readonly fim: FimTrajetoria
  /** Indice da caçapa em mesa.cacapas, quando fim = 'cacapa'. */
  readonly cacapa: number | null
  /** Indice da bola atingida na lista de obstaculos, quando fim = 'bola'. */
  readonly bola: number | null
  /** Direcao no ultimo trecho (depois das reflexoes). */
  readonly direcaoFinal: Vetor
}

export interface Contato {
  /** Posicao do centro da branca no instante do impacto (bola-fantasma). */
  readonly fantasma: Vetor
  /** Indice da bola atingida na lista de bolas. */
  readonly bola: number
}

export interface ResultadoMira {
  readonly branca: Trajetoria
  readonly contato: Contato | null
  /** Caminho da bola atingida. */
  readonly alvo: Trajetoria | null
  /** Caminho da branca depois do impacto (tacada sem efeito). null se a batida for reta (a branca para). */
  readonly brancaDepois: Trajetoria | null
}

export interface OpcoesMira {
  /** Numero maximo de tabelas da branca. */
  readonly tabelas: number
  /** Numero maximo de tabelas da bola atingida. */
  readonly tabelasAlvo: number
  /**
   * Primeiro contato como o jogo desenha (anel da bola-fantasma e linha da bola alvo). Quando
   * vem, substitui o contato calculado: a posicao detectada das bolas erra 1-2 px, e isso dava
   * de 2 a 13 graus de erro na bola alvo (teste5). A fisica so prolonga dali em diante.
   */
  readonly contatoDoJogo?: ContatoDoJogo
}

export interface ContatoDoJogo {
  readonly fantasma: Vetor
  /** Centro da bola atingida (para achar qual das bolas e). */
  readonly alvo: Vetor
  /** Direcao em que a bola atingida sai. */
  readonly direcaoAlvo: Vetor
}

/** Abaixo disto (seno do angulo de corte) a batida e considerada reta e a branca para. */
const LIMIAR_BATIDA_RETA = 1e-3

function cacapaNoPonto(mesa: Mesa, p: Vetor): number | null {
  let melhor: number | null = null
  let melhorDistancia = Number.POSITIVE_INFINITY
  mesa.cacapas.forEach((cacapa, i) => {
    const d = distancia(p, cacapa.centro)
    if (d <= cacapa.raioCaptura && d < melhorDistancia) {
      melhor = i
      melhorDistancia = d
    }
  })
  return melhor
}

/**
 * Percorre a mesa a partir de `origem` na `direcao`, refletindo nas tabelas, ate encontrar uma bola,
 * uma caçapa ou passar de `maxTabelas` reflexoes.
 */
export function tracaRaio(
  mesa: Mesa,
  origem: Vetor,
  direcao: Vetor,
  obstaculos: readonly Vetor[],
  maxTabelas: number,
): Trajetoria {
  let p = limitaAoRetangulo(origem, mesa.rebote)
  const inicial = normaliza(direcao)
  if (inicial === null) {
    return { pontos: [p], fim: 'limite', cacapa: null, bola: null, direcaoFinal: { x: 0, y: 0 } }
  }
  let d = inicial
  const pontos: Vetor[] = [p]
  const distanciaContato = 2 * mesa.raio

  for (let tabelas = 0; ; tabelas++) {
    let tBola = Number.POSITIVE_INFINITY
    let indiceBola: number | null = null
    obstaculos.forEach((centro, i) => {
      const t = intersecaoRaioCirculo(p, d, centro, distanciaContato)
      if (t !== null && t < tBola) {
        tBola = t
        indiceBola = i
      }
    })

    const saida = saidaRaioRetangulo(p, d, mesa.rebote)
    if (saida === null) {
      return { pontos, fim: 'limite', cacapa: null, bola: null, direcaoFinal: d }
    }

    if (indiceBola !== null && tBola <= saida.t) {
      pontos.push(pontoNoRaio(p, d, tBola))
      return { pontos, fim: 'bola', cacapa: null, bola: indiceBola, direcaoFinal: d }
    }

    const impacto = limitaAoRetangulo(pontoNoRaio(p, d, saida.t), mesa.rebote)
    pontos.push(impacto)

    const cacapa = cacapaNoPonto(mesa, impacto)
    if (cacapa !== null) {
      return { pontos, fim: 'cacapa', cacapa, bola: null, direcaoFinal: d }
    }
    if (tabelas >= maxTabelas) {
      return { pontos, fim: 'limite', cacapa: null, bola: null, direcaoFinal: d }
    }

    d = refleteNaParede(d, saida.eixo)
    p = impacto
  }
}

/**
 * Previsao completa de uma tacada sem efeito: caminho da branca, ponto de contato,
 * caminho da bola atingida e para onde a branca vai depois do impacto.
 */
export function calculaMira(
  mesa: Mesa,
  branca: Vetor,
  direcao: Vetor,
  bolas: readonly Vetor[],
  opcoes: OpcoesMira,
): ResultadoMira {
  const doJogo = opcoes.contatoDoJogo
    ? contatoNoJogo(opcoes.contatoDoJogo, branca, bolas, mesa.raio)
    : null
  const trajetoriaBranca =
    doJogo?.trajetoria ?? tracaRaio(mesa, branca, direcao, bolas, opcoes.tabelas)
  const indice = trajetoriaBranca.bola
  const fantasma = trajetoriaBranca.pontos.at(-1)
  const alvoCentro = indice === null ? undefined : bolas[indice]

  if (trajetoriaBranca.fim !== 'bola' || indice === null || !fantasma || !alvoCentro) {
    return { branca: trajetoriaBranca, contato: null, alvo: null, brancaDepois: null }
  }

  const outras = bolas.filter((_, i) => i !== indice)
  const normal = doJogo?.normal ?? normaliza(subtrai(alvoCentro, fantasma))
  if (normal === null) {
    return {
      branca: trajetoriaBranca,
      contato: { fantasma, bola: indice },
      alvo: null,
      brancaDepois: null,
    }
  }

  const alvo = tracaRaio(mesa, alvoCentro, normal, outras, opcoes.tabelasAlvo)

  // A branca sai na tangente: tira da direcao a componente que foi transferida para a bola alvo.
  const dFinal = trajetoriaBranca.direcaoFinal
  const tangente = subtrai(dFinal, escala(normal, produtoEscalar(dFinal, normal)))
  const brancaDepois =
    Math.hypot(tangente.x, tangente.y) < LIMIAR_BATIDA_RETA
      ? null
      : tracaRaio(mesa, fantasma, tangente, outras, 0)

  return {
    branca: trajetoriaBranca,
    contato: { fantasma, bola: indice },
    alvo,
    brancaDepois,
  }
}

/** Trajetoria ate o contato desenhado pelo jogo; null se a bola atingida nao estiver na lista. */
function contatoNoJogo(
  contato: ContatoDoJogo,
  branca: Vetor,
  bolas: readonly Vetor[],
  raio: number,
): { trajetoria: Trajetoria; normal: Vetor } | null {
  let indice: number | null = null
  let melhor = raio
  bolas.forEach((b, i) => {
    const d = distancia(b, contato.alvo)
    if (d <= melhor) {
      melhor = d
      indice = i
    }
  })
  const normal = normaliza(contato.direcaoAlvo)
  const ida = normaliza(subtrai(contato.fantasma, branca))
  if (indice === null || !normal || !ida) return null
  return {
    trajetoria: {
      pontos: [branca, contato.fantasma],
      fim: 'bola',
      cacapa: null,
      bola: indice,
      direcaoFinal: ida,
    },
    normal,
  }
}
