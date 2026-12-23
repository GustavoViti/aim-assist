import { CONFIG } from '../config'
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
  /**
   * Quantos trechos do comeco formam uma curva (a branca rolando depois do choque). Eles sao
   * desenhados como uma linha so; a contagem de tabelas comeca depois deles.
   */
  readonly trechosCurva?: number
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
  /**
   * Caminho da branca depois do impacto numa tacada sem efeito e de forca media: comeca pela
   * tangente e curva para a frente (ela vem rolando). Na batida reta, segue a bola alvo.
   */
  readonly brancaDepois: Trajetoria | null
  /** Caminho da branca numa tacada fraca: vira quase na hora para a direcao final. */
  readonly brancaFraca: Trajetoria | null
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
  /** Escala da curva da branca depois do choque, em pixels (padrao: CONFIG.rolamento). */
  readonly alcanceRolamento?: number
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
    return {
      branca: trajetoriaBranca,
      contato: null,
      alvo: null,
      brancaDepois: null,
      brancaFraca: null,
    }
  }

  const outras = bolas.filter((_, i) => i !== indice)
  const normal = doJogo?.normal ?? normaliza(subtrai(alvoCentro, fantasma))
  if (normal === null) {
    return {
      branca: trajetoriaBranca,
      contato: { fantasma, bola: indice },
      alvo: null,
      brancaDepois: null,
      brancaFraca: null,
    }
  }

  const alvo = tracaRaio(mesa, alvoCentro, normal, outras, opcoes.tabelasAlvo)

  // A branca sai na tangente: tira da direcao a componente que foi transferida para a bola alvo.
  const dFinal = trajetoriaBranca.direcaoFinal
  const tangente = subtrai(dFinal, escala(normal, produtoEscalar(dFinal, normal)))
  const alcance = opcoes.alcanceRolamento ?? CONFIG.rolamento.alcanceRaios * mesa.raio
  const curva = curvaDeRolamento(fantasma, dFinal, normal, alcance, CONFIG.rolamento.passos)
  const brancaDepois = curva ? seguePelaCurva(mesa, curva, outras) : null
  const fraca =
    Math.hypot(tangente.x, tangente.y) < LIMIAR_BATIDA_RETA
      ? null
      : curvaDeRolamento(
          fantasma,
          dFinal,
          normal,
          CONFIG.rolamento.fracaRaios * mesa.raio,
          CONFIG.rolamento.passos,
        )
  const brancaFraca = fraca ? seguePelaCurva(mesa, fraca, outras) : null

  return {
    branca: trajetoriaBranca,
    contato: { fantasma, bola: indice },
    alvo,
    brancaDepois,
    brancaFraca,
  }
}

export interface CurvaDeRolamento {
  readonly pontos: readonly Vetor[]
  /** Direcao quando a branca volta a rolar sem deslizar. */
  readonly direcaoFinal: Vetor
}

/**
 * Caminho da branca logo depois de bater numa bola, vindo rolando (sem efeito). No choque ela perde
 * a velocidade na direcao da normal e fica com a tangente, mas o giro para a frente continua: o
 * atrito, constante e na direcao da normal, empurra ate ela rolar de novo com velocidade
 * 5/7 tangente + 2/7 chegada. Com velocidade inicial 1, o caminho e a parabola
 * p(t) = inicio + alcance (tangente t + normal t^2 / 2), t de 0 a 2/7 cos(corte).
 * `alcance` = forca^2 / atrito, em pixels. null se a branca nao chega a bater de frente.
 */
export function curvaDeRolamento(
  inicio: Vetor,
  chegada: Vetor,
  normal: Vetor,
  alcance: number,
  passos: number,
): CurvaDeRolamento | null {
  const cos = produtoEscalar(chegada, normal)
  if (cos <= 0) return null
  const tangente = subtrai(chegada, escala(normal, cos))
  const duracao = (2 / 7) * cos
  const direcaoFinal = normaliza({
    x: tangente.x + normal.x * duracao,
    y: tangente.y + normal.y * duracao,
  })
  if (direcaoFinal === null) return null
  const n = Math.max(1, Math.round(passos))
  const pontos: Vetor[] = []
  for (let i = 0; i <= n; i++) {
    const t = (duracao * i) / n
    const meio = (t * t) / 2
    pontos.push({
      x: inicio.x + alcance * (tangente.x * t + normal.x * meio),
      y: inicio.y + alcance * (tangente.y * t + normal.y * meio),
    })
  }
  return { pontos, direcaoFinal }
}

/**
 * Anda pela curva e depois em linha reta ate a primeira tabela, bola ou caçapa. Se bater em algo
 * no meio da curva, para ali.
 */
function seguePelaCurva(
  mesa: Mesa,
  curva: CurvaDeRolamento,
  obstaculos: readonly Vetor[],
): Trajetoria {
  const [inicio] = curva.pontos
  if (!inicio) return tracaRaio(mesa, { x: 0, y: 0 }, curva.direcaoFinal, obstaculos, 0)
  const pontos: Vetor[] = [limitaAoRetangulo(inicio, mesa.rebote)]
  for (let i = 1; i < curva.pontos.length; i++) {
    const de = pontos[pontos.length - 1]
    const ate = curva.pontos[i]
    if (!de || !ate) continue
    const passo = distancia(de, ate)
    if (passo < 1e-9) continue
    const trecho = tracaRaio(mesa, de, subtrai(ate, de), obstaculos, 0)
    const parada = trecho.pontos[1]
    if (parada && distancia(de, parada) <= passo) {
      pontos.push(parada)
      return { ...trecho, pontos, trechosCurva: pontos.length - 1 }
    }
    pontos.push(ate)
  }
  const ultimo = pontos[pontos.length - 1] ?? inicio
  const reta = tracaRaio(mesa, ultimo, curva.direcaoFinal, obstaculos, 0)
  const trechosCurva = pontos.length - 1
  return { ...reta, pontos: [...pontos, ...reta.pontos.slice(1)], trechosCurva }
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
