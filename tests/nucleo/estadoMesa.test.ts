import { describe, expect, it } from 'vitest'
import { DetectorMesaParada } from '../../src/nucleo/deteccao/estadoMesa'
import { diferencaMedia, paraCinza } from '../../src/nucleo/imagem/cinza'

describe('paraCinza', () => {
  it('branco, preto e verde puro', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 0, 255])
    const cinza = paraCinza(rgba, 3)
    expect(cinza[0]).toBe(255)
    expect(cinza[1]).toBe(0)
    expect(cinza[2]).toBe((255 * 150) >> 8)
  })
})

describe('diferencaMedia', () => {
  it('calcula a media da diferenca absoluta', () => {
    expect(diferencaMedia(new Uint8Array([0, 10, 20]), new Uint8Array([3, 7, 20]))).toBe(2)
  })

  it('recusa tamanhos diferentes', () => {
    expect(() => diferencaMedia(new Uint8Array(2), new Uint8Array(3))).toThrow()
  })
})

describe('DetectorMesaParada', () => {
  const quadro = (valor: number): Uint8Array => new Uint8Array(16).fill(valor)

  it('fica parada depois de N quadros iguais e volta a mexer com mudanca', () => {
    const d = new DetectorMesaParada({ limiarDiferenca: 2, quadrosParaParar: 3 })
    expect(d.atualiza(quadro(100))).toBe(false)
    expect(d.atualiza(quadro(100))).toBe(false)
    expect(d.atualiza(quadro(101))).toBe(false)
    expect(d.atualiza(quadro(100))).toBe(true)
    expect(d.atualiza(quadro(150))).toBe(false)
    expect(d.ultimaDiferenca).toBe(50)
  })

  it('reinicia quando o tamanho muda', () => {
    const d = new DetectorMesaParada({ limiarDiferenca: 2, quadrosParaParar: 1 })
    d.atualiza(quadro(1))
    expect(d.atualiza(new Uint8Array(8))).toBe(false)
  })
})
