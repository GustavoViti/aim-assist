import type { CalibracaoNormalizada } from '../nucleo/calibracao'

export const CANAIS = {
  listarJanelas: 'mira:listar-janelas',
  escolherJanela: 'mira:escolher-janela',
  salvarCalibracao: 'mira:salvar-calibracao',
  lerCalibracao: 'mira:ler-calibracao',
  listarCalibracoes: 'mira:listar-calibracoes',
  excluirCalibracao: 'mira:excluir-calibracao',
  renomearCalibracao: 'mira:renomear-calibracao',
} as const

export interface JanelaInfo {
  readonly id: string
  readonly nome: string
}

/** Tudo que o renderer pode pedir ao main. Nada alem disto passa pelo preload. */
export interface ApiMira {
  listarJanelas(): Promise<JanelaInfo[]>
  /** Marca qual janela o proximo getDisplayMedia pode capturar. */
  escolherJanela(id: string): Promise<void>
  salvarCalibracao(calibracao: CalibracaoNormalizada): Promise<void>
  lerCalibracao(nome: string): Promise<CalibracaoNormalizada | null>
  listarCalibracoes(): Promise<string[]>
  excluirCalibracao(nome: string): Promise<boolean>
  renomearCalibracao(de: string, para: string): Promise<boolean>
}
