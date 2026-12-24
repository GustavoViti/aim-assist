import { access, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  nomeDeCalibracaoValido,
  validaCalibracao,
  type CalibracaoNormalizada,
} from '../nucleo/calibracao'

/**
 * Guarda as calibracoes em <userData>/calibracoes/<nome>.json. O nome passa por uma regex que so
 * aceita [a-z0-9-], entao nao ha como escapar da pasta.
 */
export class RepositorioCalibracoes {
  constructor(private readonly pasta: string) {}

  private caminho(nome: string): string {
    return join(this.pasta, `${nome}.json`)
  }

  async salvar(dado: unknown): Promise<void> {
    const calibracao = validaCalibracao(dado)
    if (calibracao === null) throw new Error('Calibracao invalida')
    await mkdir(this.pasta, { recursive: true })
    await writeFile(this.caminho(calibracao.nome), JSON.stringify(calibracao, null, 2), 'utf8')
  }

  async ler(nome: unknown): Promise<CalibracaoNormalizada | null> {
    if (!nomeDeCalibracaoValido(nome)) return null
    try {
      const texto = await readFile(this.caminho(nome), 'utf8')
      return validaCalibracao(JSON.parse(texto))
    } catch {
      return null
    }
  }

  async listar(): Promise<string[]> {
    try {
      const arquivos = await readdir(this.pasta)
      return arquivos
        .filter((a) => a.endsWith('.json'))
        .map((a) => a.slice(0, -'.json'.length))
        .filter(nomeDeCalibracaoValido)
        .sort()
    } catch {
      return []
    }
  }

  async excluir(nome: string): Promise<boolean> {
    if (!nomeDeCalibracaoValido(nome)) return false
    try {
      await unlink(this.caminho(nome))
      return true
    } catch {
      return false
    }
  }

  async renomear(de: string, para: string): Promise<boolean> {
    if (!nomeDeCalibracaoValido(de) || !nomeDeCalibracaoValido(para)) return false
    if (de === para) return true
    const origem = this.caminho(de)
    const destino = this.caminho(para)
    try {
      // Garante que o destino nao existe para nao sobrescrever outro perfil.
      await access(destino)
      return false
    } catch {
      // destino nao existe: prossegue com a renomeacao
    }
    try {
      await rename(origem, destino)
      return true
    } catch {
      return false
    }
  }
}
