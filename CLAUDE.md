# Assistente de Mira

Repositório público (open source). A documentação interna (estudo, decisões, backlog) fica fora do repo; se existir um `CLAUDE.local.md`, ele aponta para ela.

## Regras do projeto

- Uso **só no modo treino/offline**. Não implementar nada voltado a partidas online, nem automação de toque, leitura de memória ou qualquer interação com o jogo. O app só lê a tela.
- Repositório público: nunca commitar caminhos pessoais, gravações, prints com nomes de outros jogadores ou segredos.
- `src/nucleo/` é TypeScript puro: não importa Electron, Node nem DOM (o lint e o `tsconfig.nucleo.json` garantem). Toda lógica de imagem e física vai para lá e é testada com Vitest.
- Sem emojis no código; sem estilo inline (o lint barra `el.style.x =` e `setAttribute('style')`).
- Electron seguro: `contextIsolation`, `sandbox`, sem `nodeIntegration`; todo IPC passa por `protegido()` no main e valida os argumentos.
- Antes de entregar: `npm run check` e `npm run build`.

## Decisões que não mudam sem conversar

- Stack TypeScript strict + Electron, visão em TS puro (ADR-01). OpenCV.js só como reserva, depois de medir.
- Captura só por AirPlay; o app captura a janela do receptor (ADR-05).
- A tela final é a janela do app (canvas), sem overlay (ADR-03).
