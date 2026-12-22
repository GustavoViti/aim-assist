/*
 * Gera tests/fixtures/<pasta>/gabarito-bolas.json a partir da deteccao atual.
 *
 *   npx tsx tools/gerar-gabarito-bolas.ts tests/fixtures/treino
 *
 * SO rode depois de conferir no olho o resultado de tools/depurar-bolas.ts em todas as fixtures:
 * o gabarito vira a referencia dos testes de regressao da deteccao.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validaCalibracao } from '../src/nucleo/calibracao'
import { paraFrame, prepararAnalise } from '../src/nucleo/deteccao/analise'
import { detectaBolas } from '../src/nucleo/deteccao/bolas'
import { lerImagem } from './imagens'

const pasta = process.argv[2]
if (!pasta) throw new Error('uso: tsx tools/gerar-gabarito-bolas.ts <pasta-de-fixtures>')
const calibracao = validaCalibracao(
  JSON.parse(readFileSync(join(pasta, 'calibracao.json'), 'utf8')),
)
if (!calibracao) throw new Error('calibracao.json invalido')

const arredonda = (v: number): number => Math.round(v * 10) / 10
const gabarito: Record<string, { branca: [number, number] | null; bolas: [number, number][] }> = {}

for (const arquivo of readdirSync(pasta)
  .filter((a) => /\.jpe?g$|\.png$/i.test(a))
  .sort()) {
  const analise = prepararAnalise(lerImagem(join(pasta, arquivo)), calibracao)
  const resultado = detectaBolas(analise.imagem, analise.opcoesBolas)
  const emFrame = resultado.bolas.map((b) => paraFrame(b.centro, analise))
  const branca = resultado.branca === null ? null : emFrame[resultado.branca]
  gabarito[arquivo] = {
    branca: branca ? [arredonda(branca.x), arredonda(branca.y)] : null,
    bolas: emFrame.map((p) => [arredonda(p.x), arredonda(p.y)]),
  }
  console.log(`${arquivo}: ${resultado.bolas.length} bolas, branca ${branca ? 'sim' : 'nao'}`)
}

writeFileSync(join(pasta, 'gabarito-bolas.json'), JSON.stringify(gabarito, null, 1) + '\n')
