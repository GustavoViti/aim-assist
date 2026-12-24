import { join, normalize, relative, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  net,
  protocol,
  session,
  type IpcMainInvokeEvent,
} from 'electron'
import { CANAIS, type JanelaInfo } from '../shared/ipc'
import { RepositorioCalibracoes } from './calibracoes'

/**
 * O renderer de producao e servido por um protocolo proprio (app://mira/...) em vez de file://.
 * Isso da uma origem de verdade para a CSP e permite Web Workers de modulo.
 */
const ESQUEMA = 'app'
const HOST = 'mira'
const URL_DEV = process.env['ELECTRON_RENDERER_URL']

protocol.registerSchemesAsPrivileged([
  { scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

let janelaPrincipal: BrowserWindow | null = null
/** Janelas da ultima listagem: id -> nome. So uma janela listada pode ser escolhida. */
let fontesListadas = new Map<string, string>()
let fonteEscolhida: { id: string; nome: string } | null = null

function origemConfiavel(evento: IpcMainInvokeEvent): boolean {
  const url = evento.senderFrame?.url ?? ''
  if (URL_DEV !== undefined && url.startsWith(URL_DEV)) return true
  return url.startsWith(`${ESQUEMA}://${HOST}/`)
}

function protegido<A extends unknown[], R>(
  tratador: (...args: A) => Promise<R> | R,
): (evento: IpcMainInvokeEvent, ...args: A) => Promise<R> {
  return async (evento, ...args) => {
    if (!origemConfiavel(evento)) throw new Error('Origem nao autorizada')
    return tratador(...args)
  }
}

function registrarProtocolo(): void {
  const pastaRenderer = join(__dirname, '../renderer')
  protocol.handle(ESQUEMA, (pedido) => {
    const url = new URL(pedido.url)
    if (url.host !== HOST) return new Response('Nao encontrado', { status: 404 })
    const caminho = normalize(join(pastaRenderer, decodeURIComponent(url.pathname)))
    const rel = relative(pastaRenderer, caminho)
    if (rel.startsWith('..') || isAbsolute(rel)) return new Response('Proibido', { status: 403 })
    return net.fetch(pathToFileURL(caminho).toString())
  })
}

function registrarIpc(): void {
  const calibracoes = new RepositorioCalibracoes(join(app.getPath('userData'), 'calibracoes'))

  ipcMain.handle(
    CANAIS.listarJanelas,
    protegido(async (): Promise<JanelaInfo[]> => {
      const fontes = await desktopCapturer.getSources({
        types: ['window'],
        thumbnailSize: { width: 0, height: 0 },
      })
      fontesListadas = new Map(fontes.map((f) => [f.id, f.name]))
      return fontes.filter((f) => f.name.trim() !== '').map((f) => ({ id: f.id, nome: f.name }))
    }),
  )

  ipcMain.handle(
    CANAIS.escolherJanela,
    protegido((id: unknown) => {
      const nome = typeof id === 'string' ? fontesListadas.get(id) : undefined
      if (typeof id !== 'string' || nome === undefined) throw new Error('Janela desconhecida')
      fonteEscolhida = { id, nome }
    }),
  )

  ipcMain.handle(
    CANAIS.salvarCalibracao,
    protegido((dado: unknown) => calibracoes.salvar(dado)),
  )
  ipcMain.handle(
    CANAIS.lerCalibracao,
    protegido((nome: unknown) => calibracoes.ler(nome)),
  )
  ipcMain.handle(
    CANAIS.listarCalibracoes,
    protegido(() => calibracoes.listar()),
  )
  ipcMain.handle(
    CANAIS.excluirCalibracao,
    protegido((nome: unknown) => calibracoes.excluir(typeof nome === 'string' ? nome : '')),
  )
  ipcMain.handle(
    CANAIS.renomearCalibracao,
    protegido((de: unknown, para: unknown) =>
      calibracoes.renomear(typeof de === 'string' ? de : '', typeof para === 'string' ? para : ''),
    ),
  )
}

function configurarSessao(): void {
  const s = session.defaultSession

  // Captura de tela: so a janela que o usuario escolheu na lista, nunca a tela inteira.
  s.setDisplayMediaRequestHandler((_pedido, responderUmaVez) => {
    // O callback so pode ser chamado uma vez: responder({}) dentro do then e de novo no catch
    // derrubava a captura com "One-time callback was called more than once".
    let respondido = false
    const responder = (resposta: Parameters<typeof responderUmaVez>[0]): void => {
      if (respondido) return
      respondido = true
      responderUmaVez(resposta)
    }
    const escolhida = fonteEscolhida
    if (escolhida === null) {
      responder({})
      return
    }
    desktopCapturer
      .getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
      .then((fontes) => {
        // Se o receptor foi reaberto, o id muda: procura pelo mesmo nome de janela.
        const fonte =
          fontes.find((f) => f.id === escolhida.id) ?? fontes.find((f) => f.name === escolhida.nome)
        responder(fonte ? { video: fonte } : {})
      })
      .catch(() => responder({}))
  })

  const permitidas = new Set(['media', 'display-capture', 'fullscreen'])
  s.setPermissionRequestHandler((_wc, permissao, responder) => responder(permitidas.has(permissao)))
}

function criarJanela(): void {
  janelaPrincipal = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 800,
    minHeight: 500,
    backgroundColor: '#0d1110',
    title: 'Assistente de Mira',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  const wc = janelaPrincipal.webContents
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', (evento) => evento.preventDefault())

  if (URL_DEV !== undefined) {
    void janelaPrincipal.loadURL(URL_DEV)
  } else {
    void janelaPrincipal.loadURL(`${ESQUEMA}://${HOST}/index.html`)
  }

  janelaPrincipal.on('closed', () => {
    janelaPrincipal = null
  })
}

void app.whenReady().then(() => {
  registrarProtocolo()
  registrarIpc()
  configurarSessao()
  criarJanela()
})

app.on('window-all-closed', () => app.quit())
