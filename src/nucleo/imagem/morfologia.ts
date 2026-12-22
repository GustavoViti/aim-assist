import { criaMascara, type Mascara } from './imagem'

function passo(m: Mascara, valorAlvo: 0 | 1): Mascara {
  // Erosao (alvo 0) ou dilatacao (alvo 1) com vizinhanca 3x3.
  const { largura: w, altura: h, dados } = m
  const saida = criaMascara(w, h)
  const s = saida.dados
  const manter = valorAlvo === 0 ? 1 : 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (dados[p] !== manter) {
        s[p] = dados[p]
        continue
      }
      let vira = false
      for (let dy = -1; dy <= 1 && !vira; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= h) {
          if (valorAlvo === 0) vira = true
          continue
        }
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= w) {
            if (valorAlvo === 0) vira = true
            continue
          }
          if (dados[yy * w + xx] === valorAlvo) {
            vira = true
            break
          }
        }
      }
      s[p] = vira ? valorAlvo : manter
    }
  }
  return saida
}

/**
 * Abertura (erosao seguida de dilatacao) com raio `raio`: some com estruturas mais finas que
 * 2*raio+1 pixels, como a linha-guia e o anel da bola-fantasma, e preserva as bolas.
 */
export function abre(m: Mascara, raio: number): Mascara {
  let atual = m
  for (let i = 0; i < raio; i++) atual = passo(atual, 0)
  for (let i = 0; i < raio; i++) atual = passo(atual, 1)
  return atual
}
