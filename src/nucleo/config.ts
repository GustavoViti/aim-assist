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

  /**
   * Branca depois do choque. O jogo faz a branca rolar: ela sai pela tangente deslizando e o atrito
   * a curva ate a direcao 5/7 da tangente + 2/7 da chegada (gravacao debug, 2026-12-23: aos 108 s a
   * branca foi reto para a esquerda, como a conta diz, e nao pela tangente). Quanto ela anda antes
   * de curvar cresce com o quadrado da forca, que o app nao sabe (a barra de forca e puxada e solta
   * em menos de 0,1 s, nao da para ler antes).
   */
  rolamento: {
    /**
     * Escala da curva (forca ao quadrado sobre o atrito), em raios. Medido no teste7 (2026-12-23):
     * nas 6 tacadas medidas a melhor escala ficou entre 70 e 300; com 200 o erro medio do caminho
     * da branca foi 2,2 px, contra 3,8 px so com a tangente e 8,3 px com 40.
     */
    alcanceRaios: 200,
    /** Tacada fraca (debug.mp4, 108 s): a branca vira quase na hora. Linha fraca de referencia. */
    fracaRaios: 15,
    /** Pontos usados para desenhar a curva. */
    passos: 12,
  },

  mira: {
    /** Ruido de leitura da guia: medido abaixo de 0,05 grau nas fixtures. */
    zonaMortaGraus: 0.1,
    /** Um quadro ou outro sem guia (efeito do taco, aviso do jogo) nao apaga a linha. */
    seguraMs: 250,
  },

  /**
   * Telefone (branca -> A -> B). Erros medidos contra a linha que o jogo desenha, em 284 contatos
   * do teste5 e do teste6: centro detectado da bola com erro de 0,3 px (mediana) a 0,85 px (p90)
   * de lado e ate ~1,8 px ao longo; direcao da bola alvo lida na linha do jogo com 0,2 a 0,9 grau.
   */
  telefone: {
    /**
     * Erro de posicao de cada bola na direcao que importa (de lado em relacao ao caminho de A), em
     * raios: o p90 medido, 0,85 px com R = 10 px. So ele ja da ~2,4 graus de leque na batida cheia.
     */
    erroPosicao: 0.06,
    /** Erro da direcao de A quando ela vem da linha do jogo e quando vem da conta, em graus. */
    erroDirecaoJogoGraus: 0.5,
    erroDirecaoContaGraus: 1.5,
    /** Cosseno minimo do corte na conta da abertura (raspao: a abertura satura). */
    corteMinimo: 0.25,
    /** Abertura do leque (meia), em graus: nunca finge precisao melhor que 1 grau. */
    aberturaMinimaGraus: 1,
    aberturaMaximaGraus: 15,
    /**
     * Acima disto o caminho de B sai fraco e tracejado (so uma ideia da direcao): num raspao, ou com
     * A andando muito ate B, o leque passa de 10 graus (teste5: metade dos telefones).
     */
    aberturaParaMostrarGraus: 8,
    /**
     * Tabelas de B. A fisica nao sabe a forca da tacada, e B chega fraca depois de duas batidas: no
     * teste de telefone (f0063) a direcao de B errou 0,9 grau e o ponto na tabela bateu, mas a
     * previsao seguia rebatendo ate a caçapa do outro lado e a bola parou no meio da mesa.
     */
    tabelas: 0,
    /** A e B a ate 2 raios mais isto (em fracao) contam como encostadas. */
    folgaEncostadas: 0.15,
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
