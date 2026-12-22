/*
 * Roda a deteccao da mira (guia do jogo) em frames e salva recortes em resolucao cheia com a
 * direcao detectada desenhada como uma reta vermelha de 1 px, para conferir no olho.
 *
 *   npx tsx tools/depurar-mira.ts <calibracao.json> <saida/> <frame1.png|jpg> [frame2 ...]
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { validaCalibracao } from '../src/nucleo/calibracao'
import { paraFrame, prepararAnalise } from '../src/nucleo/deteccao/analise'
import { detectaBolas } from '../src/nucleo/deteccao/bolas'
import { detectaMira } from '../src/nucleo/deteccao/mira'
import { recorta } from '../src/nucleo/imagem/imagem'
import { lerImagem, salvarPng } from './imagens'

const [arquivoCalibracao, pastaSaida, ...frames] = process.argv.slice(2)
if (!arquivoCalibracao || !pastaSaida || frames.length === 0) {
  console.error('uso: tsx tools/depurar-mira.ts <calibracao.json> <saida/> <frames...>')
  process.exit(1)
}
const calibracao = validaCalibracao(JSON.parse(readFileSync(arquivoCalibracao, 'utf8')))
if (!calibracao) throw new Error('Calibracao invalida')
mkdirSync(pastaSaida, { recursive: true })

for (const caminho of frames) {
  const nome = basename(caminho)
  const frame = lerImagem(caminho)
  const analise = prepararAnalise(frame, calibracao)
  const bolas = detectaBolas(analise.imagem, analise.opcoesBolas)
  const branca = bolas.branca === null ? null : bolas.bolas[bolas.branca]
  if (!branca) {
    console.log(`${nome}: sem branca`)
    continue
  }
  const inicio = performance.now()
  const mira = detectaMira(analise.imagem, branca.centro, { raio: analise.opcoesBolas.raio })
  const ms = performance.now() - inicio
  const centro = paraFrame(branca.centro, analise)
  if (!mira) {
    console.log(`${nome}: sem guia (${ms.toFixed(1)} ms)`)
    const x0 = Math.max(0, Math.round(centro.x - 250))
    const y0 = Math.max(0, Math.round(centro.y - 150))
    const x1 = Math.min(frame.largura, x0 + 500)
    const y1 = Math.min(frame.altura, y0 + 300)
    salvarPng(
      join(pastaSaida, nome.replace(/\.\w+$/, '-semguia.png')),
      recorta(frame, x0, y0, x1, y1),
    )
    continue
  }
  const graus = (Math.atan2(mira.direcao.y, mira.direcao.x) * 180) / Math.PI
  console.log(
    `${nome}: ${graus.toFixed(2)} graus, guia ${(mira.comprimento * analise.fator).toFixed(0)} px, residuo ${mira.residuo.toFixed(2)}, ${ms.toFixed(1)} ms`,
  )

  // Reta de 1 px sobre o frame cheio, a partir da borda da branca ate o fim da guia detectada.
  const raio = analise.opcoesBolas.raio * analise.fator
  const fim = mira.comprimento * analise.fator + raio * 3
  for (let d = raio * 1.3; d < fim; d += 0.5) {
    const x = Math.round(centro.x + mira.direcao.x * d)
    const y = Math.round(centro.y + mira.direcao.y * d)
    if (x < 0 || y < 0 || x >= frame.largura || y >= frame.altura) break
    const i = (y * frame.largura + x) * 4
    frame.dados[i] = 255
    frame.dados[i + 1] = 0
    frame.dados[i + 2] = 0
  }
  const x0 = Math.max(0, Math.round(Math.min(centro.x, centro.x + mira.direcao.x * fim) - 60))
  const y0 = Math.max(0, Math.round(Math.min(centro.y, centro.y + mira.direcao.y * fim) - 60))
  const x1 = Math.min(
    frame.largura,
    Math.round(Math.max(centro.x, centro.x + mira.direcao.x * fim) + 60),
  )
  const y1 = Math.min(
    frame.altura,
    Math.round(Math.max(centro.y, centro.y + mira.direcao.y * fim) + 60),
  )
  salvarPng(join(pastaSaida, nome.replace(/\.\w+$/, '-mira.png')), recorta(frame, x0, y0, x1, y1))
}
