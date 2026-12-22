/*
 * Gera o gabarito do angulo da mira nas fixtures: tests/fixtures/<pasta>/gabarito-mira.json.
 *
 *   npx tsx tools/gerar-gabarito-mira.ts tests/fixtures/treino
 *
 * A referencia e medida no frame em resolucao cheia, com a guia inteira (ate 80 raios), e nao na
 * imagem reduzida com 16 raios que o app usa. O braco de alavanca maior e o dobro de resolucao dao
 * um angulo bem mais preciso; o teste mede quanto a versao rapida se afasta dele. Confira as
 * imagens de tools/depurar-mira.ts antes de aceitar um gabarito novo.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mesaEmPixels, validaCalibracao } from '../src/nucleo/calibracao'
import { paraFrame, prepararAnalise } from '../src/nucleo/deteccao/analise'
import { detectaBolas } from '../src/nucleo/deteccao/bolas'
import { detectaMira } from '../src/nucleo/deteccao/mira'
import { lerImagem } from './imagens'

const pasta = process.argv[2]
if (!pasta) {
  console.error('uso: tsx tools/gerar-gabarito-mira.ts <pasta das fixtures>')
  process.exit(1)
}
const calibracao = validaCalibracao(
  JSON.parse(readFileSync(join(pasta, 'calibracao.json'), 'utf8')),
)
if (!calibracao) throw new Error('Calibracao invalida')

const gabarito: Record<string, number | null> = {}
for (const nome of readdirSync(pasta)
  .filter((n) => /\.(jpe?g|png)$/i.test(n))
  .sort()) {
  const frame = lerImagem(join(pasta, nome))
  const analise = prepararAnalise(frame, calibracao)
  const bolas = detectaBolas(analise.imagem, analise.opcoesBolas)
  const branca = bolas.branca === null ? null : bolas.bolas[bolas.branca]
  const raio = mesaEmPixels(calibracao, frame.largura, frame.altura).raio
  const mira = branca
    ? detectaMira(frame, paraFrame(branca.centro, analise), { raio, alcance: 80 })
    : null
  gabarito[nome] = mira
    ? Math.round(((Math.atan2(mira.direcao.y, mira.direcao.x) * 180) / Math.PI) * 1000) / 1000
    : null
  console.log(nome, gabarito[nome])
}
writeFileSync(join(pasta, 'gabarito-mira.json'), JSON.stringify(gabarito, null, 1) + '\n')
