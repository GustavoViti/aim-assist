import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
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
}
