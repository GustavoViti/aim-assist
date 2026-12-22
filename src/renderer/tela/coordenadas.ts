import type { Vetor } from '../../nucleo/fisica/geometria'

/**
 * Converte um ponto do mouse (coordenadas da janela) para pixels do frame, levando em conta o
 * object-fit: contain do canvas (faixas pretas nas laterais ou em cima e embaixo).
 * Devolve null se o ponto cair fora da imagem.
 */
export function pontoNoFrame(
  canvas: HTMLCanvasElement,
  clienteX: number,
  clienteY: number,
): Vetor | null {
  if (canvas.width === 0 || canvas.height === 0) return null
  const caixa = canvas.getBoundingClientRect()
  const fator = Math.min(caixa.width / canvas.width, caixa.height / canvas.height)
  const deslocX = (caixa.width - canvas.width * fator) / 2
  const deslocY = (caixa.height - canvas.height * fator) / 2
  const x = (clienteX - caixa.left - deslocX) / fator
  const y = (clienteY - caixa.top - deslocY) / fator
  if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) return null
  return { x, y }
}
