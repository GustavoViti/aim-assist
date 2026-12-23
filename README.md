# Assistente de Mira

Projeto pessoal de estudo de visão computacional. O app recebe a tela do iPhone espelhada no PC (AirPlay) enquanto você joga 8 Ball Pool **no modo treino** e desenha a trajetória da bola branca com tabelas, o ponto de contato e o caminho da bola atingida.

## Regras de uso

- **Somente no modo treino/offline**, ou para mostrar aos amigos. **Nunca em partida online**: seria trapaça contra pessoas reais e vai contra os termos do jogo.
- O app **só olha a tela**. Ele não toca no jogo, não lê memória e não mexe no iPhone. Pull requests que mudem isso (automação de toque, injeção, uso em partidas online) não serão aceitos.
- Projeto independente, sem relação com a Miniclip. 8 Ball Pool é marca dos seus donos.

## Requisitos

- Windows 10/11
- Node.js 22.18 ou mais novo (uma dependência do ESLint avisa abaixo disso)
- Para usar ao vivo: um receptor AirPlay no PC (ver "Espelhar o iPhone")

## Setup

```bash
npm install
npm run dev        # abre o app com recarga automática
```

Outros comandos:

| Comando                       | O que faz                                                              |
| ----------------------------- | ---------------------------------------------------------------------- |
| `npm test`                    | Testes do núcleo (física, calibração, estado da mesa)                  |
| `npm run typecheck`           | TypeScript strict nos 4 ambientes (main, renderer, worker, núcleo)     |
| `npm run lint`                | ESLint (inclui a proibição de estilo inline e o isolamento do núcleo)  |
| `npm run check`               | Tudo acima + Prettier                                                  |
| `npm run build` / `npm start` | Build de produção e execução dele                                      |
| `npm run dist`                | Gera `dist/assistente-de-mira-<versão>.exe` (portátil, sem instalador) |

## Como usar

1. **Abrir video** (um `.mp4` gravado no iPhone, ou um print `.png`), ou escolher a janela do receptor AirPlay e clicar em **Capturar janela**.
2. **Calibrar (C)**: clique no canto superior esquerdo e no inferior direito da **área jogável** (onde a bola encosta na tabela, não na madeira), depois no centro de uma bola e na borda dela. Dê um nome à mesa (ex.: `londres`) e salve. Cada skin de mesa tem a sua calibração.
3. A branca, as bolas e a guia do jogo são detectadas sozinhas. Sem guia, a mira segue o mouse; **B** posiciona a branca à mão.

Teclas: `1`-`3` tabelas, `T` telefone (liga/desliga a previsão quando a bola alvo bate em outra; o leque mostra a incerteza), `D` debug (área de rebote e caçapas), `G` grava a captura crua (para medir a leitura), `V` grava a demo (vídeo com as linhas, em MP4), `Espaço` pausa o vídeo, `Backspace` desfaz o último clique da calibração, `Esc` cancela, `F11` tela cheia.

## Espelhar o iPhone (AirPlay)

O caminho planejado é o [UxPlay](https://github.com/FDH2/UxPlay), receptor AirPlay open source. No Windows ele precisa ser compilado (MSYS2 + Bonjour SDK + GStreamer; ver o README do UxPlay). Depois:

- libere as portas **7000, 7001 e 7100** (TCP/UDP) no firewall **só no perfil de rede Privada**;
- rode com `-s 1920x1080` para pedir resolução cheia;
- no iPhone: Central de Controle → Espelhar Tela → o PC.

Se o UxPlay não funcionar, teste LonelyScreen ou AirServer (teste grátis). Qualquer receptor que abra uma janela serve.

## Estrutura

```
src/
  main/       processo principal: janela, protocolo app://, IPC, captura de janela, calibrações em disco
  preload/    ponte mínima e tipada (window.api)
  shared/     tipos do IPC
  renderer/   tela (canvas), fontes de vídeo, calibração, desenho
    worker/   análise fora da thread da tela
  nucleo/     TypeScript PURO (sem DOM/Node/Electron): física, calibração, imagem, detecção
tests/        Vitest sobre o núcleo; fixtures em tests/fixtures/
gravacoes/    clipes .mp4 (fora do Git)
```

A documentação de estudo e o backlog ficam fora do repositório.
