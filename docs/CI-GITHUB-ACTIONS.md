# CI — testes automáticos (pendente de ativação)

O arquivo `.github/workflows/test.yml` está pronto no repositório local,
mas o app do GitHub usado para publicar não tem permissão de *workflows*
(403 ao criar a árvore), então ele ainda não subiu.

Para ativar, uma das opções:

1. No GitHub: **Add file → Create new file**, caminho
   `.github/workflows/test.yml`, cole o conteúdo abaixo e commit na `main`.
2. Ou conceda a permissão de workflows ao app e peça para publicar de novo.

Depois disso, cada push na `main` e cada pull request roda sintaxe + `npm test`.

```yaml
name: Testes

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: testes-${{ github.ref }}
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - name: Sintaxe do servidor e do cliente
        run: |
          node --check src/server.js
          node --check src/security.js
          node --check public/online.js
          node --check public/fitness-core.js
      - run: npm test
```
