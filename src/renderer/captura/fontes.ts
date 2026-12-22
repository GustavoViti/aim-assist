/**
 * De onde vem a imagem do jogo. O resto do app so conhece esta interface, entao trocar a origem
 * (video gravado, janela do AirPlay, no futuro uma placa de captura) nao muda mais nada.
 */
export interface FonteDeQuadros {
  readonly descricao: string
  readonly elemento: HTMLVideoElement | HTMLImageElement
  largura(): number
  altura(): number
  pronta(): boolean
  alternarPausa(): void
  fechar(): void
}

function fonteDeVideo(
  video: HTMLVideoElement,
  descricao: string,
  aoFechar: () => void,
): FonteDeQuadros {
  return {
    descricao,
    elemento: video,
    largura: () => video.videoWidth,
    altura: () => video.videoHeight,
    pronta: () => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0,
    alternarPausa: () => {
      if (video.paused) void video.play()
      else video.pause()
    },
    fechar: () => {
      video.pause()
      aoFechar()
      video.remove()
    },
  }
}

/** Video .mp4 (gravacao de tela do iPhone) ou print .png. */
export async function abrirArquivo(arquivo: File, container: HTMLElement): Promise<FonteDeQuadros> {
  const url = URL.createObjectURL(arquivo)

  if (arquivo.type.startsWith('image/')) {
    const imagem = new Image()
    imagem.src = url
    await imagem.decode()
    container.append(imagem)
    return {
      descricao: arquivo.name,
      elemento: imagem,
      largura: () => imagem.naturalWidth,
      altura: () => imagem.naturalHeight,
      pronta: () => imagem.complete && imagem.naturalWidth > 0,
      alternarPausa: () => undefined,
      fechar: () => {
        imagem.remove()
        URL.revokeObjectURL(url)
      },
    }
  }

  const video = document.createElement('video')
  video.muted = true
  video.loop = true
  video.playsInline = true
  video.src = url
  container.append(video)
  await video.play()
  return fonteDeVideo(video, arquivo.name, () => URL.revokeObjectURL(url))
}

/** Maior lado da captura de janela, em pixels. */
const LARGURA_MAXIMA_CAPTURA = 1280

/** Janela do receptor AirPlay. O main so libera a janela escolhida (setDisplayMediaRequestHandler). */
export async function abrirJanela(
  id: string,
  nome: string,
  container: HTMLElement,
): Promise<FonteDeQuadros> {
  await window.api.escolherJanela(id)
  const fluxo = await navigator.mediaDevices.getDisplayMedia({
    // A janela ja chega reduzida pelo Windows. Com o receptor maximizado, o quadro inteiro passava
    // pela copia GPU -> memoria e pela analise: 25 fps e ate 90 ms por quadro no teste real. Com
    // 1280 px a bola fica com ~10 px de raio, a faixa em que a deteccao foi validada.
    video: {
      frameRate: { ideal: 60 },
      width: { max: LARGURA_MAXIMA_CAPTURA },
      height: { max: LARGURA_MAXIMA_CAPTURA },
    },
    audio: false,
  })
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = fluxo
  container.append(video)
  await video.play()
  return fonteDeVideo(video, nome, () => {
    for (const trilha of fluxo.getTracks()) trilha.stop()
  })
}
