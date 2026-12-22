/**
 * Limiares e parametros num lugar so. Os valores das caçapas sao chutes iniciais: precisam ser
 * ajustados comparando com a linha-guia do jogo nas gravacoes (estudo, secao 6.3).
 */
export const CONFIG = {
  tabelasPadrao: 2,
  tabelasMaximo: 3,
  tabelasAlvo: 1,

  /** Raio de captura das caçapas, em raios de bola, medido a partir do canto/meio da area jogavel. */
  raioCapturaCanto: 2.2,
  raioCapturaMeio: 1.8,

  mira: {
    /** Ruido de leitura da guia: medido abaixo de 0,05 grau nas fixtures. */
    zonaMortaGraus: 0.1,
    /** Um quadro ou outro sem guia (efeito do taco, aviso do jogo) nao apaga a linha. */
    seguraMs: 250,
  },

  mesaParada: {
    /** Fator de reducao da ROI antes de comparar frames. */
    escala: 0.125,
    /** Diferenca media de cinza (0 a 255) abaixo da qual o frame e considerado igual ao anterior. */
    limiarDiferenca: 2,
    /** Quantos frames iguais seguidos para a mesa ser considerada parada. */
    quadrosParaParar: 4,
  },
} as const
