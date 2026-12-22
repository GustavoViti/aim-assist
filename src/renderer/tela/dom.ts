/** Busca um elemento pelo id e confere o tipo. Falha cedo se o HTML e o codigo divergirem. */
export function elemento<T extends HTMLElement>(id: string, tipo: new () => T): T {
  const el = document.getElementById(id)
  if (!(el instanceof tipo)) throw new Error(`Elemento #${id} ausente ou de tipo errado`)
  return el
}

export function mostrar(el: HTMLElement, visivel: boolean): void {
  el.classList.toggle('oculto', !visivel)
}
