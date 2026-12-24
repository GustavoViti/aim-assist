# Assistente de Mira

Pipeline de visão computacional em tempo real, escrito do zero em TypeScript estrito, sem OpenCV
nem nenhuma biblioteca de visão. Ele lê a tela espelhada de um iPhone (AirPlay) durante o
**modo treino** do 8 Ball Pool, reconstrói a geometria da mesa e prolonga a previsão de tacada
além do que o jogo desenha. Isso inclui reflexão nas tabelas com raio de captura nas caçapas,
contato bola-bola, uma cadeia de dois contatos com propagação de incerteza e a trajetória da
branca depois do choque, modelada como rolamento com atrito.

Tudo que é imagem, geometria e física fica em um núcleo sem dependências (`src/nucleo/`). Esse
núcleo roda igual num Web Worker do Electron, no Vitest e nas ferramentas de linha de comando.
Cada limiar numérico do código traz no comentário a medição que o justificou.

---

## Sumário

1. [Escopo e restrições](#1-escopo-e-restrições)
2. [Arquitetura](#2-arquitetura)
3. [Aquisição e transporte de quadros](#3-aquisição-e-transporte-de-quadros)
4. [Calibração geométrica](#4-calibração-geométrica)
5. [Segmentação e detecção de bolas](#5-segmentação-e-detecção-de-bolas)
6. [Leitura da linha-guia](#6-leitura-da-linha-guia)
7. [Leitura do contato desenhado pelo jogo](#7-leitura-do-contato-desenhado-pelo-jogo)
8. [Leitura de reserva pelo taco](#8-leitura-de-reserva-pelo-taco)
9. [Estado temporal: mesa parada e estabilização](#9-estado-temporal-mesa-parada-e-estabilização)
10. [Modelo físico](#10-modelo-físico)
11. [Precisão medida](#11-precisão-medida)
12. [Desempenho](#12-desempenho)
13. [Modelo de segurança do Electron](#13-modelo-de-segurança-do-electron)
14. [Engenharia: tipos, lint, testes, fixtures](#14-engenharia-tipos-lint-testes-fixtures)
15. [Build, execução e operação](#15-build-execução-e-operação)
16. [Estrutura do repositório](#16-estrutura-do-repositório)
17. [Limitações conhecidas](#17-limitações-conhecidas)

---

## 1. Escopo e restrições

- **Somente modo treino/offline.** Usar em partida online seria trapaça contra pessoas reais e
  viola os termos do jogo. Não há e não haverá suporte a isso.
- **Leitura passiva de pixels.** O sistema não injeta toques, não lê memória de processo, não
  intercepta tráfego e não roda nada no iPhone. A única entrada é a imagem da janela do receptor
  AirPlay (ADR-05). Pull requests que mudem isso não serão aceitos.
- **Sem overlay.** A saída é um `<canvas>` na janela do próprio app, desenhado sobre o vídeo
  capturado. Nada é desenhado sobre o jogo (ADR-03).
- Projeto independente, sem relação com a Miniclip. 8 Ball Pool é marca dos seus donos.

## 2. Arquitetura

```
 iPhone ──AirPlay──▶ receptor (janela Win32)
                          │  desktopCapturer + setDisplayMediaRequestHandler (main)
                          ▼
              getDisplayMedia ≤1280 px, 60 fps ideal          [renderer, thread de UI]
                          │
          ┌───────────────┴────────────────┐
          │ VideoFrame.copyTo(rect)        │ createImageBitmap(roi, resize)   (GPU)
          │ (fator 1, captura ao vivo)     │ (vídeo/print, ou fator > 1)
          └───────────────┬────────────────┘
                          │ postMessage com Transferable, sem fila (descarta quando ocupado)
                          ▼
   ┌──────────────────── Web Worker (pipeline.worker.ts) ─────────────────────┐
   │ cinza BT.601 ─▶ DetectorMesaParada (MAD entre quadros, histerese)        │
   │ se parada ∨ mirando, a cada 500 ms:                                      │
   │     detectaBolas: HSV ─▶ máscara ¬feltro ─▶ abertura ─▶ CCL-4 ─▶         │
   │                   disco | chanfro 3-4 + máximos locais ─▶ classificação  │
   │ todo quadro: detectaMira (votação 720 raios + LSQ subpixel ancorado)     │
   │              └▶ leContato (anel oco + linha da bola alvo)                │
   │              └▶ detectaTaco (contraste local + votação, reserva)         │
   └───────────────────────────────┬──────────────────────────────────────────┘
                                   ▼
        EstabilizadorMira (zona morta 0,1°, retenção 250 ms)          [renderer]
                                   ▼
        calculaMira ─▶ tracaRaio (reflexão especular, caçapas) ─▶ contato
                    ─▶ bola alvo · curva de rolamento da branca · calculaTelefone
                                   ▼
                     canvas 2D (+ composição offscreen para gravar a demo)
```

Há quatro alvos de compilação TypeScript, cada um com o seu `tsconfig`: `main` (Node/Electron),
`web` (renderer DOM), `worker` (`DedicatedWorkerGlobalScope`) e `nucleo` (sem `lib` de ambiente).
O núcleo é a única camada com lógica: o worker só move bytes e chama funções puras.

## 3. Aquisição e transporte de quadros

**Fontes.** A interface `FonteDeQuadros` abstrai três origens: arquivo `.mp4` (gravação de tela
do iPhone), `.png`/`.jpg` estático e a janela do receptor AirPlay. No último caso, o processo
principal enumera as janelas com `desktopCapturer.getSources` e responde ao `getDisplayMedia` do
renderer com `setDisplayMediaRequestHandler`, liberando só a janela escolhida. O renderer nunca
ganha acesso genérico à tela.

**Resolução.** A captura é limitada a 1280 px no maior lado (`LARGURA_MAXIMA_CAPTURA`). Com o
receptor maximizado, o quadro inteiro pela cópia GPU para memória e pela análise dava 25 fps e
até 90 ms por quadro. Em 1280 px o raio da bola fica em ~10 px, a faixa em que a detecção foi
validada.

**Redução.** A análise trabalha com raio-alvo `RAIO_ALVO = 9 px`. O fator inteiro de redução é
`max(1, round(R/9))`. O recorte da ROI (área jogável) e a redução por média de caixa acontecem
na GPU, em `createImageBitmap(src, sx, sy, sw, sh, { resizeWidth, resizeHeight, resizeQuality:
'medium' })`. Mandar o quadro nativo do iPhone 16 (2556×1180) e reduzir no worker custava ~49 ms
por quadro. Com fator 1, numa captura ao vivo, o caminho é `VideoFrame.copyTo(buffer, { rect,
format: 'RGBA' })`, que copia só o retângulo da mesa sem passar por canvas. Se o worker falhar
nesse caminho, o cliente volta para o bitmap sozinho.

**Contrapressão.** `ClientePipeline` mantém no máximo um quadro em voo. Quadros que chegam com o
worker ocupado são descartados, e não enfileirados. Assim a latência da análise fica limitada a
um quadro e não acumula atraso em relação ao vídeo.

**Equivalência teste/produção.** `parametrosAnalise(calibracao, w, h)` produz a ROI, o fator e as
zonas excluídas. O app e os testes usam a mesma função. `prepararAnalise` reproduz em CPU, com recorte e
`reduz` por média de caixa, o que a GPU faz no app. As fixtures, portanto, exercitam exatamente
o mesmo domínio de entrada.

## 4. Calibração geométrica

A calibração é persistida normalizada em `[0,1]` relativa ao quadro, então vale em qualquer
resolução com a mesma proporção:

```ts
interface CalibracaoNormalizada {
  versao: 1
  nome: string // /^[a-z0-9][a-z0-9-]{0,39}$/, validado no main antes de tocar o disco
  jogavel: Retangulo // linha de contato bola-tabela (não a madeira)
  raioBola: number // fração da LARGURA do quadro
  ajusteRebote?: Retangulo // correção fina, em raios, só para a física
}
```

**Automática (modo treino).** A tela do modo treino é invariante, então basta localizar o
retângulo da tela do jogo dentro da janela do receptor (barra de título e faixas pretas) e
reprojetar uma calibração medida uma única vez no quadro nativo (2556×1180, proporção
2556/1180). `achaTelaDoJogo` faz duas projeções:

1. marca as linhas com ≥ 50% de pixels de conteúdo (`max(R,G,B) > 10`; a faixa preta do receptor
   é 0 e o fundo do jogo fica perto de (18,23,36));
2. toma a maior sequência dessas linhas, tolerando até 3 linhas de falha, e repete o mesmo nas
   colunas dentro dessa faixa;
3. rejeita o resultado se a proporção desviar mais de 4% da esperada (menus, outras telas).

`calibracaoNaTela` faz a transformação afim de volta para o quadro capturado.

**Retângulo de rebote.** O centro da bola nunca alcança a tabela visível: ele para a 1 raio dela.
O retângulo onde o centro reflete é a área jogável contraída de `R·(1 + ajuste)` em cada lado. O
`ajusteRebote` do modo treino (`x0 0,05 · y0 0,025 · x1 0,015 · y1 0,125`, em raios) foi ajustado
contra 60 anéis de bola-fantasma que o próprio jogo desenha encostados na tabela (seção 11). Ele
afeta só a física. O recorte da detecção não muda, porque contraí-lo cortaria bolas encostadas na
tabela das fixtures.

**Caçapas.** Seis centros nos cantos e nos meios dos lados maiores da área jogável. O raio de
captura é `2,2R` nos cantos e `1,8R` no meio (`CONFIG`). Um impacto de tabela dentro desse raio
encerra a trajetória como encaçapada. Na detecção, o disco `0,8 ×` o raio de captura é excluído:
uma bola na boca da caçapa já está caindo e não interessa à mira.

## 5. Segmentação e detecção de bolas

`detectaBolas(img, { raio, zonasExcluidas, feltro? })` roda na imagem já recortada e reduzida.

**5.1 Modelo do feltro.** `estimaFeltro` monta um histograma de matiz em 180 caixas de 2°, com
amostragem de 1 a cada 3 pixels. Só entram pixels com `V ≥ 64/255` e `S ≥ 0,25`. O pico é
refinado por média ponderada em ±8°, com aritmética circular. No modo treino o matiz medido fica
em 190–203° na mesa inteira, inclusive no halo da bola na mão (só a saturação cai, para ~0,29).
A bola azul fica em ~218°, por isso a tolerância de matiz é de 12°.

**5.2 Máscara.** Um pixel é feltro se `V ≥ 0,2`, `S ≥ 0,18` e `|Δmatiz| ≤ 12°`, com a distância
de matiz em `S¹`. A máscara binária é o complemento: bolas, linhas, buracos e textos.

**5.3 Abertura morfológica.** Erosão seguida de dilatação com raio `max(1, round(0,15R))`. Ela
remove estruturas mais finas que `2r+1` px (o miolo da linha-guia, o traço do anel da
bola-fantasma) e preserva discos de raio R.

**5.4 Componentes conexos.** Rotulagem com vizinhança 4 por preenchimento com pilha explícita,
sem recursão. Cada componente traz área, caixa e centroide. A triagem é por área normalizada
`a = A/(πR²)`:

| Faixa de `a`                                                          | Tratamento                                                             |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `< 0,45` ou `> 80`                                                    | descartado (ruído / faixa de texto grande)                             |
| `≤ 1,55`, proporção da caixa `≤ 1,5`, preenchimento da caixa `≥ 0,55` | uma bola; centro = centroide; raio isolado `√(A/π)` vai para a mediana |
| demais                                                                | aglomerado: separado por distância                                     |

**5.5 Separação de aglomerados.** Dentro da caixa do componente é calculada uma transformada de
distância por chanfro 3-4 (duas passadas). Os centros candidatos são máximos locais em
vizinhança 8 com valor `d ∈ [0,6R ; 1,35R]`: a linha-guia e o brilho do taco ficam abaixo dessa
faixa (são finos), e caixas de aviso ficam acima (são grossas). Os candidatos são ordenados por
`d` e aceitos por supressão de não-máximos com separação mínima de `1,5R`. Cada semente é
refinada para o centroide dos pixels do componente dentro do disco de raio R em volta dela, e
só é aceita se esse disco estiver ≥ 60% preenchido.

**5.6 Classificação da branca.** No disco de raio `0,8R` são medidas duas frações:

- **branca**: `max ≥ 190` e `(max−min)/max ≤ 0,25`, porque a bola branca do jogo é creme, com
  saturação ~0,11;
- **colorida**: `max ≥ 80` e `S ≥ 0,5`.

A branca é a bola com fração branca ≥ 0,45 e fração colorida ≤ 0,08 que tiver a maior fração
branca. O critério que separa a branca das listradas é a ausência de cor (branca 0,00–0,02,
listradas ≥ 0,18), e não a quantidade de branco, que cai para ~0,58 durante a mira por causa da
sombra, da linha e do brilho por cima.

**5.7 Plausibilidade.** Mais de 16 bolas significa que algo cobre a mesa. A faixa "Suas bolas são
listradas!" tem letras brancas do tamanho de uma bola, e uma detecção chegou a ver 27 bolas. Uma
detecção assim é descartada inteira e a anterior continua valendo.

## 6. Leitura da linha-guia

O jogo desenha a guia como um traço reto com miolo branco (~4 px no quadro nativo, canais ≥ 220)
e contorno preto (~2 px de cada lado). Ela sai da borda da branca e vai até a tabela ou até a
bola-fantasma. Do lado oposto fica o efeito do taco: no taco padrão, um raio ciano claro, nem
branco puro nem contínuo. `detectaMira` faz a leitura em duas etapas.

**6.1 Votação angular.** São 720 raios (passo de 0,5°) a partir do centro da branca, de `1,15R`
até `16R`. Ao longo de cada raio, um ponto vale se:

1. é miolo: `min(R,G,B) ≥ 170` e `max − min ≤ 50`;
2. tem contorno escuro **dos dois lados** na perpendicular, entre `0,09R` e `0,36R`. O teste é
   absoluto (`max ≤ 100`) ou relativo (`≤ 0,75 ×` o brilho do feltro medido a `0,6R`). O critério
   relativo existe porque a captura AirPlay borra o contorno para `max ≈ 120` com o feltro em
   ~215.

O contorno bilateral é o que separa a guia do halo e da mão da bola na mão, que são claros mas
não têm contorno. A primeira ocorrência pode começar até `1,5R` depois do início (a mão cobre a
raiz da guia). São tolerados `0,18R` de falhas seguidas (artefato JPEG, número de outra bola).
Se o traço quebrar ainda na zona da mão, a busca recomeça. O ângulo vencedor é o de maior trecho
contínuo, que precisa ter no mínimo `1,5R`.

**6.2 Ajuste subpixel.** Para cada `t` ao longo da direção votada, a perpendicular é amostrada em
`s ∈ [−0,27R ; +0,27R]` com passo de 0,5 px, por interpolação **bilinear** da claridade acromática
(`min(R,G,B)`, ou zero se `max−min > 70`). Só contam as amostras dentro de 45 níveis do pico do
corte, ou seja, só o miolo. Com o feltro claro da captura, pesar o perfil inteiro puxava a reta
para o ângulo grosseiro da votação. Cortes com pico abaixo de 150 são descartados. O centro
ponderado `s(t)` de cada corte entra em um ajuste por mínimos quadrados:

$$ s = a + b\,t \quad\Rightarrow\quad \theta = \theta_0 + \arctan b $$

A margem final de `0,8R` (bola-fantasma, deflexões) fica fora do ajuste. Se o trecho útil for
menor que `5R`, usa-se a **reta ancorada** no centro da branca (`a = 0`, `b = Σts/Σt²`). Com ~2R
de guia, a inclinação livre chegou a errar 2°, e o centro da bola dá um ponto firme a ~1R do
traço. A reta ancorada só vale se o resíduo médio dela não passar o da reta livre em mais de
0,1 px. O resíduo `Σ|s − (a+bt)|/n` sai junto com a direção.

O parâmetro `setor` restringe a votação a ±N° de uma direção esperada. Com ele, a mesma função
lê as linhas curtas que o jogo desenha saindo de outras bolas (seção 7).

## 7. Leitura do contato desenhado pelo jogo

A posição detectada das bolas erra de 1 a 2 px. Ao longo de uma batida isso vira de 2° a 13° na
direção da bola alvo, o que se mediu numa gravação de teste. Então, quando o jogo desenha o
contato, o sistema lê o desenho em vez de calculá-lo (`leContato`):

1. **Correção lateral da origem.** A mediana do deslocamento lateral do miolo da guia é medida
   entre `1,5R` e `4,5R`, com janela de `±0,6R` e passo de 0,25 px. Medições com mais de 16
   amostras brancas são descartadas (é bola ou mão, não guia). Com a bola na mão, o ícone da mão
   deforma a branca e o centro detectado sai ~3 px da linha. Sem essa correção, o acompanhamento
   perdia a guia logo no começo.
2. **Fim da guia.** O miolo é seguido a partir de 80% do comprimento lido, com tolerância de falha
   de `0,35R`.
3. **Anel da bola-fantasma.** A busca grossa varre `t ∈ [fim−1,5R ; fim+2,5R]` × `l ∈ ±0,4R` com
   passo de 0,5 px e 24 pontos no contorno. A busca fina varre ±1,5 px com passo de 0,125 px e
   48 pontos. A nota é a fração do contorno com cor de anel: branco, ou o vermelho
   `R ≥ 130 ∧ max(G,B) ≤ 60` que o jogo usa para bola proibida. A nota é **zerada se o miolo (raio
   `0,45R`) passar de 70% de cor**, porque anel é oco e bola é cheia. Como o traço do anel tem
   espessura, vários centros empatam na nota máxima; o centro final é o **centroide do platô**
   (nota ≥ máx − 0,01), e não o primeiro ponto. Exige-se nota ≥ 0,75.
4. **Bola atingida.** As candidatas são as bolas à frente do anel ao longo da guia, com
   `|‖b − f‖ − 2R| ≤ 0,6R`, ordenadas pelo ponto de impacto analítico. Numa tacada de raspão, 1 px
   de erro na bola vira 2 px ao longo da guia; por isso o teste de seleção é a distância ao anel,
   e não o impacto calculado.
5. **Direção da bola alvo.** É percorrida a primeira candidata, na ordem de encontro, cuja linha
   curta (lida por `detectaMira` com `setor = ±25°` em volta de `f→b` e alcance de `8R`) concorde
   com `f→b` dentro de 10°. Num aglomerado, duas ou três bolas encostam no anel e a linha branca
   desloca o centro detectado; só a bola atingida tem a linha. Se nenhuma tiver linha (anel
   vermelho), vale a candidata de menor erro de toque, com direção `f→b`.

O resultado `ContatoDoJogo { fantasma, alvo, direcaoAlvo }` substitui a interseção raio-círculo
em `calculaMira`. A física só prolonga a partir do que o jogo desenhou.

## 8. Leitura de reserva pelo taco

Quando a guia não dá leitura (branca encostada numa bola ou na tabela, ou a mão cobrindo a raiz
da guia), `detectaTaco` estima o eixo pelo taco desenhado atrás da branca. O método não depende
do visual do taco: o taco elétrico é ciano claro, com matiz e saturação de feltro, então
segmentar por cor não serve.

- **Máscara de contraste local:** `max_c |I_c − μ_c(janela 2,5R)| ≥ 40`, com médias por imagem
  integral, calculada só numa caixa em volta da branca.
- **Votação** em passos de 1°, de `1,6R` a `12R`. Para cada ângulo, mede-se a ocupação e o
  contraste com a ocupação média de 8° a 16° de cada lado. Uma tabela ou um aglomerado ocupam uma
  faixa larga de ângulos; o taco é estreito. Exige-se ocupação ≥ 0,5, contraste ≥ 0,3 e ≥ 4R de
  amostras dentro da imagem.
- **Ajuste fino** por eixo principal dos pixels marcados numa faixa de `±0,6R`, ancorado no
  centro da branca (o jogo alinha o taco com o centro).
- **Confirmação temporal** (`ConfirmaTaco`): a direção só é publicada depois de 3 leituras
  seguidas dentro de 2°. Um falso positivo (sombra, bola rolando) raramente se repete no mesmo
  ângulo.

## 9. Estado temporal: mesa parada e estabilização

**Mesa parada.** O quadro vira cinza com pesos inteiros que aproximam BT.601. `DetectorMesaParada`
compara cada quadro com o anterior pela diferença absoluta média, numa versão reduzida a 1/8.
Abaixo de 2 níveis de cinza por 4 quadros seguidos, a mesa é considerada parada.

**Política de detecção no worker.**

- As bolas são detectadas quando `mesaParada ∨ mirando`, no máximo a cada 500 ms. Durante a mira,
  a guia e o taco mexem na imagem mas as bolas não; sem essa regra, valeria a detecção de quando
  as bolas ainda rolavam devagar, e a previsão atravessava bolas que já estavam em outro lugar.
- Durante a mira, uma detecção sem branca (o taco a cobre) não substitui a anterior.
- Movimento sem guia e sem taco é classificado como tacada: a branca de referência é invalidada e
  a próxima detecção é forçada assim que a mesa parar.

**Estabilização da direção.** `EstabilizadorMira` não usa média móvel: a leitura já erra menos de
0,1°, e qualquer filtro passa-baixa só atrasaria a linha quando o jogador gira a mira. Mudanças
abaixo da zona morta de 0,1° são ignoradas, a linha não treme com o ruído do codec e as mudanças
acima dela valem no mesmo quadro. A retenção de 250 ms cobre quadros isolados sem guia (brilho do
taco, notificação).

## 10. Modelo físico

Todo o modelo trabalha em pixels do quadro, com direções unitárias.

**10.1 Traçado de raio (`tracaRaio`).** A partir do centro da branca, a cada segmento:

- primeira bola pela interseção raio-círculo com raio `2R` (soma dos raios). Resolve
  `|o + t·d − c|² = (2R)²` pela menor raiz não negativa; origem já dentro do círculo devolve
  `t = 0` se o raio vai na direção do centro e nada se ele se afasta;
- saída do retângulo de rebote por `t = min(t_x, t_y)`, com um caso dedicado para canto
  (`|t_x − t_y| ≤ ε`), que inverte as duas componentes;
- se a bola vem antes da tabela, a trajetória termina em `bola`. Senão, se o impacto cai dentro
  do raio de captura de alguma caçapa, termina em `cacapa`. Senão reflete especularmente
  (`d_x ← −d_x` ou `d_y ← −d_y`) e continua até `maxTabelas` reflexões.

**10.2 Contato e bola alvo.** Com `n̂` a normal no contato (do desenho do jogo quando houver; se
não, `(c_alvo − fantasma)/‖·‖`), a bola alvo sai em `n̂`, conservando o momento linear de esferas
iguais, sem atrito entre bolas e sem efeito transferido.

**10.3 Branca depois do choque: rolamento.** No impacto, a branca perde a componente de velocidade
em `n̂` e fica com a tangente:

$$ \mathbf{v}_1 = \hat{\mathbf d} - (\hat{\mathbf d}\cdot\hat{\mathbf n})\,\hat{\mathbf n} $$

Mas ela chega rolando: `ωR = v` na direção de chegada. Esse giro não muda no choque. O deslize
relativo `v_1 − ωR·d̂ = −(d̂·n̂) n̂` é paralelo à normal, então a força de atrito dinâmico é
constante e aponta em `n̂` até o rolamento se restabelecer. Para uma esfera maciça
(`I = 2/5 mR²`), a velocidade final é:

$$ \mathbf{v}_f = \tfrac{5}{7}\,\mathbf{v}_1 + \tfrac{2}{7}\,\hat{\mathbf d} \;=\; \mathbf{v}_1 + \tfrac{2}{7}(\hat{\mathbf d}\cdot\hat{\mathbf n})\,\hat{\mathbf n} $$

Com velocidade inicial normalizada em 1, a trajetória durante o deslize é a parábola

$$ \mathbf{p}(\tau) = \mathbf{p}_0 + K\left(\mathbf{v}_1\,\tau + \tfrac12\,\hat{\mathbf n}\,\tau^2\right), \qquad \tau \in \left[0,\ \tfrac27\cos\varphi\right] $$

com `K = V²/(μg)`, em pixels, como **único parâmetro livre**. Depois disso, a branca segue em linha
reta na direção de `v_f`. Consequências diretas:

- na batida cheia (`v_1 = 0`), a branca acompanha a bola alvo a `2/7` da velocidade, em vez de
  parar;
- para um mesmo ângulo de corte, a forma da curva não muda e só escala com `V²`: uma tacada fraca
  vira quase na hora, uma forte anda pela tangente antes de curvar.

Na implementação (`curvaDeRolamento` + `seguePelaCurva`), a parábola é amostrada em 12 segmentos.
Cada segmento passa por `tracaRaio` com 0 tabelas, para detectar colisão com a tabela, uma bola
ou uma caçapa no meio da curva. A `Trajetoria` resultante marca `trechosCurva` para o desenho
tratar a curva como um único traço contínuo.

A força não é observável antes da tacada: a barra de força é puxada e solta em menos de 0,1 s.
Por isso `K` é calibrado empiricamente (seção 11.4) e desenhado como valor típico
(`alcanceRaios = 200`), junto com uma referência de tacada fraca (`fracaRaios = 15`) tracejada.

**10.4 Telefone (dois contatos).** `calculaTelefone` continua a previsão quando a bola alvo A
atinge outra bola B. B sai na linha dos centros no instante do contato; A sai pela tangente. O
telefone **amplifica erro**: deslocar a reta de A em `e` pixels gira B em aproximadamente:

$$ \delta_B \approx \frac{e}{2R\cos\alpha}, \qquad e = \sqrt{\left(\sqrt2\,\sigma_{pos}R\right)^2 + \left(L_A\,\sigma_\theta\right)^2} $$

- `σ_pos = 0,06R` é o p90 medido do erro lateral do centro detectado (0,85 px com R ≈ 10 px), e o
  fator `√2` é porque A e B contribuem independentes;
- `σ_θ` vale 0,5° quando a direção de A vem da linha do jogo e 1,5° quando vem da conta;
- `L_A` é o caminho de A até B;
- `cos α` é limitado por baixo em 0,25 (num raspão a abertura satura).

A meia-abertura fica entre 1° e 15°. O leque `±δ_B` é traçado como duas trajetórias de borda. B
só é marcado como "entra" se a trajetória central **e** as duas bordas terminam na mesma caçapa.
Acima de 8°, B é desenhado tracejado e sem cor de acerto: só uma ideia da direção (com batidas
de raspão ou com A andando muito até B, metade dos telefones de uma gravação passou de 10°). B
não reflete em tabela (`tabelas = 0`): sem saber a força, B costuma parar antes da segunda
tabela que a física pura prevê.

## 11. Precisão medida

Os números abaixo vêm de gravações reais do modo treino, tanto da captura AirPlay crua (sem as
linhas do app) quanto de gravações do app. As gravações ficam fora do Git. O gabarito é sempre o
que o próprio jogo desenha, ou o movimento real das bolas rastreado quadro a quadro.

### 11.1 Detecção

| Grandeza                                                                 | Mediana | p90     |
| ------------------------------------------------------------------------ | ------- | ------- |
| Erro lateral do centro detectado da bola                                 | 0,29 px | 0,85 px |
| Discordância entre duas leituras da direção da bola alvo (linha do jogo) | 0,29°   | 1,22°   |
| Ruído da direção da guia nas fixtures                                    | < 0,05° | —       |

Um refinamento de centro por ajuste de círculo em subpixel foi implementado, medido e
**descartado**: piorou o erro em relação ao centroide do componente.

### 11.2 Contato

- Leitura do anel e da bola atingida: 125 de 126 contatos numa gravação. O único erro foi uma bola
  realmente ambígua num aglomerado. Em outra gravação, 200 contatos foram lidos.
- Bola na mão (mão por cima da branca): corrigida pela mediana lateral da seção 7.1.

### 11.3 Tabelas

O jogo não desenha a reflexão, mas desenha o anel da bola-fantasma encostado na tabela. Contra 60
desses anéis, o erro perpendicular p90 do ponto de rebote caiu de **1,3 px** para
**0,13–0,19 px** depois do `ajusteRebote` por lado.

### 11.4 Branca depois do choque

Uma gravação crua de 445 s (~52 fps em média, 1130×614) teve 18 tacadas detectadas pelo início do
movimento da branca. Cada uma foi rastreada a 60 fps pelo próprio `detectaBolas`. A direção de
chegada e o centro da bola-fantasma foram reconstruídos pelo início do movimento da bola alvo, e
`K` foi ajustado por tacada minimizando o RMS da distância dos pontos observados até a curva +
reta (busca em grade, `K ∈ [0, 600]R`). Seis tacadas tiveram rastreamento limpo:

| Modelo para a branca depois do choque  | Erro RMS médio |
| -------------------------------------- | -------------- |
| Tangente pura (modelo clássico de 90°) | 3,8 px         |
| Rolamento, `K = 40R`                   | 8,3 px         |
| **Rolamento, `K = 200R`**              | **2,2 px**     |

O melhor `K` por tacada variou de ~70R a ~300R, o que é coerente com `K ∝ V²`. Numa tacada fraca
de outra gravação, a branca virou para `v_f` em menos de 1R, e a direção final medida bateu com
`5/7·v_1 + 2/7·d̂` dentro de ~3°. Esse é um caso de teste no Vitest.

### 11.5 Bola alvo, conferida contra o movimento real

Foram montadas imagens de rastro: o mínimo de luminância dos quadros pós-tacada, porque as bolas
escurecem o feltro claro, com as linhas previstas no quadro da mira por cima. Em todas as tacadas
conferidas, a bola alvo seguiu a linha prevista até a caçapa ou a tabela.

## 12. Desempenho

O tempo de cada etapa aparece na barra de status com o debug ligado (`D`):
`bitmap · leitura · mira · bolas`.

| Medida (captura AirPlay, mesa calibrada)             | Valor típico                   |
| ---------------------------------------------------- | ------------------------------ |
| Taxa de análise                                      | 60 fps (limitada pela captura) |
| Latência por quadro, pedido → resposta               | 14–25 ms                       |
| Recorte + redução (GPU)                              | ~3 ms                          |
| Leitura da guia + contato                            | ~1–8 ms                        |
| Detecção de bolas (com a mesa parada, a cada 500 ms) | poucos ms em ~9 px de raio     |

Antes do recorte na GPU e do limite de 1280 px: 25 fps e até 90 ms por quadro. Nenhuma alocação
de quadro inteiro acontece na thread de UI.

## 13. Modelo de segurança do Electron

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`.
- Renderer de produção servido por um esquema próprio e privilegiado (`app://mira/...`) em vez de
  `file://`.
- `setWindowOpenHandler → deny` e `will-navigate → preventDefault`: a janela não navega nem abre
  outras.
- O preload expõe uma API mínima e tipada (`window.api`), sem `ipcRenderer` cru.
- Todo `ipcMain.handle` passa por `protegido()`, que recusa chamadas cuja origem não seja o
  próprio renderer (`app://mira/`). Os argumentos chegam como `unknown` e são validados no main.
  Nomes de calibração seguem `^[a-z0-9][a-z0-9-]{0,39}$` antes de qualquer acesso ao disco, o que
  impede travessia de caminho.
- A captura de tela é concedida janela a janela pelo main (`setDisplayMediaRequestHandler`), só
  para a fonte que o usuário escolheu.
- `Content-Security-Policy` no HTML: `default-src 'self'`, `script-src 'self'`,
  `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, mídia e imagens só de
  `self`/`blob:`. O `style-src` aceita `'unsafe-inline'` só porque o Vite injeta CSS por `<style>` em
  desenvolvimento. No código do app, estilo inline é proibido pelo lint (`el.style.x =` e
  `setAttribute('style', …)`).

## 14. Engenharia: tipos, lint, testes, fixtures

- **TypeScript 6 strict** em quatro projetos (`tsconfig.{node,web,worker,nucleo}.json`), com
  `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `isolatedModules`,
  `noImplicitOverride`, `noImplicitReturns` e `noUnused{Locals,Parameters}`. O projeto
  `nucleo` não tem `lib` de DOM nem tipos de Node.
- **ESLint** (`typescript-eslint` strict + stylistic):
  - `consistent-type-imports`;
  - proibição de estilo inline;
  - `no-restricted-imports` no núcleo, que barra `electron`, `node:*`, `fs`, `path`,
    `**/renderer/**` e `**/main/**`. O isolamento do núcleo é garantido pelo lint, além da
    convenção.
- **Prettier**: sem ponto e vírgula, aspas simples, largura 100.
- **Vitest** sobre o núcleo: geometria (interseções, reflexão em canto), traçado de raio,
  `calculaMira` com e sem o contato do jogo, rolamento (direção final, escala `K`, colisão no meio
  da curva, o caso medido da tacada fraca), telefone (abertura, índice de B, encostadas),
  calibração, estado da mesa, estabilizador, e detecção de bolas, guia, contato, taco e tela do
  jogo contra **fixtures reais** com gabarito.
- **Fixtures**: quadros JPEG/PNG do modo treino (`tests/fixtures/treino/`) e da captura AirPlay
  (`tests/fixtures/airplay/`), cada conjunto com o JSON de gabarito (centros das bolas, ângulo da
  guia) e a calibração. Os testes de detecção passam o quadro por `prepararAnalise`, o mesmo
  recorte e a mesma escala do app.
- **Ferramentas** (`tools/`, via `tsx`):
  - `depurar-bolas.ts` e `depurar-mira.ts` rodam o núcleo em quadros e salvam imagens anotadas;
  - `gerar-gabarito-*.ts` produzem os gabaritos das fixtures;
  - `imagens.ts` faz a E/S PNG/JPEG para `ImagemRGBA`.
- **Gravação para medição** (`G`): grava a captura crua em WebM VP9 a 16 Mbit/s, sem as linhas do
  app. Com elas, não dá para saber onde estava a guia do jogo. A taxa é alta porque o miolo da
  guia tem poucos pixels e não pode sumir na compressão.
- **Gravação de demonstração** (`V`): compõe vídeo e linhas num `OffscreenCanvas` com
  `captureStream(30)`, só com `drawImage`, sem readback de pixels. Grava em MP4/H.264 quando o
  Chromium suporta e em WebM caso contrário.

Antes de qualquer entrega: `npm run check` (typecheck dos 4 projetos, lint, Prettier, testes) e
`npm run build`.

## 15. Build, execução e operação

**Requisitos.** Windows 10/11; Node.js ≥ 22.18; para uso ao vivo, um receptor AirPlay que abra
uma janela.

```bash
npm install
npm run dev        # electron-vite com HMR
```

| Comando                       | Efeito                                                             |
| ----------------------------- | ------------------------------------------------------------------ |
| `npm test`                    | Vitest (núcleo + fixtures)                                         |
| `npm run typecheck`           | `tsc` nos projetos main, web, worker e núcleo                      |
| `npm run lint`                | ESLint em `src/`, `tests/`, `tools/` e configs                     |
| `npm run check`               | typecheck + lint + Prettier + testes                               |
| `npm run build` / `npm start` | build de produção / execução dele                                  |
| `npm run dist`                | `dist/assistente-de-mira-<versão>.exe` portátil (electron-builder) |

**Espelhamento.** O receptor de referência é o [UxPlay](https://github.com/FDH2/UxPlay). No
Windows ele precisa ser compilado (MSYS2 + Bonjour SDK + GStreamer). Libere 7000, 7001 e 7100
(TCP/UDP) **só no perfil de rede Privada** e rode com `-s 1920x1080`. LonelyScreen e AirServer
também servem: qualquer receptor com janela própria funciona. Cabo USB com o Personal Hotspot do
iPhone reduz bastante a latência em relação ao Wi-Fi.

**Operação.**

1. **Abrir vídeo** (`.mp4` ou print) ou escolher a janela do receptor e **Capturar janela**.
2. **A** calibra automaticamente pelo retângulo da tela do jogo (modo treino). **C** abre a
   calibração manual: dois cantos da área jogável, centro e borda de uma bola, e um nome. Ela é
   salva em disco, por skin de mesa.
3. A branca, as bolas, a guia e o contato são lidos sozinhos. Sem guia, a mira segue o mouse;
   **B** posiciona a branca à mão.

| Tecla       | Função                                                                  |
| ----------- | ----------------------------------------------------------------------- |
| `1` `2` `3` | número de tabelas da branca                                             |
| `T`         | telefone (segundo contato, com leque de incerteza)                      |
| `D`         | debug: retângulo de rebote, caçapas, bolas detectadas, tempos por etapa |
| `G`         | grava a captura crua (medição)                                          |
| `V`         | grava a demonstração (vídeo com as linhas)                              |
| `Espaço`    | pausa o vídeo                                                           |
| `Backspace` | desfaz o último clique da calibração                                    |
| `Esc`       | cancela / fecha painel                                                  |
| `F11`       | tela cheia                                                              |
| `?`         | painel com todos os atalhos                                             |

## 16. Estrutura do repositório

```
src/
  main/        processo principal: janela, esquema app://, IPC protegido, desktopCapturer,
               calibrações em disco
  preload/     ponte mínima e tipada (window.api)
  shared/      contratos do IPC
  renderer/
    captura/   FonteDeQuadros (arquivo, janela), gravação crua e de demonstração
    pipeline/  ClientePipeline (GPU crop/resize, VideoFrame, contrapressão), mensagens
    worker/    pipeline.worker.ts: ponte canvas ↔ núcleo
    desenho/   renderização das trajetórias, leque, debug
    calibracao/ assistente de calibração manual
    tela/      coordenadas tela ↔ quadro, utilitários de DOM
  nucleo/      TypeScript puro
    imagem/    RGBA, recorte, redução por caixa, cinza, HSV, morfologia, CCL, chanfro 3-4
    deteccao/  tela do jogo, análise, bolas, guia, contato, taco, mesa parada, estabilizador
    fisica/    geometria, traçado de raio, contato, rolamento, telefone
    calibracao.ts, config.ts (todos os limiares, cada um com a medição de origem)
tests/         Vitest; fixtures/ com quadros reais e gabaritos
tools/         CLIs de depuração e geração de gabarito (tsx)
gravacoes/     gravações de teste (fora do Git)
```

## 17. Limitações conhecidas

- **Força e efeito não são observáveis.** A curva da branca usa o `K` típico medido. Com efeito
  (giro), `ωR ≠ v·d̂` e a direção final muda; o modelo assume tacada sem efeito.
- **Bola alvo sem atrito bola-bola.** O _throw_ (desvio por atrito entre as bolas) não é modelado.
  No primeiro contato a direção vem da linha que o jogo desenha; no telefone, ele entra só como
  parte do erro.
- **Raios de captura das caçapas** (`2,2R` / `1,8R`) são estimativas ainda não validadas
  quantitativamente contra encaçapadas de raspão.
- **Calibração automática** existe só para a tela do modo treino no formato do iPhone 16
  (2556×1180). Outras proporções usam a calibração manual.
- **Rastreamento para medição** (seção 11.4) perde a branca em parte das tacadas muito rápidas
  (> 250 R/s). Esses casos ficaram fora da calibração de `K`.

A documentação de estudo, as decisões de arquitetura (ADRs) e o backlog ficam fora do
repositório.
