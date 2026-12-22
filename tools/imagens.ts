import { readFileSync, writeFileSync } from 'node:fs'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'
import type { ImagemRGBA } from '../src/nucleo/imagem/imagem'

/** Le .png ou .jpg do disco como ImagemRGBA (usado nos testes e nas ferramentas). */
export function lerImagem(caminho: string): ImagemRGBA {
  const bytes = readFileSync(caminho)
  if (/\.jpe?g$/i.test(caminho)) {
    const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true })
    return { largura: img.width, altura: img.height, dados: img.data }
  }
  const png = PNG.sync.read(bytes)
  return { largura: png.width, altura: png.height, dados: png.data }
}

export function salvarPng(caminho: string, img: ImagemRGBA): void {
  const png = new PNG({ width: img.largura, height: img.altura })
  png.data = Buffer.from(img.dados.buffer, img.dados.byteOffset, img.dados.byteLength)
  writeFileSync(caminho, PNG.sync.write(png))
}

/** Desenha um circulo (contorno) direto nos pixels; so para imagens de depuracao. */
export function circulo(
  img: ImagemRGBA,
  cx: number,
  cy: number,
  raio: number,
  cor: readonly [number, number, number],
): void {
  const passos = Math.max(24, Math.ceil(raio * 8))
  for (let k = 0; k < passos; k++) {
    const a = (k / passos) * Math.PI * 2
    for (const r of [raio - 0.5, raio, raio + 0.5]) {
      const x = Math.round(cx + Math.cos(a) * r - 0.5)
      const y = Math.round(cy + Math.sin(a) * r - 0.5)
      if (x < 0 || y < 0 || x >= img.largura || y >= img.altura) continue
      const i = (y * img.largura + x) * 4
      img.dados[i] = cor[0]
      img.dados[i + 1] = cor[1]
      img.dados[i + 2] = cor[2]
    }
  }
}
