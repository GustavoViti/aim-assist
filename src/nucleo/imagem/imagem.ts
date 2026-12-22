/** Imagem RGBA em memoria, no formato do ImageData (4 bytes por pixel, linha a linha). */
export interface ImagemRGBA {
  readonly largura: number
  readonly altura: number
  readonly dados: Uint8ClampedArray | Uint8Array
}

/** Mascara binaria (0 ou 1 por pixel), mesma organizacao da imagem. */
export interface Mascara {
  readonly largura: number
  readonly altura: number
  readonly dados: Uint8Array
}

export function criaMascara(largura: number, altura: number): Mascara {
  return { largura, altura, dados: new Uint8Array(largura * altura) }
}

/** Recorta [x0, x1) x [y0, y1), com os limites presos dentro da imagem. */
export function recorta(
  img: ImagemRGBA,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): ImagemRGBA {
  const ax = Math.max(0, Math.floor(x0))
  const ay = Math.max(0, Math.floor(y0))
  const bx = Math.min(img.largura, Math.ceil(x1))
  const by = Math.min(img.altura, Math.ceil(y1))
  const largura = Math.max(0, bx - ax)
  const altura = Math.max(0, by - ay)
  const dados = new Uint8ClampedArray(largura * altura * 4)
  for (let y = 0; y < altura; y++) {
    const inicio = ((ay + y) * img.largura + ax) * 4
    dados.set(img.dados.subarray(inicio, inicio + largura * 4), y * largura * 4)
  }
  return { largura, altura, dados }
}

/** Reduz por um fator inteiro com media de caixa (o mesmo efeito do resize do navegador). */
export function reduz(img: ImagemRGBA, fator: number): ImagemRGBA {
  const f = Math.max(1, Math.floor(fator))
  if (f === 1) return img
  const largura = Math.floor(img.largura / f)
  const altura = Math.floor(img.altura / f)
  const dados = new Uint8ClampedArray(largura * altura * 4)
  const n = f * f
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      let r = 0
      let g = 0
      let b = 0
      for (let dy = 0; dy < f; dy++) {
        let i = ((y * f + dy) * img.largura + x * f) * 4
        for (let dx = 0; dx < f; dx++, i += 4) {
          r += img.dados[i] ?? 0
          g += img.dados[i + 1] ?? 0
          b += img.dados[i + 2] ?? 0
        }
      }
      const o = (y * largura + x) * 4
      dados[o] = r / n
      dados[o + 1] = g / n
      dados[o + 2] = b / n
      dados[o + 3] = 255
    }
  }
  return { largura, altura, dados }
}
