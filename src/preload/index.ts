import { contextBridge, ipcRenderer } from 'electron'
import { CANAIS, type ApiMira } from '../shared/ipc'

const api: ApiMira = {
  listarJanelas: () => ipcRenderer.invoke(CANAIS.listarJanelas),
  escolherJanela: (id) => ipcRenderer.invoke(CANAIS.escolherJanela, id),
  salvarCalibracao: (calibracao) => ipcRenderer.invoke(CANAIS.salvarCalibracao, calibracao),
  lerCalibracao: (nome) => ipcRenderer.invoke(CANAIS.lerCalibracao, nome),
  listarCalibracoes: () => ipcRenderer.invoke(CANAIS.listarCalibracoes),
}

contextBridge.exposeInMainWorld('api', api)
