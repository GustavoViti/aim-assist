/*
 * Roda a deteccao de bolas em frames e salva imagens com o resultado desenhado.
 *
 *   npx tsx tools/depurar-bolas.ts <calibracao.json> <saida/> <frame1.png|jpg> [frame2 ...]
 *
 * A calibracao e o mesmo JSON que o app salva. O frame e recortado e reduzido do mesmo jeito que
 * o app faz, e a deteccao roda no nucleo.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { validaCalibracao } from '../src/nucleo/calibracao'
import { prepararAnalise } from '../src/nucleo/deteccao/analise'
import { detectaBolas } from '../src/nucleo/deteccao/bolas'
import { circulo, lerImagem, salvarPng } from './imagens'

const [arquivoCalibracao, pastaSaida, ...frames] = process.argv.slice(2)
if (!arquivoCalibracao || !pastaSaida || frames.length === 0) {
  console.error('uso: tsx tools/depurar-bolas.ts <calibracao.json> <saida/> <frames...>')
  process.exit(1)
}
const calibracao = validaCalibracao(JSON.parse(readFileSync(arquivoCalibracao, 'utf8')))
if (!calibracao) throw new Error('Calibracao invalida')
mkdirSync(pastaSaida, { recursive: true })

for (const caminho of frames) {
  const frame = lerImagem(caminho)
  const inicio = performance.now()
  const analise = prepararAnalise(frame, calibracao)
  const resultado = detectaBolas(analise.imagem, analise.opcoesBolas)
  const ms = performance.now() - inicio

  const raio = analise.opcoesBolas.raio
  for (const zona of analise.opcoesBolas.zonasExcluidas) {
    circulo(analise.imagem, zona.centro.x, zona.centro.y, zona.raio, [255, 0, 255])
  }
  resultado.bolas.forEach((b, i) => {
    const cor: [number, number, number] = i === resultado.branca ? [255, 40, 40] : [40, 255, 40]
    circulo(analise.imagem, b.centro.x, b.centro.y, raio, cor)
  })
  const saida = join(pastaSaida, basename(caminho).replace(/\.\w+$/, '-bolas.png'))
  salvarPng(saida, analise.imagem)

  const branca = resultado.branca === null ? 'nenhuma' : `#${resultado.branca}`
  console.log(
    `${basename(caminho)}: ${resultado.bolas.length} bolas, branca ${branca}, raio medido ${resultado.raioMedido?.toFixed(2) ?? '-'}, feltro ${resultado.feltro.matiz.toFixed(0)} graus, ${ms.toFixed(0)} ms (imagem ${analise.imagem.largura}x${analise.imagem.altura}, raio ${raio.toFixed(1)})`,
  )
}
