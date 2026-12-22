import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validaCalibracao } from '../../src/nucleo/calibracao'
import { prepararAnalise } from '../../src/nucleo/deteccao/analise'
import { detectaBolas } from '../../src/nucleo/deteccao/bolas'
import { detectaMira } from '../../src/nucleo/deteccao/mira'
import { achaTelaDoJogo, calibracaoNaTela, TELA_TREINO } from '../../src/nucleo/deteccao/telaDoJogo'
import type { ImagemRGBA } from '../../src/nucleo/imagem/imagem'
import { lerImagem } from '../../tools/imagens'

/*
 * Regressao da leitura da mira (guia do jogo) sobre frames reais do modo treino.
 *
 * O gabarito vem de tools/gerar-gabarito-mira.ts: a mesma ideia rodada no frame cheio com a guia
 * inteira. Foi conferido no olho (reta desenhada sobre o miolo da guia em todos) e, no t015, contra
 * uma medida a mao do centro da guia em x=800 e x=1800 (-0,89 grau; gabarito -0,90). Os frames sem
 * guia sao momentos sem mira: bola parada antes da vez, bola na mao sendo arrastada.
 */

const PASTA = join(__dirname, '..', 'fixtures', 'treino')
/** Meta da F5: erro menor que 1 grau. A versao rapida fica bem abaixo disso. */
const TOLERANCIA_GRAUS = 0.25

const calibracao = validaCalibracao(
  JSON.parse(readFileSync(join(PASTA, 'calibracao.json'), 'utf8')),
)
const gabarito = JSON.parse(readFileSync(join(PASTA, 'gabarito-mira.json'), 'utf8')) as Record<
  string,
  number | null
>

function graus(x: number, y: number): number {
  return (Math.atan2(y, x) * 180) / Math.PI
}

function diferencaAngular(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

describe('leitura da mira nas fixtures do modo treino', () => {
  it('tem gabarito com e sem guia', () => {
    const valores = Object.values(gabarito)
    expect(valores.filter((v) => v !== null).length).toBeGreaterThanOrEqual(10)
    expect(valores.filter((v) => v === null).length).toBeGreaterThanOrEqual(3)
  })

  it.each(Object.entries(gabarito))('%s', (arquivo, esperado) => {
    if (!calibracao) throw new Error('sem calibracao')
    const analise = prepararAnalise(lerImagem(join(PASTA, arquivo)), calibracao)
    const bolas = detectaBolas(analise.imagem, analise.opcoesBolas)
    const branca = bolas.branca === null ? null : bolas.bolas[bolas.branca]
    const mira = branca
      ? detectaMira(analise.imagem, branca.centro, { raio: analise.opcoesBolas.raio })
      : null

    if (esperado === null) {
      expect(mira).toBeNull()
      return
    }
    expect(mira).not.toBeNull()
    const erro = diferencaAngular(graus(mira?.direcao.x ?? 0, mira?.direcao.y ?? 0), esperado)
    expect(erro).toBeLessThanOrEqual(TOLERANCIA_GRAUS)
  })
})

/** Mesa sintetica: feltro, branca e uma guia branca com contorno preto no angulo pedido. */
function mesaComGuia(anguloGraus: number, comContorno: boolean): ImagemRGBA {
  const largura = 400
  const altura = 240
  const dados = new Uint8ClampedArray(largura * altura * 4)
  const branca = { x: 120, y: 120 }
  const raio = 11
  const ux = Math.cos((anguloGraus * Math.PI) / 180)
  const uy = Math.sin((anguloGraus * Math.PI) / 180)
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = (y * largura + x) * 4
      let cor = [100, 185, 207]
      const dx = x + 0.5 - branca.x
      const dy = y + 0.5 - branca.y
      const ao = dx * ux + dy * uy
      const perp = Math.abs(-dx * uy + dy * ux)
      if (Math.hypot(dx, dy) <= raio) cor = [240, 235, 220]
      else if (ao > raio && ao < 200 && perp <= 1.2) cor = [255, 255, 255]
      else if (comContorno && ao > raio && ao < 200 && perp <= 2.6) cor = [20, 30, 35]
      dados[i] = cor[0]
      dados[i + 1] = cor[1]
      dados[i + 2] = cor[2]
      dados[i + 3] = 255
    }
  }
  return { largura, altura, dados }
}

describe('leitura da mira em mesa sintetica', () => {
  it.each([0, 17.3, 45, 90, 133.7, 180, -61.2])('acha a guia a %s graus', (angulo) => {
    const mira = detectaMira(mesaComGuia(angulo, true), { x: 120, y: 120 }, { raio: 11 })
    expect(mira).not.toBeNull()
    expect(
      diferencaAngular(graus(mira?.direcao.x ?? 0, mira?.direcao.y ?? 0), angulo),
    ).toBeLessThanOrEqual(0.2)
  })

  it('ignora traco claro sem contorno (halo e mao da bola na mao)', () => {
    expect(detectaMira(mesaComGuia(30, false), { x: 120, y: 120 }, { raio: 11 })).toBeNull()
  })

  it('ignora mesa sem guia', () => {
    const img = mesaComGuia(0, true)
    // Apaga a guia, deixando so feltro e branca.
    for (let y = 0; y < img.altura; y++) {
      for (let x = 135; x < img.largura; x++) {
        const i = (y * img.largura + x) * 4
        img.dados[i] = 100
        img.dados[i + 1] = 185
        img.dados[i + 2] = 207
      }
    }
    expect(detectaMira(img, { x: 120, y: 120 }, { raio: 11 })).toBeNull()
  })
})

describe('leitura da mira na captura do AirPlay (LonelyScreen)', () => {
  /*
   * Frame da janela do receptor gravado no teste real (22/12/2026): imagem borrada, bola com raio
   * de ~10 px, contorno da guia cinza (~120) sobre feltro claro (~210), branca colada na tabela.
   * A versao anterior nao via a guia aqui. Angulo conferido no olho (reta sobre o miolo da guia e
   * pelo centro da bola-fantasma).
   */
  it('le a guia com a calibracao automatica', () => {
    const janela = lerImagem(
      join(__dirname, '..', 'fixtures', 'airplay', 'janela-branca-na-tabela.jpg'),
    )
    const tela = achaTelaDoJogo(janela, TELA_TREINO.proporcao)
    expect(tela).not.toBeNull()
    if (!tela) return
    const cal = calibracaoNaTela(
      TELA_TREINO.calibracao,
      tela,
      janela.largura,
      janela.altura,
      'auto',
    )
    const analise = prepararAnalise(janela, cal)
    const bolas = detectaBolas(analise.imagem, analise.opcoesBolas)
    const branca = bolas.branca === null ? null : bolas.bolas[bolas.branca]
    expect(branca).toBeDefined()
    const mira = branca
      ? detectaMira(analise.imagem, branca.centro, { raio: analise.opcoesBolas.raio })
      : null
    expect(mira).not.toBeNull()
    expect(
      diferencaAngular(graus(mira?.direcao.x ?? 0, mira?.direcao.y ?? 0), 177.24),
    ).toBeLessThanOrEqual(0.3)
  })
})
