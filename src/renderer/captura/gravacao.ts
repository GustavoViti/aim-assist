/** Grava um MediaStream em pedacos e devolve o video inteiro no fim. */
export class Gravador {
  private gravador: MediaRecorder | null = null
  private pedacos: Blob[] = []
  private tipoEscolhido = 'video/webm'

  /**
   * @param tipos Formatos em ordem de preferencia; vale o primeiro que o Chromium grava.
   * @param bitsPorSegundo Taxa do video.
   */
  constructor(
    private readonly tipos: readonly string[],
    private readonly bitsPorSegundo: number,
  ) {}

  get gravando(): boolean {
    return this.gravador !== null
  }

  /** Extensao do arquivo para o formato em uso. */
  get extensao(): string {
    return this.tipoEscolhido.startsWith('video/mp4') ? 'mp4' : 'webm'
  }

  iniciar(stream: MediaStream): void {
    if (this.gravador) return
    const tipo = this.tipos.find((t) => MediaRecorder.isTypeSupported(t))
    this.tipoEscolhido = tipo ?? 'video/webm'
    const gravador = new MediaRecorder(stream, {
      ...(tipo ? { mimeType: tipo } : {}),
      videoBitsPerSecond: this.bitsPorSegundo,
    })
    this.pedacos = []
    gravador.ondataavailable = (evento) => {
      if (evento.data.size > 0) this.pedacos.push(evento.data)
    }
    gravador.start(1000)
    this.gravador = gravador
  }

  /** Para e devolve o video, ou null se nada foi gravado. */
  parar(): Promise<Blob | null> {
    const gravador = this.gravador
    this.gravador = null
    if (!gravador) return Promise.resolve(null)
    const tipo = this.tipoEscolhido.split(';')[0] ?? 'video/webm'
    const junta = (): Blob | null => {
      const video = this.pedacos.length > 0 ? new Blob(this.pedacos, { type: tipo }) : null
      this.pedacos = []
      return video
    }
    // O stream pode ter acabado sozinho (janela fechada): ai o gravador ja parou.
    if (gravador.state === 'inactive') return Promise.resolve(junta())
    return new Promise((ok) => {
      gravador.onstop = () => ok(junta())
      gravador.stop()
    })
  }
}

/**
 * Grava a captura crua (o que chega do receptor AirPlay, antes de qualquer desenho do app). Serve
 * para medir a leitura da mira depois: as gravacoes de tela do app trazem as linhas do proprio
 * app por cima da guia do jogo, e ai nao da para saber onde a guia estava. Taxa alta: o detalhe
 * fino da guia (poucos pixels) nao pode sumir na compressao.
 */
export function gravadorCaptura(): Gravador {
  return new Gravador(['video/webm;codecs=vp9', 'video/webm'], 16_000_000)
}

/**
 * Demo para mandar aos amigos: o video com as linhas do app por cima. MP4 (H.264) quando o
 * Chromium grava, porque abre em qualquer celular; senao webm.
 */
export class GravadorDemo {
  private readonly gravador = new Gravador(
    ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'],
    8_000_000,
  )
  /** Canvas fora da tela onde o video e as linhas sao juntados a cada quadro. */
  private readonly composicao = document.createElement('canvas')
  private readonly ctx: CanvasRenderingContext2D | null = this.composicao.getContext('2d')

  get gravando(): boolean {
    return this.gravador.gravando
  }

  get extensao(): string {
    return this.gravador.extensao
  }

  /** Comeca a gravar no tamanho dado (o do quadro capturado). */
  iniciar(largura: number, altura: number): boolean {
    if (!this.ctx || this.gravando) return false
    this.composicao.width = largura
    this.composicao.height = altura
    this.gravador.iniciar(this.composicao.captureStream(30))
    return true
  }

  /**
   * Junta o quadro atual: video por baixo, linhas por cima. So drawImage, sem ler pixels, entao
   * tudo fica na GPU.
   */
  compoe(video: CanvasImageSource, linhas: HTMLCanvasElement): void {
    const ctx = this.ctx
    if (!ctx || !this.gravando) return
    const { width, height } = this.composicao
    ctx.drawImage(video, 0, 0, width, height)
    ctx.drawImage(linhas, 0, 0, width, height)
  }

  parar(): Promise<Blob | null> {
    return this.gravador.parar()
  }
}

/** Oferece o arquivo para salvar (o Electron abre a janela de salvar). */
export function salvarArquivo(conteudo: Blob, nome: string): void {
  const url = URL.createObjectURL(conteudo)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Carimbo de data e hora para nome de arquivo: 20261223-141502. */
export function carimbo(agora = new Date()): string {
  const dois = (n: number): string => String(n).padStart(2, '0')
  return `${agora.getFullYear()}${dois(agora.getMonth() + 1)}${dois(agora.getDate())}-${dois(agora.getHours())}${dois(agora.getMinutes())}${dois(agora.getSeconds())}`
}
