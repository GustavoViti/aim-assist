# Assistente de Mira

Documentação do projeto no dev-brain: `C:\Users\games\Documents\dev-brain\04-projetos\assistente-de-mira\`
(`contexto.md`, `decisoes.md`, `backlog.md`, `pendencias.md`, `estudos/`). Leia o backlog antes de começar uma fase e atualize-o ao terminar.

## Regras do projeto

- Uso **só no modo treino/offline**. Não implementar nada voltado a partidas online, nem automação de toque, leitura de memória ou qualquer interação com o jogo. O app só lê a tela.
- Repositório privado.
- `src/nucleo/` é TypeScript puro: não importa Electron, Node nem DOM (o lint e o `tsconfig.nucleo.json` garantem). Toda lógica de imagem e física vai para lá e é testada com Vitest.
- Sem emojis no código; sem estilo inline (o lint barra `el.style.x =` e `setAttribute('style')`).
- Electron seguro: `contextIsolation`, `sandbox`, sem `nodeIntegration`; todo IPC passa por `protegido()` no main e valida os argumentos.
- Antes de entregar: `npm run check` e `npm run build`.

## Decisões que não mudam sem conversar

- Stack TypeScript strict + Electron, visão em TS puro (ADR-01). OpenCV.js só como reserva, depois de medir.
- Captura só por AirPlay; o app captura a janela do receptor (ADR-05).
- A tela final é a janela do app (canvas), sem overlay (ADR-03).
