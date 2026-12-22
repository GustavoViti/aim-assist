# Fixtures

Prints reais do jogo no **modo treino**, cada um com um gabarito JSON do mesmo nome:

```
mesa-londres-01.png
mesa-londres-01.json   { "mesa": "londres", "branca": {"x":..,"y":..}, "bolas": [...], "anguloMira": .. }
```

Como gerar: grave a tela do iPhone no modo treino, abra o `.mp4` no app, pause (Espaço) e exporte o frame. Mantenha os arquivos pequenos (PNG de um frame) e pelo menos duas skins de mesa diferentes. Os clipes inteiros ficam em `gravacoes/`, fora do Git.

Os testes de detecção (F4/F5) leem estes arquivos com `pngjs`.
