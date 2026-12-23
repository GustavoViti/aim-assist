import { CONFIG } from '../../nucleo/config'
import { deteccaoPlausivel, detectaBolas } from '../../nucleo/deteccao/bolas'
import { DetectorMesaParada } from '../../nucleo/deteccao/estadoMesa'
import { leContato } from '../../nucleo/deteccao/contato'
import { detectaMira } from '../../nucleo/deteccao/mira'
import { ConfirmaTaco, detectaTaco } from '../../nucleo/deteccao/taco'
import type { Vetor } from '../../nucleo/fisica/geometria'
import type { ContatoDoJogo } from '../../nucleo/fisica/trajetoria'
import { paraCinza } from '../../nucleo/imagem/cinza'
import type { FalhaPipeline, PedidoPipeline, ResultadoPipeline } from '../pipeline/mensagens'

/*
 * Analise fora da thread da tela: estado da mesa e leitura da guia em todo quadro, deteccao das
 * bolas quando a mesa para. Toda a logica esta no nucleo; aqui so ha a ponte com o canvas.
 */

const escopo = self as unknown as DedicatedWorkerGlobalScope
const detector = new DetectorMesaParada(CONFIG.mesaParada)
let tela: OffscreenCanvas | null = null
/** Com a mesa parada as bolas nao mudam: a deteccao e refeita so de tempos em tempos. */
let ultimaDeteccao = 0
const INTERVALO_DETECCAO_MS = 500
/** Branca da ultima deteccao, na imagem analisada: a guia e procurada em volta dela. */
let brancaAtual: Vetor | null = null
const confirmaTaco = new ConfirmaTaco()
/** Bolas da ultima deteccao, para achar qual delas o anel do jogo toca. */
let bolasAtuais: readonly Vetor[] = []

/** Copia os pixels do bitmap (ja reduzido pela GPU) por um canvas. */
function lerBitmap(
  bitmap: ImageBitmap,
): { pixels: Uint8ClampedArray; largura: number; altura: number } | null {
  const { width: largura, height: altura } = bitmap
  if (tela === null || tela.width !== largura || tela.height !== altura) {
    tela = new OffscreenCanvas(largura, altura)
  }
  const ctx = tela.getContext('2d', { willReadFrequently: true })
  if (ctx === null) {
    bitmap.close()
    return null
  }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return { pixels: ctx.getImageData(0, 0, largura, altura).data, largura, altura }
}

/** Copia so o recorte da mesa do VideoFrame, ja em RGBA. */
async function lerQuadro(
  pedido: Extract<PedidoPipeline, { tipo: 'quadro' }>,
): Promise<{ pixels: Uint8ClampedArray; largura: number; altura: number }> {
  const { quadro, copia, recorte } = pedido
  const buffer = new Uint8ClampedArray(copia.largura * copia.altura * 4)
  try {
    await quadro.copyTo(buffer, {
      rect: { x: copia.x, y: copia.y, width: copia.largura, height: copia.altura },
      format: 'RGBA',
    })
  } finally {
    quadro.close()
  }
  if (recorte.x === 0 && recorte.y === 0 && recorte.largura === copia.largura) {
    return { pixels: buffer.subarray(0, recorte.largura * recorte.altura * 4), ...dims(recorte) }
  }
  const pixels = new Uint8ClampedArray(recorte.largura * recorte.altura * 4)
  for (let y = 0; y < recorte.altura; y++) {
    const de = ((recorte.y + y) * copia.largura + recorte.x) * 4
    pixels.set(buffer.subarray(de, de + recorte.largura * 4), y * recorte.largura * 4)
  }
  return { pixels, ...dims(recorte) }
}

function dims(r: { largura: number; altura: number }): { largura: number; altura: number } {
  return { largura: r.largura, altura: r.altura }
}

let ultimoTamanho = ''
/** A guia apareceu no quadro anterior: o jogador esta mirando e as bolas estao paradas. */
let mirando = false

escopo.onmessage = (evento: MessageEvent<PedidoPipeline>) => {
  const inicio = performance.now()
  const pedido = evento.data
  const leitura =
    pedido.tipo === 'bitmap' ? Promise.resolve(lerBitmap(pedido.bitmap)) : lerQuadro(pedido)
  leitura
    .then((lido) => {
      if (lido === null) return
      analisa(lido.pixels, lido.largura, lido.altura, pedido.opcoesBolas, inicio)
    })
    .catch((erro: unknown) => {
      // Sem resposta o cliente ficaria ocupado para sempre: responde um quadro vazio.
      console.error('Falha ao ler o quadro:', erro)
      const falha: FalhaPipeline = { falhou: true }
      escopo.postMessage(falha)
    })
}

function analisa(
  pixels: Uint8ClampedArray,
  largura: number,
  altura: number,
  opcoesBolas: PedidoPipeline['opcoesBolas'],
  inicio: number,
): void {
  const tamanho = `${largura}x${altura}`
  if (tamanho !== ultimoTamanho) {
    ultimoTamanho = tamanho
    detector.reinicia()
    ultimaDeteccao = 0
    brancaAtual = null
    mirando = false
  }
  const fimLeitura = performance.now()
  const mesaParada = detector.atualiza(paraCinza(pixels, largura * altura))

  let bolas: ResultadoPipeline['bolas'] = null
  let branca: number | null = null
  const agora = performance.now()
  let msBolas = 0
  // Mirando, a imagem muda (guia e taco) mas as bolas nao: a deteccao continua sendo refeita. Sem
  // isso ficava valendo a deteccao de quando as bolas ainda rolavam devagar, e a previsao
  // atravessava bolas que ja estavam em outro lugar (teste4).
  const podeDetectar = mesaParada || mirando
  if (opcoesBolas !== null && podeDetectar && agora - ultimaDeteccao >= INTERVALO_DETECCAO_MS) {
    const resultado = detectaBolas({ largura, altura, dados: pixels }, opcoesBolas)
    ultimaDeteccao = agora
    msBolas = performance.now() - agora
    // Mirando, o taco pode cobrir a branca: sem ela, fica a deteccao anterior. Com mais bolas do
    // que cabem na mesa (faixa de texto do jogo por cima), tambem.
    if (deteccaoPlausivel(resultado) && (mesaParada || resultado.branca !== null)) {
      bolas = resultado.bolas.map((b) => b.centro)
      bolasAtuais = bolas
      branca = resultado.branca
      brancaAtual = branca === null ? null : (resultado.bolas[branca]?.centro ?? null)
    }
  }
  // Tacada (movimento sem guia): a deteccao e refeita assim que a mesa parar.
  if (!podeDetectar) ultimaDeteccao = 0

  const inicioMira = performance.now()
  let mira: Vetor | null = null
  let origemMira: ResultadoPipeline['origemMira'] = null
  let tacoVisto = false
  let contato: ContatoDoJogo | null = null
  if (opcoesBolas !== null && brancaAtual !== null) {
    const imagem = { largura, altura, dados: pixels }
    const guia = detectaMira(imagem, brancaAtual, { raio: opcoesBolas.raio })
    mira = guia?.direcao ?? null
    if (guia) {
      origemMira = 'guia'
      contato = leContato(
        imagem,
        brancaAtual,
        guia.direcao,
        guia.comprimento,
        bolasAtuais,
        opcoesBolas.raio,
      )
      confirmaTaco.reinicia()
    } else {
      // Branca encostada numa bola ou na tabela: a guia e curta demais, mas o taco aparece.
      const taco = detectaTaco(imagem, brancaAtual, { raio: opcoesBolas.raio })
      tacoVisto = taco !== null
      mira = confirmaTaco.atualiza(taco?.direcao ?? null)
      if (mira) origemMira = 'taco'
    }
  }
  // Girar a mira tambem mexe na imagem (guia e taco), mas a branca fica no lugar. Movimento sem
  // guia nem taco e que significa tacada: ai a branca vai para outro lugar.
  if (!mesaParada && mira === null && !tacoVisto) brancaAtual = null
  mirando = mira !== null || tacoVisto

  const resposta: ResultadoPipeline = {
    mesaParada,
    diferenca: detector.ultimaDiferenca,
    ms: performance.now() - inicio,
    msLeitura: fimLeitura - inicio,
    msBolas,
    msMira: performance.now() - inicioMira,
    bolas,
    branca,
    mira,
    origemMira,
    contato,
  }
  escopo.postMessage(resposta)
}
