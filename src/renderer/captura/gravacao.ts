/**
 * Grava a captura crua (o que chega do receptor AirPlay, antes de qualquer desenho do app). Serve
 * para medir a leitura da mira depois: as gravacoes de tela do app trazem as linhas do proprio
 * app por cima da guia do jogo, e ai nao da para saber onde a guia estava.
 */
export class GravadorCaptura {
  private gravador: MediaRecorder | null = null
  private pedacos: Blob[] = []

  get gravando(): boolean {
    return this.gravador !== null
  }

  iniciar(stream: MediaStream): void {
    if (this.gravador) return
    const tipo = ['video/webm;codecs=vp9', 'video/webm'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    )
    // Taxa alta: o detalhe fino da guia (poucos pixels) nao pode sumir na compressao.
    const gravador = new MediaRecorder(stream, {
      ...(tipo ? { mimeType: tipo } : {}),
      videoBitsPerSecond: 16_000_000,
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
    const junta = (): Blob | null => {
      const video = this.pedacos.length > 0 ? new Blob(this.pedacos, { type: 'video/webm' }) : null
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

/** Oferece o arquivo para salvar (o Electron abre a janela de salvar). */
export function salvarArquivo(conteudo: Blob, nome: string): void {
  const url = URL.createObjectURL(conteudo)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
