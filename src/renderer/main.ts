import {
  mesaEmPixels,
  nomeDeCalibracaoValido,
  type CalibracaoNormalizada,
  type MesaEmPixels,
} from '../nucleo/calibracao'
import { CONFIG } from '../nucleo/config'
import { comprimento, subtrai, type Vetor } from '../nucleo/fisica/geometria'
import { calculaTelefone } from '../nucleo/fisica/telefone'
import { calculaMira, type ContatoDoJogo } from '../nucleo/fisica/trajetoria'
import { AssistenteCalibracao } from './calibracao/assistente'
import { abrirArquivo, abrirJanela, type FonteDeQuadros } from './captura/fontes'
import {
  desenharBolasDetectadas,
  desenharMesa,
  desenharMira,
  desenharPontosCalibracao,
  desenharTelefone,
} from './desenho/desenho'
import { parametrosAnalise } from '../nucleo/deteccao/analise'
import { type ImagemRGBA } from '../nucleo/imagem/imagem'
import { ContaGotas } from './calibracao/contaGotas'
import { EstabilizadorMira } from '../nucleo/deteccao/estabilizaMira'
import { achaTelaDoJogo, calibracaoNaTela, TELA_TREINO } from '../nucleo/deteccao/telaDoJogo'
import { carimbo, gravadorCaptura, GravadorDemo, salvarArquivo } from './captura/gravacao'
import { ClientePipeline, type Deteccao } from './pipeline/cliente'
import { pontoNoFrame } from './tela/coordenadas'
import { elemento, mostrar } from './tela/dom'

const CHAVE_ULTIMA_CALIBRACAO = 'mira.ultimaCalibracao'
const NOME_CALIBRACAO_AUTO = 'auto'
/** Depois de capturar uma janela, tenta calibrar sozinho por este tempo (a imagem demora a vir). */
const JANELA_AUTO_MS = 8000

const tela = elemento('tela', HTMLCanvasElement)
const vazio = elemento('vazio', HTMLDivElement)
const containerFontes = elemento('fontes', HTMLDivElement)
const entradaArquivo = elemento('entrada-arquivo', HTMLInputElement)
const listaJanelas = elemento('lista-janelas', HTMLSelectElement)
const listaCalibracoes = elemento('lista-calibracoes', HTMLSelectElement)
const btnCalibrar = elemento('btn-calibrar', HTMLButtonElement)
const painelCalibracao = elemento('painel-calibracao', HTMLElement)
const instrucaoCalibracao = elemento('instrucao-calibracao', HTMLParagraphElement)
const blocoSalvar = elemento('salvar-calibracao', HTMLDivElement)
const nomeCalibracao = elemento('nome-calibracao', HTMLInputElement)
const statusMesa = elemento('status-mesa', HTMLSpanElement)
const statusTabelas = elemento('status-tabelas', HTMLSpanElement)
const statusFps = elemento('status-fps', HTMLSpanElement)
const statusGravacao = elemento('status-gravacao', HTMLSpanElement)
const btnTabelas = elemento('btn-tabelas', HTMLButtonElement)
const btnTelefone = elemento('btn-telefone', HTMLButtonElement)
const btnDebug = elemento('btn-debug', HTMLButtonElement)
const painelAtalhos = elemento('painel-atalhos', HTMLElement)
const btnCalibrarCor = elemento('btn-calibrar-cor', HTMLButtonElement)
const btnCalibrarCorAuto = elemento('btn-calibrar-cor-auto', HTMLButtonElement)
const painelCor = elemento('painel-cor', HTMLElement)
const btnCorAuto = elemento('btn-cor-auto', HTMLButtonElement)
const btnCorMascara = elemento('btn-cor-mascara', HTMLButtonElement)
const btnCorSalvar = elemento('btn-cor-salvar', HTMLButtonElement)
const btnCorAplicar = elemento('btn-cor-aplicar', HTMLButtonElement)
const btnCorLimpar = elemento('btn-cor-limpar', HTMLButtonElement)
const btnCorFechar = elemento('btn-cor-fechar', HTMLButtonElement)
const inputMatiz = elemento('input-matiz', HTMLInputElement)
const inputTolerancia = elemento('input-tolerancia', HTMLInputElement)
const inputSaturacao = elemento('input-saturacao', HTMLInputElement)
const inputValor = elemento('input-valor', HTMLInputElement)
const valorMatiz = elemento('valor-matiz', HTMLSpanElement)
const valorTolerancia = elemento('valor-tolerancia', HTMLSpanElement)
const valorSaturacao = elemento('valor-saturacao', HTMLSpanElement)
const valorValor = elemento('valor-valor', HTMLSpanElement)
const statusCor = elemento('status-cor', HTMLDivElement)
const amostraCor = elemento('amostra-cor', HTMLDivElement)
const canvasCor = elemento('canvas-cor', HTMLCanvasElement)

const contexto = tela.getContext('2d')
if (contexto === null) throw new Error('Canvas 2D indisponivel')
const ctx = contexto

type Modo = 'normal' | 'calibrando' | 'posicionandoBranca' | 'calibrandoCor'

const estado = {
  fonte: null as FonteDeQuadros | null,
  calibracao: null as CalibracaoNormalizada | null,
  modo: 'normal' as Modo,
  assistente: null as AssistenteCalibracao | null,
  contaGotas: null as ContaGotas | null,
  /** Cor de feltro ja confirmada pelo usuario (apos clicar Aplicar cor). */
  corConfirmada: false,
  /** Fração da imagem classificada como feltro (0 a 1), para validar a calibracao. */
  coberturaFeltro: 0,
  /** Branca posicionada a mao (tecla B). Tem prioridade sobre a detectada; Esc limpa. */
  branca: null as Vetor | null,
  deteccao: null as Deteccao | null,
  /** Direcao lida na guia do jogo, ja estabilizada. Sem guia, a mira segue o mouse. */
  mira: null as Vetor | null,
  /** De onde veio a direcao desenhada no ultimo quadro (para o status). */
  origemMira: null as 'guia' | 'taco' | 'mouse' | null,
  /** De onde veio a ultima mira lida no worker (guia ou taco). */
  origemLida: null as 'guia' | 'taco' | null,
  /** Contato desenhado pelo jogo no ultimo quadro com guia, e quando chegou (performance.now). */
  contato: null as ContatoDoJogo | null,
  contatoEm: 0,
  mouse: null as Vetor | null,
  /** Quando o mouse se mexeu pela ultima vez (performance.now). */
  mouseEm: 0,
  tabelas: CONFIG.tabelasPadrao as number,
  /** Telefone (tecla T): continua a previsao quando a bola alvo bate em outra bola. */
  telefone: true,
  debug: false,
  mesaParada: false,
  msWorker: 0,
  msPipeline: 0,
  tempos: { bitmap: 0, leitura: 0, bolas: 0, mira: 0 },
  /** Ate quando tentar a calibracao automatica a cada quadro (0 = nao tentar). */
  autoAte: 0,
  proximaTentativaAuto: 0,
  /** Mensagem temporaria no selo de status. */
  aviso: null as { texto: string; ate: number } | null,
}

function avisar(texto: string): void {
  estado.aviso = { texto, ate: performance.now() + 4000 }
}

const estabilizador = new EstabilizadorMira(CONFIG.mira)
const gravador = gravadorCaptura()
const demo = new GravadorDemo()

/** G: grava a captura crua (sem o desenho do app), para medir a leitura da mira depois. */
async function alternarGravacao(): Promise<void> {
  if (gravador.gravando) {
    const video = await gravador.parar()
    if (!video) {
      avisar('Gravacao vazia')
      return
    }
    salvarArquivo(video, `captura-${carimbo()}.${gravador.extensao}`)
    avisar('Gravacao parada: escolha onde salvar')
    return
  }
  const elementoFonte = estado.fonte?.elemento
  const stream =
    elementoFonte instanceof HTMLVideoElement && elementoFonte.srcObject instanceof MediaStream
      ? elementoFonte.srcObject
      : null
  if (!stream) {
    avisar('Gravar (G) so funciona capturando a janela do AirPlay')
    return
  }
  gravador.iniciar(stream)
  avisar('Gravando a captura crua: aperte G para parar')
}

/** V: grava a demo, o video com as linhas do app por cima, para mandar aos amigos. */
async function alternarDemo(): Promise<void> {
  if (demo.gravando) {
    const video = await demo.parar()
    if (!video) {
      avisar('Demo vazia')
      return
    }
    salvarArquivo(video, `demo-${carimbo()}.${demo.extensao}`)
    avisar('Demo parada: escolha onde salvar')
    return
  }
  const fonte = estado.fonte
  if (!fonte?.pronta()) {
    avisar('Abra a janela do AirPlay antes de gravar a demo')
    return
  }
  if (!demo.iniciar(fonte.largura(), fonte.altura())) {
    avisar('Nao consegui gravar a demo')
    return
  }
  avisar('Gravando a demo: aperte V para parar')
}

const pipeline = new ClientePipeline((resultado) => {
  estado.mira = estabilizador.atualiza(resultado.mira, performance.now())
  if (resultado.origemMira) estado.origemLida = resultado.origemMira
  // Quadro com guia sem anel lido: nao ha contato. Sem guia, a mira e segurada por um instante
  // (estabilizador) e o ultimo contato vale junto com ela.
  if (resultado.mira) {
    estado.contato = resultado.contato
    estado.contatoEm = performance.now()
  } else if (performance.now() - estado.contatoEm > CONFIG.mira.seguraMs) {
    estado.contato = null
  }
  estado.mesaParada = resultado.mesaParada
  estado.msWorker = resultado.msWorker
  estado.tempos = resultado.tempos
  estado.msPipeline = resultado.msTotal
  if (resultado.deteccao) estado.deteccao = resultado.deteccao
  // Bolas rolando: a deteccao antiga nao vale mais. Girar a mira tambem conta como movimento,
  // mas ai a guia continua aparecendo e as bolas estao no mesmo lugar.
  if (!resultado.mesaParada && resultado.mira === null) estado.deteccao = null
})

// ---------- Fonte ----------

async function trocarFonte(abrir: () => Promise<FonteDeQuadros>): Promise<boolean> {
  try {
    const nova = await abrir()
    // A gravacao e da fonte antiga: salva antes de fechar o stream dela.
    if (gravador.gravando) await alternarGravacao()
    if (demo.gravando) await alternarDemo()
    estado.fonte?.fechar()
    estado.fonte = nova
    estado.branca = null
    estado.mira = null
    estabilizador.reinicia()
    mostrar(vazio, false)
    return true
  } catch (erro) {
    console.error(erro)
    avisar('Nao consegui abrir: clique em Atualizar e escolha a janela de novo')
    return false
  }
}

elemento('btn-arquivo', HTMLButtonElement).addEventListener('click', () => entradaArquivo.click())
entradaArquivo.addEventListener('change', () => {
  const arquivo = entradaArquivo.files?.[0]
  if (arquivo) void trocarFonte(() => abrirArquivo(arquivo, containerFontes))
  entradaArquivo.value = ''
})

async function atualizarJanelas(): Promise<void> {
  const janelas = await window.api.listarJanelas()
  const selecionada = listaJanelas.value
  listaJanelas.replaceChildren(new Option('Janela do AirPlay...', ''))
  for (const j of janelas) listaJanelas.add(new Option(j.nome, j.id))
  // Os ids mudam pouco; se a mesma janela continua aberta, mantem a selecao.
  if (janelas.some((j) => j.id === selecionada)) listaJanelas.value = selecionada
}

elemento('btn-atualizar-janelas', HTMLButtonElement).addEventListener('click', () => {
  void atualizarJanelas()
})
elemento('btn-usar-janela', HTMLButtonElement).addEventListener('click', () => {
  const id = listaJanelas.value
  const nome = listaJanelas.selectedOptions[0]?.text ?? 'Janela'
  if (id === '') return
  void trocarFonte(() => abrirJanela(id, nome, containerFontes)).then((ok) => {
    if (ok) estado.autoAte = performance.now() + JANELA_AUTO_MS
  })
})

// ---------- Calibracao ----------

async function atualizarCalibracoes(selecionar?: string): Promise<void> {
  const nomes = await window.api.listarCalibracoes()
  listaCalibracoes.replaceChildren(new Option('Sem calibracao', ''))
  for (const nome of nomes) listaCalibracoes.add(new Option(nome, nome))
  const alvo = selecionar ?? localStorage.getItem(CHAVE_ULTIMA_CALIBRACAO) ?? ''
  if (nomes.includes(alvo)) {
    listaCalibracoes.value = alvo
    await carregarCalibracao(alvo)
  }
}

async function carregarCalibracao(nome: string): Promise<void> {
  estado.calibracao = nome === '' ? null : await window.api.lerCalibracao(nome)
  if (estado.calibracao) localStorage.setItem(CHAVE_ULTIMA_CALIBRACAO, nome)
  estado.branca = null
}

listaCalibracoes.addEventListener('change', () => {
  void carregarCalibracao(listaCalibracoes.value)
})

function iniciarCalibracao(): void {
  if (!estado.fonte) return
  estado.modo = 'calibrando'
  estado.assistente = new AssistenteCalibracao()
  // Congela o video para clicar com calma.
  if (estado.fonte.elemento instanceof HTMLVideoElement) estado.fonte.elemento.pause()
  atualizarPainelCalibracao()
}

function encerrarCalibracao(): void {
  estado.modo = 'normal'
  estado.assistente = null
  mostrar(painelCalibracao, false)
}

function atualizarPainelCalibracao(): void {
  const assistente = estado.assistente
  mostrar(painelCalibracao, assistente !== null)
  if (!assistente) return
  instrucaoCalibracao.textContent = assistente.instrucao
  mostrar(blocoSalvar, assistente.concluido)
  if (assistente.concluido) nomeCalibracao.focus()
}

async function salvarCalibracao(): Promise<void> {
  const fonte = estado.fonte
  const assistente = estado.assistente
  const nome = nomeCalibracao.value.trim().toLowerCase()
  if (!fonte || !assistente) return
  if (!nomeDeCalibracaoValido(nome)) {
    instrucaoCalibracao.textContent = 'Nome invalido: use letras minusculas, numeros e hifen.'
    return
  }
  const calibracao = assistente.gerar(nome, fonte.largura(), fonte.altura())
  if (!calibracao) {
    instrucaoCalibracao.textContent = 'Calibracao invalida. Recomece com C.'
    return
  }
  await window.api.salvarCalibracao(calibracao)
  encerrarCalibracao()
  await atualizarCalibracoes(nome)
}

/**
 * Canvas so para ler pixels na calibracao automatica. Ler (getImageData) o canvas da tela faz o
 * Chromium tira-lo da GPU, e dai cada drawImage do video passa a custar ~12 ms de CPU.
 */
let leitor: OffscreenCanvasRenderingContext2D | null = null

/**
 * Lê os pixels RGBA de uma fonte (video/imagem) num OffscreenCanvas.
 * Reusa o mesmo canvas offscreen para não sair da GPU desnecessariamente.
 */
function lerFramePixels(fonte: FonteDeQuadros): ImagemRGBA {
  const elemento = fonte.elemento
  const largura = fonte.largura()
  const altura = fonte.altura()
  if (!leitor || leitor.canvas.width !== largura || leitor.canvas.height !== altura) {
    leitor = new OffscreenCanvas(largura, altura).getContext('2d', { willReadFrequently: true })
    if (leitor === null) throw new Error('OffscreenCanvas indisponível')
  }
  leitor.drawImage(elemento, 0, 0, largura, altura)
  const { data } = leitor.getImageData(0, 0, largura, altura)
  return { largura, altura, dados: data }
}

/** Acha a tela do jogo no quadro atual e encaixa nela a calibracao do modo treino. */
async function calibrarAutomatico(silencioso: boolean): Promise<boolean> {
  const fonte = estado.fonte
  if (!fonte?.pronta()) return false
  const largura = fonte.largura()
  const altura = fonte.altura()
  if (leitor?.canvas.width !== largura || leitor.canvas.height !== altura) {
    leitor = new OffscreenCanvas(largura, altura).getContext('2d', { willReadFrequently: true })
    if (leitor === null) return false
  }
  leitor.drawImage(fonte.elemento, 0, 0, largura, altura)
  const { data } = leitor.getImageData(0, 0, largura, altura)
  const telaJogo = achaTelaDoJogo({ largura, altura, dados: data }, TELA_TREINO.proporcao)
  if (!telaJogo) {
    if (!silencioso) avisar('Nao achei a tela do jogo: abra o modo treino e tente de novo (A)')
    return false
  }
  const calibracao = calibracaoNaTela(
    TELA_TREINO.calibracao,
    telaJogo,
    largura,
    altura,
    NOME_CALIBRACAO_AUTO,
  )
  await window.api.salvarCalibracao(calibracao)
  await atualizarCalibracoes(NOME_CALIBRACAO_AUTO)
  avisar('Calibrado automaticamente')
  return true
}

/** Os botoes de Previsao fazem o mesmo que as teclas. Sem foco no botao, o Espaco nao o aperta de novo. */
function tecla(key: string): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  window.dispatchEvent(new KeyboardEvent('keydown', { key }))
}
btnTabelas.addEventListener('click', () =>
  tecla(String((estado.tabelas % CONFIG.tabelasMaximo) + 1)),
)
btnTelefone.addEventListener('click', () => tecla('t'))
btnDebug.addEventListener('click', () => tecla('d'))
elemento('btn-atalhos', HTMLButtonElement).addEventListener('click', () => tecla('?'))
elemento('btn-fechar-atalhos', HTMLButtonElement).addEventListener('click', () =>
  mostrar(painelAtalhos, false),
)

elemento('btn-calibrar-auto', HTMLButtonElement).addEventListener('click', () => {
  estado.autoAte = 0
  void calibrarAutomatico(false)
})
btnCalibrar.addEventListener('click', iniciarCalibracao)
elemento('btn-salvar-calibracao', HTMLButtonElement).addEventListener('click', () => {
  void salvarCalibracao()
})
elemento('btn-cancelar-calibracao', HTMLButtonElement).addEventListener('click', encerrarCalibracao)

// ---------- Conta-gotas (calibracao de cor) ----------

function ativarContaGotas(): void {
  if (!estado.fonte) return
  estado.modo = 'calibrandoCor'
  estado.contaGotas = new ContaGotas()
  estado.contaGotas.ativar()
  if (estado.fonte.elemento instanceof HTMLVideoElement) estado.fonte.elemento.pause()
  atualizarPainelCor()
}

function desativarContaGotas(): void {
  estado.modo = 'normal'
  estado.contaGotas?.desativar()
  estado.contaGotas = null
  estado.corConfirmada = false
  amostraCor.classList.remove('confirmada')
  mostrar(painelCor, false)
}

function hsvParaRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let r: number
  let g: number
  let b: number
  if (h >= 0 && h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  }
}

function desenharAmostraCor(h: number, s: number, v: number): void {
  const ctx = canvasCor.getContext('2d')
  if (!ctx) return
  const { r, g, b } = hsvParaRgb(h, s, v)
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
  ctx.fillRect(0, 0, canvasCor.width, canvasCor.height)
}

function atualizarPainelCor(): void {
  const conta = estado.contaGotas
  mostrar(painelCor, conta !== null && conta.ativo)
  if (!conta) return
  const f = conta.estado.feltro
  const ehAutomatico = conta.estado.modoAutomatico
  mostrar(btnCorAuto, !ehAutomatico)
  btnCorMascara.textContent = conta.estado.mascaraVisivel ? 'Esconder mascara' : 'Mostrar mascara'
  if (f) {
    inputMatiz.value = String(Math.round(f.matiz))
    inputTolerancia.value = String(Math.round(f.tolerancia))
    inputSaturacao.value = String(f.saturacaoMinima)
    inputValor.value = String(f.valorMinimo)
    valorMatiz.textContent = String(Math.round(f.matiz))
    valorTolerancia.textContent = String(Math.round(f.tolerancia))
    valorSaturacao.textContent = String(f.saturacaoMinima)
    valorValor.textContent = String(f.valorMinimo)
    desenharAmostraCor(f.matiz, f.saturacaoMinima, f.valorMinimo)
    amostraCor.classList.toggle('confirmada', estado.corConfirmada)
  }
  const amostras = conta.estado.amostras
  const n = conta.estado.numCliques
  if (amostras.length > 0) {
    const totalUsados = amostras.reduce((s, a) => s + a.usados, 0)
    const totalPixels = amostras.reduce((s, a) => s + a.total, 0)
    const totalDescartados = amostras.reduce((s, a) => s + a.descartados, 0)
    statusCor.textContent = `${n} clique${n > 1 ? 's' : ''}: ${totalUsados}/${totalPixels} pixels, ${totalDescartados} descartados`
  } else {
    statusCor.textContent = 'Clique no feltro para amostrar a cor (regiao de 16x16 ao redor).'
  }
  if (estado.coberturaFeltro > 0) {
    statusCor.textContent += ` | cobertura da mesa: ${(estado.coberturaFeltro * 100).toFixed(0)}%`
  }
}

btnCalibrarCor.addEventListener('click', ativarContaGotas)
btnCorAuto.addEventListener('click', () => {
  estado.contaGotas?.usarEstimacaoAutomatica()
  atualizarPainelCor()
})
btnCorMascara.addEventListener('click', () => {
  estado.contaGotas?.alternarMascara()
  atualizarPainelCor()
})
btnCorFechar.addEventListener('click', desativarContaGotas)

btnCalibrarCorAuto.addEventListener('click', () => {
  if (!estado.fonte) return
  estado.modo = 'calibrandoCor'
  estado.contaGotas = new ContaGotas()
  estado.contaGotas.ativar()
  if (estado.fonte.elemento instanceof HTMLVideoElement) estado.fonte.elemento.pause()
  const amostra = estado.contaGotas.aplicarEstimativaAutomatica(lerFramePixels(estado.fonte))
  if (!amostra) {
    estado.contaGotas.desativar()
    estado.contaGotas = null
    estado.modo = 'normal'
    avisar('Nao achei o feltro: selecione a regiao a mao (M) ou verifique a iluminacao.')
    return
  }
  mostrar(painelCor, true)
  atualizarPainelCor()
  avisar('Cor da mesa detectada automaticamente. Confirme a cor e salve.')
})

btnCorAplicar.addEventListener('click', () => {
  const conta = estado.contaGotas
  if (!conta) return
  const f = conta.estado.feltro
  if (!f) {
    avisar('Nao ha cor de feltro para aplicar.')
    return
  }
  estado.corConfirmada = true
  amostraCor.classList.add('confirmada')
  atualizarPainelCor()
  avisar('Cor confirmada. Agora salve o perfil.')
})

btnCorLimpar.addEventListener('click', () => {
  const conta = estado.contaGotas
  if (!conta) return
  conta.limparSelecao()
  estado.corConfirmada = false
  amostraCor.classList.remove('confirmada')
  atualizarPainelCor()
  avisar('Cliques limpos. Clique no feltro novamente.')
})

btnCorSalvar.addEventListener('click', async () => {
  const conta = estado.contaGotas
  if (!conta) return
  if (!estado.corConfirmada) {
    avisar('Confirme a cor clicando em Aplicar cor antes de salvar.')
    return
  }
  const nome = nomeCalibracao.value.trim().toLowerCase()
  if (!nomeDeCalibracaoValido(nome)) {
    instrucaoCalibracao.textContent = 'Nome invalido: use letras minusculas, numeros e hifen.'
    return
  }
  const base = estado.calibracao
  if (!base) {
    avisar('Carregue uma calibracao de mesa primeiro antes de salvar o perfil de cor.')
    return
  }
  const feltro = conta.estado.feltro
  if (!feltro) {
    avisar('Nao ha cor de feltro para salvar.')
    return
  }
  const cobertura = estado.coberturaFeltro
  if (cobertura < 0.05 || cobertura > 0.95) {
    avisar(
      `Calibracao invalida: a mascara cobre ${(cobertura * 100).toFixed(0)}% da imagem. Ajuste H/S/V ou selecione outra regiao.`,
    )
    return
  }
  await window.api.salvarCalibracao({
    ...base,
    nome,
    feltro,
  })
  desativarContaGotas()
  await atualizarCalibracoes(nome)
  avisar('Perfil de cor salvo.')
})

function atualizarInputsCor(): void {
  const conta = estado.contaGotas
  if (!conta) return
  conta.setMatiz(Number(inputMatiz.value))
  conta.setTolerancia(Number(inputTolerancia.value))
  conta.setSaturacaoMinima(Number(inputSaturacao.value))
  conta.setValorMinimo(Number(inputValor.value))
  estado.corConfirmada = false
  amostraCor.classList.remove('confirmada')
  atualizarPainelCor()
}

inputMatiz.addEventListener('change', atualizarInputsCor)
inputTolerancia.addEventListener('change', atualizarInputsCor)
inputSaturacao.addEventListener('change', atualizarInputsCor)
inputValor.addEventListener('change', atualizarInputsCor)

// ---------- Mouse e teclado ----------

tela.addEventListener('mousemove', (evento) => {
  estado.mouse = pontoNoFrame(tela, evento.clientX, evento.clientY)
  estado.mouseEm = performance.now()
})
tela.addEventListener('mouseleave', () => {
  estado.mouse = null
})
tela.addEventListener('click', (evento) => {
  const p = pontoNoFrame(tela, evento.clientX, evento.clientY)
  if (!p) return
  if (estado.modo === 'calibrando' && estado.assistente) {
    estado.assistente.clicar(p)
    atualizarPainelCalibracao()
  } else if (estado.modo === 'calibrandoCor' && estado.contaGotas) {
    const conta = estado.contaGotas
    const fonte = estado.fonte
    if (conta && fonte) {
      const amostra = conta.clicar(p, lerFramePixels(fonte))
      if (amostra) atualizarPainelCor()
    }
  } else if (estado.modo === 'posicionandoBranca') {
    estado.branca = p
    estado.modo = 'normal'
  }
})

window.addEventListener('keydown', (evento) => {
  if (evento.target instanceof HTMLInputElement) {
    if (evento.key === 'Enter') void salvarCalibracao()
    if (evento.key === 'Escape') encerrarCalibracao()
    return
  }
  const atalhosAbertos = !painelAtalhos.classList.contains('oculto')
  if (evento.key === '?') {
    mostrar(painelAtalhos, !atalhosAbertos)
    return
  }
  if (atalhosAbertos && evento.key === 'Escape') {
    mostrar(painelAtalhos, false)
    return
  }
  switch (evento.key) {
    case '1':
    case '2':
    case '3':
      estado.tabelas = Math.min(Number(evento.key), CONFIG.tabelasMaximo)
      break
    case 'b':
    case 'B':
      if (estado.calibracao) estado.modo = 'posicionandoBranca'
      break
    case 'a':
    case 'A':
      estado.autoAte = 0
      void calibrarAutomatico(false)
      break
    case 'c':
    case 'C':
      iniciarCalibracao()
      break
    case 'm':
    case 'M':
      ativarContaGotas()
      break
    case 'd':
    case 'D':
      estado.debug = !estado.debug
      break
    case 'g':
    case 'G':
      void alternarGravacao()
      break
    case 't':
    case 'T':
      estado.telefone = !estado.telefone
      avisar(estado.telefone ? 'Telefone ligado' : 'Telefone desligado')
      break
    case 'v':
    case 'V':
      void alternarDemo()
      break
    case 'Backspace':
      if (estado.modo === 'calibrando') {
        estado.assistente?.desfazer()
        atualizarPainelCalibracao()
      } else if (estado.modo === 'calibrandoCor' && estado.contaGotas) {
        estado.contaGotas.desfazerUltima()
        estado.corConfirmada = false
        amostraCor.classList.remove('confirmada')
        atualizarPainelCor()
      }
      break
    case 'Escape':
      if (estado.modo === 'calibrando') encerrarCalibracao()
      else if (estado.modo === 'calibrandoCor') desativarContaGotas()
      else estado.branca = null
      estado.modo = 'normal'
      break
    case ' ':
      estado.fonte?.alternarPausa()
      evento.preventDefault()
      break
    case 'F11':
      if (document.fullscreenElement) void document.exitFullscreen()
      else void document.documentElement.requestFullscreen()
      evento.preventDefault()
      break
  }
})

// ---------- Laco de desenho ----------

let quadrosNoSegundo = 0
let inicioSegundo = performance.now()

/** So mexe no DOM quando o texto muda: o status e atualizado a cada quadro. */
function trocaTexto(el: HTMLElement, texto: string): void {
  if (el.textContent !== texto) el.textContent = texto
}

function atualizarStatus(agora: number): void {
  quadrosNoSegundo++
  if (agora - inicioSegundo >= 1000) {
    const resumo = `${quadrosNoSegundo} fps · ${estado.msPipeline.toFixed(0)} ms`
    const t = estado.tempos
    const resolucao = estado.fonte ? `${estado.fonte.largura()}x${estado.fonte.altura()} · ` : ''
    trocaTexto(
      statusFps,
      estado.debug
        ? `${resolucao}${resumo} (bitmap ${t.bitmap.toFixed(0)}, leitura ${t.leitura.toFixed(0)}, mira ${t.mira.toFixed(0)}, bolas ${t.bolas.toFixed(0)})`
        : resumo,
    )
    quadrosNoSegundo = 0
    inicioSegundo = agora
  }
  const mira =
    estado.origemMira === 'guia'
      ? 'mira do jogo'
      : estado.origemMira === 'taco'
        ? 'mira do taco'
        : estado.origemMira === 'mouse'
          ? 'mira no mouse'
          : 'sem mira'
  trocaTexto(statusTabelas, mira)
  trocaTexto(btnTabelas, `${estado.tabelas} ${estado.tabelas === 1 ? 'tabela' : 'tabelas'}`)
  btnTelefone.classList.toggle('ativo', estado.telefone)
  btnTelefone.setAttribute('aria-pressed', String(estado.telefone))
  btnDebug.classList.toggle('ativo', estado.debug)
  btnDebug.setAttribute('aria-pressed', String(estado.debug))
  const gravando = gravador.gravando || demo.gravando
  mostrar(statusGravacao, gravando)
  if (gravando) {
    trocaTexto(
      statusGravacao,
      gravador.gravando && demo.gravando ? 'REC' : demo.gravando ? 'REC demo' : 'REC captura',
    )
  }

  // Girar a mira mexe na imagem, mas nao e bola rolando.
  const mirando = estado.origemMira === 'guia' || estado.origemMira === 'taco'
  const texto = !estado.fonte
    ? 'Sem fonte'
    : estado.modo === 'calibrando'
      ? 'Calibrando'
      : estado.modo === 'posicionandoBranca'
        ? 'Clique na branca'
        : !estado.calibracao
          ? 'Sem calibracao'
          : estado.mesaParada
            ? 'Mesa parada'
            : mirando
              ? 'Mirando'
              : 'Mesa em movimento'
  const aviso = estado.aviso && agora < estado.aviso.ate ? estado.aviso.texto : null
  statusMesa.textContent = aviso ?? texto
  const calma = estado.mesaParada || mirando
  statusMesa.classList.toggle('parada', calma && estado.calibracao !== null)
  statusMesa.classList.toggle('movendo', !calma && estado.calibracao !== null)
  btnCalibrar.classList.toggle('ativo', estado.modo === 'calibrando')
}

/**
 * Mouse parado nao e mira: ao vivo o jogo e no celular e o ponteiro esquecido em cima da mesa
 * desenhava uma linha sem sentido sempre que a guia sumia (teste4).
 */
const MOUSE_ATIVO_MS = 2000

/** Direcao da mira: a guia do jogo quando ela aparece; senao, o mouse se ele estiver em uso. */
function direcaoDaMira(branca: Vetor, mesa: MesaEmPixels): Vetor | null {
  if (estado.mira) {
    estado.origemMira = estado.origemLida ?? 'guia'
    return estado.mira
  }
  const mouseAtivo = performance.now() - estado.mouseEm < MOUSE_ATIVO_MS
  const direcao = estado.mouse && mouseAtivo ? subtrai(estado.mouse, branca) : null
  if (direcao && comprimento(direcao) >= mesa.raio) {
    estado.origemMira = 'mouse'
    return direcao
  }
  return null
}

function desenharPrevisao(mesa: MesaEmPixels): void {
  estado.origemMira = null
  const branca = estado.branca ?? estado.deteccao?.branca ?? null
  if (!branca || estado.modo !== 'normal') return
  const direcao = direcaoDaMira(branca, mesa)
  if (!direcao) return
  // As outras bolas detectadas sao obstaculos.
  const obstaculos = (estado.deteccao?.bolas ?? []).filter(
    (b) => Math.hypot(b.x - branca.x, b.y - branca.y) > mesa.raio,
  )
  const contato = estado.origemMira === 'guia' ? estado.contato : null
  const resultado = calculaMira(mesa, branca, direcao, obstaculos, {
    tabelas: estado.tabelas,
    tabelasAlvo: CONFIG.tabelasAlvo,
    ...(contato ? { contatoDoJogo: contato } : {}),
  })
  desenharMira(ctx, mesa, branca, resultado)
  if (!estado.telefone) return
  const telefone = calculaTelefone(mesa, resultado, obstaculos, {
    tabelas: CONFIG.telefone.tabelas,
    direcaoDoJogo: contato !== null,
  })
  if (telefone) desenharTelefone(ctx, mesa, telefone)
}

/**
 * Desenha o overlay do conta-gotas: máscara de segmento do feltro, retângulo de seleção
 * e lupa acompanhando o cursor. Só é chamado no modo 'calibrandoCor'.
 */
function desenharContaGotas(
  ctx: CanvasRenderingContext2D,
  conta: ContaGotas,
  largura: number,
  altura: number,
): void {
  const e = conta.estado
  const fonte = estado.fonte
  if (!fonte) return
  const frame = lerFramePixels(fonte)

  // Cobertura de feltro: fração da imagem classificada como feltro (feedback de validacao).
  if (e.feltro) {
    estado.coberturaFeltro = conta.coberturaFeltro(frame, e.feltro)
  }

  // Máscara de segmento do feltro (1 = feltro, verde translúcido).
  if (e.mascaraVisivel && e.feltro) {
    const mascara = conta.mascara(frame, e.feltro)
    const id = ctx.createImageData(mascara.largura, mascara.altura)
    const dados = id.data
    const m = mascara.dados
    for (let i = 0; i < m.length; i++) {
      const base = i * 4
      if (m[i] === 1) {
        dados[base] = 61
        dados[base + 1] = 220
        dados[base + 2] = 151
        dados[base + 3] = 60
      } else {
        dados[base] = 0
        dados[base + 1] = 0
        dados[base + 2] = 0
        dados[base + 3] = 0
      }
    }
    ctx.save()
    ctx.putImageData(id, 0, 0)
    ctx.restore()
  }

  // Retângulo de seleção da região amostrada.
  const regiao = e.regiao
  if (regiao) {
    ctx.save()
    ctx.strokeStyle = '#3ddc97'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.strokeRect(regiao.x0, regiao.y0, regiao.x1 - regiao.x0, regiao.y1 - regiao.y0)
    ctx.setLineDash([])
    ctx.restore()
  }

  // Lupa acompanhando o cursor (zoom 4x).
  const mouse = estado.mouse
  if (mouse) {
    const tamanhoLupa = 120
    const zoom = 4
    const raioAmostra = tamanhoLupa / (2 * zoom)
    const sx = Math.max(0, Math.min(largura - raioAmostra * 2, mouse.x - raioAmostra))
    const sy = Math.max(0, Math.min(altura - raioAmostra * 2, mouse.y - raioAmostra))
    const dx = mouse.x - tamanhoLupa / 2
    const dy = mouse.y - tamanhoLupa / 2

    ctx.save()
    ctx.beginPath()
    ctx.arc(mouse.x, mouse.y, tamanhoLupa / 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(
      fonte.elemento,
      sx,
      sy,
      raioAmostra * 2,
      raioAmostra * 2,
      dx,
      dy,
      tamanhoLupa,
      tamanhoLupa,
    )
    ctx.strokeStyle = '#3ddc97'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.restore()

    // Centro (crosshair).
    ctx.save()
    ctx.strokeStyle = '#3ddc97'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(mouse.x - 6, mouse.y)
    ctx.lineTo(mouse.x + 6, mouse.y)
    ctx.moveTo(mouse.x, mouse.y - 6)
    ctx.lineTo(mouse.x, mouse.y + 6)
    ctx.stroke()
    ctx.restore()
  }
}

function quadro(agora: number): void {
  requestAnimationFrame(quadro)
  atualizarStatus(agora)

  const fonte = estado.fonte
  if (!fonte?.pronta()) {
    ctx.clearRect(0, 0, tela.width, tela.height)
    return
  }
  const largura = fonte.largura()
  const altura = fonte.altura()
  if (tela.width !== largura || tela.height !== altura) {
    tela.width = largura
    tela.height = altura
  }
  // O video aparece por baixo (camada propria); aqui so o desenho do quadro anterior sai.
  ctx.clearRect(0, 0, largura, altura)
  try {
    desenharQuadro(agora, fonte, largura, altura)
  } finally {
    demo.compoe(fonte.elemento, tela)
  }
}

function desenharQuadro(
  agora: number,
  fonte: FonteDeQuadros,
  largura: number,
  altura: number,
): void {
  if (estado.autoAte > 0 && estado.modo === 'normal' && agora >= estado.proximaTentativaAuto) {
    if (agora > estado.autoAte) {
      estado.autoAte = 0
      avisar('Nao achei a tela do jogo: abra o modo treino e aperte A')
    } else {
      estado.proximaTentativaAuto = agora + 500
      void calibrarAutomatico(true).then((ok) => {
        if (ok) estado.autoAte = 0
      })
    }
  }

  const mesa = estado.calibracao ? mesaEmPixels(estado.calibracao, largura, altura) : null
  const conta = estado.contaGotas
  const feltro =
    conta && !conta.estado.modoAutomatico ? (conta.estado.feltro ?? undefined) : undefined
  const parametros = estado.calibracao
    ? parametrosAnalise(estado.calibracao, largura, altura, feltro)
    : null
  pipeline.enviar(fonte.elemento, largura, altura, parametros)

  if (estado.modo === 'calibrando' && estado.assistente) {
    desenharPontosCalibracao(ctx, estado.assistente.pontosMarcados, largura)
    return
  }
  if (estado.modo === 'calibrandoCor' && conta) {
    desenharContaGotas(ctx, conta, largura, altura)
    return
  }
  if (!mesa) return
  if (estado.debug) {
    desenharMesa(ctx, mesa)
    if (estado.deteccao) desenharBolasDetectadas(ctx, estado.deteccao, mesa.raio)
  }
  desenharPrevisao(mesa)
}

void atualizarCalibracoes()
void atualizarJanelas()
requestAnimationFrame(quadro)
