import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validaCalibracao } from '../../src/nucleo/calibracao'
import { paraFrame, prepararAnalise } from '../../src/nucleo/deteccao/analise'
import { detectaBolas } from '../../src/nucleo/deteccao/bolas'
import { achaTelaDoJogo, calibracaoNaTela, TELA_TREINO } from '../../src/nucleo/deteccao/telaDoJogo'
import { reduz, type ImagemRGBA } from '../../src/nucleo/imagem/imagem'
import { lerImagem } from '../../tools/imagens'

const PASTA = join(__dirname, '..', 'fixtures', 'treino')

/**
 * Imita a janela do LonelyScreen (medida num print real): barra de titulo clara, faixa preta,
 * a tela do jogo, outra faixa preta e uma barra cinza embaixo. Faixas laterais opcionais.
 */
function janelaDoReceptor(tela: ImagemRGBA, lado: number): ImagemRGBA {
  const titulo = 60
  const faixaCima = 120
  const faixaBaixo = 130
  const barra = 30
  const largura = tela.largura + 2 * lado
  const altura = titulo + faixaCima + tela.altura + faixaBaixo + barra
  const dados = new Uint8ClampedArray(largura * altura * 4)
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = (y * largura + x) * 4
      const yt = y - titulo - faixaCima
      const xt = x - lado
      let cor: [number, number, number] = [0, 0, 0]
      if (y < titulo) cor = [243, 243, 243]
      else if (y >= altura - barra) cor = [70, 70, 70]
      else if (yt >= 0 && yt < tela.altura && xt >= 0 && xt < tela.largura) {
        const j = (yt * tela.largura + xt) * 4
        cor = [tela.dados[j] ?? 0, tela.dados[j + 1] ?? 0, tela.dados[j + 2] ?? 0]
      }
      dados[i] = cor[0]
      dados[i + 1] = cor[1]
      dados[i + 2] = cor[2]
      dados[i + 3] = 255
    }
  }
  // Icone de configuracao do receptor na faixa preta de cima.
  for (let y = titulo + 10; y < titulo + 40; y++) {
    for (let x = largura - 50; x < largura - 20; x++)
      dados.fill(200, (y * largura + x) * 4, (y * largura + x) * 4 + 3)
  }
  return { largura, altura, dados }
}

describe('calibracao automatica pela tela do jogo', () => {
  it('a calibracao embutida e a mesma das fixtures', () => {
    const fixture = validaCalibracao(
      JSON.parse(readFileSync(join(PASTA, 'calibracao.json'), 'utf8')),
    )
    // A embutida tem a mais o ajuste de rebote (so fisica); o resto tem que ser igual.
    expect(fixture).not.toBeNull()
    expect(TELA_TREINO.calibracao).toMatchObject(fixture ?? {})
  })

  it('acha a tela dentro da janela e as bolas batem com o gabarito', () => {
    const frame = lerImagem(join(PASTA, 't015.jpg'))
    const janela = janelaDoReceptor(frame, 0)
    const tela = achaTelaDoJogo(janela, TELA_TREINO.proporcao)
    expect(tela).toEqual({ x0: 0, y0: 180, x1: frame.largura, y1: 180 + frame.altura })
    if (!tela) return

    const calibracao = calibracaoNaTela(
      TELA_TREINO.calibracao,
      tela,
      janela.largura,
      janela.altura,
      'auto',
    )
    const analise = prepararAnalise(janela, calibracao)
    const achadas = detectaBolas(analise.imagem, analise.opcoesBolas).bolas.map((b) =>
      paraFrame(b.centro, analise),
    )
    const gabarito = (
      JSON.parse(readFileSync(join(PASTA, 'gabarito-bolas.json'), 'utf8')) as Record<
        string,
        { bolas: [number, number][] }
      >
    )['t015.jpg']
    expect(achadas).toHaveLength(gabarito?.bolas.length ?? -1)
    for (const [x, y] of gabarito?.bolas ?? []) {
      const perto = Math.min(...achadas.map((p) => Math.hypot(p.x - x, p.y - (y + 180))))
      expect(perto).toBeLessThanOrEqual(2.5)
    }
  })

  it('funciona com a janela menor e faixas dos lados', () => {
    const frame = reduz(lerImagem(join(PASTA, 't015.jpg')), 2)
    const janela = janelaDoReceptor(frame, 40)
    const tela = achaTelaDoJogo(janela, TELA_TREINO.proporcao)
    expect(tela).toEqual({ x0: 40, y0: 180, x1: 40 + frame.largura, y1: 180 + frame.altura })
  })

  it('recusa imagem sem a proporcao da tela do jogo', () => {
    const dados = new Uint8ClampedArray(400 * 400 * 4).fill(120)
    expect(achaTelaDoJogo({ largura: 400, altura: 400, dados }, TELA_TREINO.proporcao)).toBeNull()
  })
})
