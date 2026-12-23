import type { MesaEmPixels } from '../../nucleo/calibracao'
import { CONFIG } from '../../nucleo/config'
import type { Vetor } from '../../nucleo/fisica/geometria'
import type { Telefone } from '../../nucleo/fisica/telefone'
import type { ResultadoMira, Trajetoria } from '../../nucleo/fisica/trajetoria'

const CORES = {
  branca: '#f4fbff',
  brancaEncacapa: '#ff5a5a',
  brancaDepois: '#7fdcff',
  alvo: '#ffd54a',
  alvoEncacapa: '#3ddc97',
  telefone: '#ff9f43',
  telefoneTalvez: '#ffd54a',
  telefoneEntra: '#3ddc97',
  debug: '#ff4fd8',
  calibracao: '#3ddc97',
} as const

function circulo(ctx: CanvasRenderingContext2D, centro: Vetor, raio: number): void {
  ctx.beginPath()
  ctx.arc(centro.x, centro.y, raio, 0, Math.PI * 2)
}

/**
 * Cada trecho depois de uma tabela fica mais transparente e tracejado: a confianca cai. Uma curva no
 * comeco (trechosCurva) entra como parte do primeiro trecho, cheia.
 */
function desenharTrajetoria(
  ctx: CanvasRenderingContext2D,
  trajetoria: Trajetoria,
  cor: string,
  espessura: number,
): void {
  const { pontos } = trajetoria
  const curva = trajetoria.trechosCurva ?? 0
  ctx.save()
  ctx.strokeStyle = cor
  ctx.lineWidth = espessura
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const primeiro = pontos[0]
  if (curva > 0 && primeiro) {
    ctx.beginPath()
    ctx.moveTo(primeiro.x, primeiro.y)
    for (let i = 1; i <= curva + 1 && i < pontos.length; i++) {
      const p = pontos[i]
      if (p) ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
  }
  for (let i = curva > 0 ? curva + 2 : 1; i < pontos.length; i++) {
    const de = pontos[i - 1]
    const ate = pontos[i]
    if (!de || !ate) continue
    const trecho = i - curva
    ctx.globalAlpha = Math.max(0.35, 1 - (trecho - 1) * 0.25)
    ctx.setLineDash(trecho === 1 ? [] : [espessura * 4, espessura * 3])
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

  // Tacada fraca: a branca vira quase na hora. Fica so de referencia, fraca e tracejada.
  if (resultado.brancaFraca) {
    const pontos = resultado.brancaFraca.pontos
    const primeiro = pontos[0]
    if (primeiro && pontos.length > 1) {
      ctx.save()
      ctx.strokeStyle = CORES.brancaDepois
      ctx.lineWidth = espessura * 0.5
      ctx.globalAlpha = 0.3
      ctx.setLineDash([espessura * 2, espessura * 3])
      ctx.beginPath()
      ctx.moveTo(primeiro.x, primeiro.y)
      for (const p of pontos.slice(1)) ctx.lineTo(p.x, p.y)
      ctx.stroke()
      ctx.restore()
    }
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

/**
 * Telefone: caminho de B dentro de um leque que mostra quanto a direcao pode estar errada. Verde so
 * quando o leque inteiro cai na caçapa; amarelo quando so a linha do meio cai.
 */
export function desenharTelefone(
  ctx: CanvasRenderingContext2D,
  mesa: MesaEmPixels,
  telefone: Telefone,
): void {
  const espessura = Math.max(2, mesa.raio * 0.16)
  const origem = telefone.trajetoria.pontos[0]
  const naCacapa = telefone.trajetoria.fim === 'cacapa'
  // Leque largo demais (A anda muito ate B, ou raspao): a direcao de B e so uma ideia. Desenha
  // fraco e tracejado, sem a cor de "entra".
  const incerto = telefone.abertura > (CONFIG.telefone.aberturaParaMostrarGraus * Math.PI) / 180
  const cor = incerto
    ? CORES.telefone
    : telefone.entra
      ? CORES.telefoneEntra
      : naCacapa
        ? CORES.telefoneTalvez
        : CORES.telefone

  // Fantasma de A encostando em B.
  ctx.save()
  ctx.strokeStyle = CORES.alvo
  ctx.lineWidth = espessura * 0.75
  ctx.globalAlpha = 0.85
  circulo(ctx, telefone.contato, mesa.raio)
  ctx.stroke()
  ctx.restore()

  // Leque: so o primeiro trecho das bordas (depois de uma tabela ele ja nao diz muito).
  const [menos, mais] = telefone.bordas
  const p1 = menos.pontos[1]
  const p2 = mais.pontos[1]
  if (origem && p1 && p2) {
    ctx.save()
    ctx.fillStyle = cor
    ctx.globalAlpha = incerto ? 0.1 : 0.18
    ctx.beginPath()
    ctx.moveTo(origem.x, origem.y)
    ctx.lineTo(p1.x, p1.y)
    ctx.lineTo(p2.x, p2.y)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  if (incerto) {
    const fim = telefone.trajetoria.pontos[1]
    if (origem && fim) {
      ctx.save()
      ctx.strokeStyle = cor
      ctx.lineWidth = espessura * 0.75
      ctx.globalAlpha = 0.6
      ctx.setLineDash([espessura * 3, espessura * 3])
      ctx.beginPath()
      ctx.moveTo(origem.x, origem.y)
      ctx.lineTo(fim.x, fim.y)
      ctx.stroke()
      ctx.restore()
    }
  } else {
    desenharTrajetoria(ctx, telefone.trajetoria, cor, espessura)
  }

  if (telefone.depoisA) {
    ctx.save()
    ctx.globalAlpha = 0.5
    desenharTrajetoria(ctx, telefone.depoisA, CORES.alvo, espessura * 0.6)
    ctx.restore()
  }
}
