import { contextBridge, ipcRenderer } from 'electron'
import { CANAIS, type ApiMira } from '../shared/ipc'

const api: ApiMira = {
  listarJanelas: () => ipcRenderer.invoke(CANAIS.listarJanelas),
  escolherJanela: (id) => ipcRenderer.invoke(CANAIS.escolherJanela, id),
  salvarCalibracao: (calibracao) => ipcRenderer.invoke(CANAIS.salvarCalibracao, calibracao),
  lerCalibracao: (nome) => ipcRenderer.invoke(CANAIS.lerCalibracao, nome),
  listarCalibracoes: () => ipcRenderer.invoke(CANAIS.listarCalibracoes),
  excluirCalibracao: (nome) => ipcRenderer.invoke(CANAIS.excluirCalibracao, nome),
  renomearCalibracao: (de, para) => ipcRenderer.invoke(CANAIS.renomearCalibracao, de, para),
}

contextBridge.exposeInMainWorld('api', api)
