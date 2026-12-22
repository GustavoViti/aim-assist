import type { MesaEmPixels } from '../../nucleo/calibracao'
import type { Vetor } from '../../nucleo/fisica/geometria'
import type { ResultadoMira, Trajetoria } from '../../nucleo/fisica/trajetoria'

const CORES = {
  branca: '#f4fbff',
  brancaEncacapa: '#ff5a5a',
  brancaDepois: '#7fdcff',
  alvo: '#ffd54a',
  alvoEncacapa: '#3ddc97',
  debug: '#ff4fd8',
  calibracao: '#3ddc97',
} as const

function circulo(ctx: CanvasRenderingContext2D, centro: Vetor, raio: number): void {
  ctx.beginPath()
  ctx.arc(centro.x, centro.y, raio, 0, Math.PI * 2)
}

/** Cada trecho depois de uma tabela fica mais transparente e tracejado: a confianca cai. */
function desenharTrajetoria(
  ctx: CanvasRenderingContext2D,
  trajetoria: Trajetoria,
  cor: string,
  espessura: number,
): void {
  const { pontos } = trajetoria
  ctx.save()
  ctx.strokeStyle = cor
  ctx.lineWidth = espessura
  ctx.lineCap = 'round'
  for (let i = 1; i < pontos.length; i++) {
    const de = pontos[i - 1]
    const ate = pontos[i]
    if (!de || !ate) continue
    ctx.globalAlpha = Math.max(0.35, 1 - (i - 1) * 0.25)
    ctx.setLineDash(i === 1 ? [] : [espessura * 4, espessura * 3])
    ctx.beginPath()
    ctx.moveTo(de.x, de.y)
    ctx.lineTo(ate.x, ate.y)
    ctx.stroke()
  }
  ctx.restore()
}

export function desenharMira(
  ctx: CanvasRenderingContext2D,
  mesa: MesaEmPixels,
  branca: Vetor,
  resultado: ResultadoMira,
): void {
  const espessura = Math.max(2, mesa.raio * 0.16)

  ctx.save()
  ctx.strokeStyle = CORES.branca
  ctx.lineWidth = espessura
  circulo(ctx, branca, mesa.raio)
  ctx.stroke()
  ctx.restore()

  const corBranca = resultado.branca.fim === 'cacapa' ? CORES.brancaEncacapa : CORES.branca
  desenharTrajetoria(ctx, resultado.branca, corBranca, espessura)

  if (resultado.contato) {
    ctx.save()
    ctx.strokeStyle = CORES.branca
    ctx.lineWidth = espessura * 0.75
    ctx.globalAlpha = 0.85
    circulo(ctx, resultado.contato.fantasma, mesa.raio)
    ctx.stroke()
    ctx.restore()
  }

  if (resultado.alvo) {
    const cor = resultado.alvo.fim === 'cacapa' ? CORES.alvoEncacapa : CORES.alvo
    desenharTrajetoria(ctx, resultado.alvo, cor, espessura)
  }

  if (resultado.brancaDepois) {
    ctx.save()
    ctx.globalAlpha = 0.6
    desenharTrajetoria(ctx, resultado.brancaDepois, CORES.brancaDepois, espessura * 0.75)
    ctx.restore()
  }
}

export function desenharMesa(ctx: CanvasRenderingContext2D, mesa: MesaEmPixels): void {
  const espessura = Math.max(1, mesa.raio * 0.08)
  ctx.save()
  ctx.strokeStyle = CORES.debug
  ctx.lineWidth = espessura

  const j = mesa.jogavel
  ctx.strokeRect(j.x0, j.y0, j.x1 - j.x0, j.y1 - j.y0)

  const r = mesa.rebote
  ctx.setLineDash([espessura * 6, espessura * 4])
  ctx.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0)

  ctx.setLineDash([])
  ctx.globalAlpha = 0.7
  for (const cacapa of mesa.cacapas) {
    circulo(ctx, cacapa.centro, cacapa.raioCaptura)
    ctx.stroke()
  }
  ctx.restore()
}

export function desenharPontosCalibracao(
  ctx: CanvasRenderingContext2D,
  pontos: readonly Vetor[],
  larguraFrame: number,
): void {
  const raio = Math.max(4, larguraFrame * 0.004)
  ctx.save()
  ctx.strokeStyle = CORES.calibracao
  ctx.fillStyle = CORES.calibracao
  ctx.lineWidth = Math.max(1.5, raio * 0.4)

  const [a, b, centro, borda] = pontos
  for (const p of pontos) {
    circulo(ctx, p, raio)
    ctx.fill()
  }
  if (a && b) {
    ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
  }
  if (centro && borda) {
    circulo(ctx, centro, Math.hypot(borda.x - centro.x, borda.y - centro.y))
    ctx.stroke()
  }
  ctx.restore()
}

export function desenharBolasDetectadas(
  ctx: CanvasRenderingContext2D,
  deteccao: { readonly bolas: readonly Vetor[]; readonly branca: Vetor | null },
  raio: number,
): void {
  ctx.save()
  // Por fora da bola e grosso o bastante para aparecer com o frame reduzido na tela.
  const espessura = Math.max(3, raio * 0.2)
  ctx.lineWidth = espessura
  for (const bola of deteccao.bolas) {
    ctx.strokeStyle = bola === deteccao.branca ? CORES.brancaEncacapa : CORES.calibracao
    circulo(ctx, bola, raio + espessura)
    ctx.stroke()
  }
  ctx.restore()
}
