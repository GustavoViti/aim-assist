import {
  mesaEmPixels,
  nomeDeCalibracaoValido,
  type CalibracaoNormalizada,
  type MesaEmPixels,
} from '../nucleo/calibracao'
import { CONFIG } from '../nucleo/config'
import { comprimento, subtrai, type Vetor } from '../nucleo/fisica/geometria'
import { calculaMira } from '../nucleo/fisica/trajetoria'
import { AssistenteCalibracao } from './calibracao/assistente'
import { abrirArquivo, abrirJanela, type FonteDeQuadros } from './captura/fontes'
import {
  desenharBolasDetectadas,
  desenharMesa,
  desenharMira,
  desenharPontosCalibracao,
} from './desenho/desenho'
import { parametrosAnalise } from '../nucleo/deteccao/analise'
import { ClientePipeline, type Deteccao } from './pipeline/cliente'
import { pontoNoFrame } from './tela/coordenadas'
import { elemento, mostrar } from './tela/dom'

const CHAVE_ULTIMA_CALIBRACAO = 'mira.ultimaCalibracao'

const tela = elemento('tela', HTMLCanvasElement)
const vazio = elemento('vazio', HTMLParagraphElement)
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

const contexto = tela.getContext('2d', { alpha: false })
if (contexto === null) throw new Error('Canvas 2D indisponivel')
const ctx = contexto

type Modo = 'normal' | 'calibrando' | 'posicionandoBranca'

const estado = {
  fonte: null as FonteDeQuadros | null,
  calibracao: null as CalibracaoNormalizada | null,
  modo: 'normal' as Modo,
  assistente: null as AssistenteCalibracao | null,
  /** Branca posicionada a mao (tecla B). Tem prioridade sobre a detectada; Esc limpa. */
  branca: null as Vetor | null,
  deteccao: null as Deteccao | null,
  mouse: null as Vetor | null,
  tabelas: CONFIG.tabelasPadrao as number,
  debug: false,
  mesaParada: false,
  msWorker: 0,
  msPipeline: 0,
}

const pipeline = new ClientePipeline((resultado) => {
  estado.mesaParada = resultado.mesaParada
  estado.msWorker = resultado.msWorker
  estado.msPipeline = resultado.msTotal
  if (resultado.deteccao) estado.deteccao = resultado.deteccao
  // Bolas rolando: a deteccao antiga nao vale mais.
  if (!resultado.mesaParada) estado.deteccao = null
})

// ---------- Fonte ----------

async function trocarFonte(abrir: () => Promise<FonteDeQuadros>): Promise<void> {
  try {
    const nova = await abrir()
    estado.fonte?.fechar()
    estado.fonte = nova
    estado.branca = null
    mostrar(vazio, false)
  } catch (erro) {
    console.error(erro)
    statusMesa.textContent = 'Falha ao abrir a fonte'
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
  if (id !== '') void trocarFonte(() => abrirJanela(id, nome, containerFontes))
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

btnCalibrar.addEventListener('click', iniciarCalibracao)
elemento('btn-salvar-calibracao', HTMLButtonElement).addEventListener('click', () => {
  void salvarCalibracao()
})
elemento('btn-cancelar-calibracao', HTMLButtonElement).addEventListener('click', encerrarCalibracao)

// ---------- Mouse e teclado ----------

tela.addEventListener('mousemove', (evento) => {
  estado.mouse = pontoNoFrame(tela, evento.clientX, evento.clientY)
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
    case 'c':
    case 'C':
      iniciarCalibracao()
      break
    case 'd':
    case 'D':
      estado.debug = !estado.debug
      break
    case 'Backspace':
      if (estado.modo === 'calibrando') {
        estado.assistente?.desfazer()
        atualizarPainelCalibracao()
      }
      break
    case 'Escape':
      if (estado.modo === 'calibrando') encerrarCalibracao()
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

function atualizarStatus(agora: number): void {
  quadrosNoSegundo++
  if (agora - inicioSegundo >= 1000) {
    statusFps.textContent = `${quadrosNoSegundo} fps | worker ${estado.msWorker.toFixed(1)} ms | total ${estado.msPipeline.toFixed(1)} ms`
    quadrosNoSegundo = 0
    inicioSegundo = agora
  }
  statusTabelas.textContent = `${estado.tabelas} ${estado.tabelas === 1 ? 'tabela' : 'tabelas'}`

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
            : 'Mesa em movimento'
  statusMesa.textContent = texto
  statusMesa.classList.toggle('parada', estado.mesaParada && estado.calibracao !== null)
  statusMesa.classList.toggle('movendo', !estado.mesaParada && estado.calibracao !== null)
  btnCalibrar.classList.toggle('ativo', estado.modo === 'calibrando')
}

function desenharPrevisao(mesa: MesaEmPixels): void {
  const { mouse } = estado
  const branca = estado.branca ?? estado.deteccao?.branca ?? null
  if (!branca || !mouse || estado.modo !== 'normal') return
  const direcao = subtrai(mouse, branca)
  if (comprimento(direcao) < mesa.raio) return
  // As outras bolas detectadas sao obstaculos. A direcao da mira ainda segue o mouse: ler a
  // linha-guia do jogo e a F5.
  const obstaculos = (estado.deteccao?.bolas ?? []).filter(
    (b) => Math.hypot(b.x - branca.x, b.y - branca.y) > mesa.raio,
  )
  const resultado = calculaMira(mesa, branca, direcao, obstaculos, {
    tabelas: estado.tabelas,
    tabelasAlvo: CONFIG.tabelasAlvo,
  })
  desenharMira(ctx, mesa, branca, resultado)
}

function quadro(agora: number): void {
  requestAnimationFrame(quadro)
  atualizarStatus(agora)

  const fonte = estado.fonte
  if (!fonte?.pronta()) return
  const largura = fonte.largura()
  const altura = fonte.altura()
  if (tela.width !== largura || tela.height !== altura) {
    tela.width = largura
    tela.height = altura
  }
  ctx.drawImage(fonte.elemento, 0, 0, largura, altura)

  const mesa = estado.calibracao ? mesaEmPixels(estado.calibracao, largura, altura) : null
  const parametros = estado.calibracao
    ? parametrosAnalise(estado.calibracao, largura, altura)
    : null
  pipeline.enviar(fonte.elemento, largura, altura, parametros)

  if (estado.modo === 'calibrando' && estado.assistente) {
    desenharPontosCalibracao(ctx, estado.assistente.pontosMarcados, largura)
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
