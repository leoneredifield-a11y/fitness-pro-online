# Changelog — Fitness Pro

Registro de versões e mudanças. Datas no fuso America/Sao_Paulo.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Não lançado]

### Adicionado
- **Liberação MASTER de treino também**: a caixinha **Treino liberado**
  entrou ao lado de TAF/dieta em **Dados → Gerenciar usuários** — cada
  tópico liga/desliga separado (ex.: aluno só com dieta e TAF, sem
  treino). Sem liberação, a aba **Treinos** fica 🔒 com o aviso para
  pedir ao MASTER; conta nova nasce sem treino/TAF/dieta e quem já
  usava continua liberado. Migration
  `008_liberacao_treino_taf_dieta.sql` (opcional, substitui a 007).
  SW v26.
- **Liberação MASTER de TAF e dieta**: em **Dados → Gerenciar usuários**,
  o MASTER liga/desliga por aluno **TAF liberado** e **Dieta liberada**
  (gravado em `app_metadata`, que só o servidor altera). Sem liberação, o
  aluno vê a aba com 🔒 e o aviso para pedir liberação ao MASTER, com o
  conteúdo oculto; os outros tópicos seguem liberados para todos e o
  MASTER sempre vê tudo. Contas novas convidadas pelo app nascem sem TAF
  e sem dieta; quem já usava continua liberado até o MASTER desligar.
  A migration `007_liberacao_taf_dieta.sql` (opcional, rodar uma vez no
  Supabase) barra também a gravação direta pela API, preservando os
  dados antigos. SW v25.
- **Foto do treino concluído com marca d'água**: ao marcar todos os
  exercícios ou registrar em **Concluir treino selecionado**, aparece o
  card **📸 Foto do treino concluído 💀** com **Tirar foto agora**
  (câmera) e **Escolher da galeria**. A imagem ganha, no próprio
  aparelho (canvas, sem enviar para servidor), marca d'água
  **FITNESS PRO · Treino concluído 💀**, caveira, nome do treino,
  quantidade de exercícios e **data e hora** em pt-BR, com prévia e
  botões **Salvar imagem** e **Compartilhar**, faixa inferior
  liquid glass **FITNESS PRO 💀 TREINO CONCLUÍDO**. SW v24.
- **Caixinha caveira no treino**: na lista de exercícios da aba Treinos, a
  caixinha de concluir ficou maior (38px, fácil de tocar no celular), em
  vidro grafite com borda laranja neon; ao marcar o exercício como
  concluído, aparece uma **caveira 💀** dentro da caixa com brilho laranja,
  no lugar do check comum, e o nome do exercício acende em laranja. Os
  botões **Concluir série/exercício** do modo enxuto e o selo **TREINADO
  HOJE** do mapa muscular também trocam o ✓ por 💀. Rotina diária e demais
  checkboxes seguem como estavam. SW v22.
- **Virada 2027 com fogos**: ao abrir o app na janela da virada
  (31/12/2026 a 07/01/2027), tela festiva Caveira com o ano **2027** em
  destaque e fogos animados em canvas, uma vez por dia, com botão
  **Entrar** (não bloqueia o login; fecha também com Esc/toque fora e
  sozinha em 12s). Quem usa movimento reduzido vê a tela sem animação.
  Prévia manual com `?fogos=2027`. SW v19.
- **Aba Fotos com câmera**: botão **Tirar foto agora** (abre a câmera do
  celular) e **Escolher da galeria**, com prévia antes de salvar. Salvar
  sem foto orienta em vez de travar. Comparar evolução fica desabilitado
  com explicação até ter 2 fotos salvas. SW v17.
- **Inspiração fitness sem rosto cortado**: tiles em proporção 4/5 com foco
  no rosto de cada Caveira (masculino/feminino), sem altura fixa que
  cortava a cabeça no celular e no desktop. SW v16.
- **Push na tela de bloqueio (app fechado)**: remetente e agendador Web
  Push no servidor usando a migration 006. A chave privada VAPID é derivada
  no servidor do segredo já presente no ambiente (ou de
  `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`, se configuradas) —
  nunca vai para o cliente nem para o repositório. Agendador a cada minuto
  enquanto o servidor está acordado, no fuso do aparelho de cada usuário;
  no Render Free pode atrasar se o servidor estiver dormindo (treino com
  até 3h de atraso, depois desiste). Rotas autenticadas de assinar, cancelar
  e testar; assinatura morta (404/410) é apagada. SW v15.
- **Modo treino enxuto (3 segundos)**: no topo da aba Treinos, um exercício
  por vez em liquid glass Caveira — nome grande, reps da série em número
  gigante, última carga registrada, próximo passo e botões grandes de
  concluir série/exercício e descanso de 1:30 com vibração no fim. SW v14.
- **Lembretes de água e treino**: card na Visão geral (liquid glass) com
  intervalo e janela de horário para água, horário e dias da semana para
  treino, permissão, botão de teste e status por plataforma (Android/iPhone).
  Lembrete local via service worker + aviso na tela; clique abre a aba certa.
  Web Push com app fechado ficou gated: migration 006 pronta e interface
  honesta enquanto ela e as chaves VAPID não forem ativadas. SW v13.
- **Página inicial em liquid glass**: vidro líquido translúcido com blur,
  saturação, bordas luminosas, reflexos e profundidade na Visão geral,
  mantendo Caveira preto/grafite e laranja neon, legibilidade no celular
  e fallback sem backdrop-filter. SW v12.
- **Dashboard da Visão geral** redesenhado pelo time de marketing: hierarquia
  clara, números grandes tabulares, vidro contido e luz ambiente laranja neon
  sutil, mobile primeiro. Funções e dados reais preservados.
- **Atributos do atleta** (Força, Resistência e Constância) na Visão geral,
  calculados só dos registros reais: cargas, melhores marcas do TAF contra
  as metas do usuário e dias treinados em 28 dias. Sem registro, mostra
  "sem registro" em vez de inventar número.
- **Alerta de aluno sumido** na área do MASTER: alunos confirmados sem
  treino registrado há 3/7/14/30 dias, só com nome, e-mail e dias desde o
  último treino.
- **Treino de hoje em destaque** logo no topo da Visão geral.

### Segurança
- Aprovação de solicitação de cadastro agora exige marcar **Pagamento
  confirmado** na tela do MASTER e o servidor recusa aprovar sem isso
  (`paymentConfirmed: true`). Com a migration 005 rodada, fica registrado
  quem confirmou e quando.
- Logout e troca de conta apagam os rascunhos locais (`fitnessPro_draft_*`)
  do aparelho.
- Limite de solicitações usa o IP real do cliente (primeiro da cadeia
  `x-forwarded-for`), não o IP do proxy do Render — o limite deixou de ser
  global para todo mundo.
- Migration `005_seguranca_master_unico.sql` pronta para rodar no Supabase:
  MASTER único, leitura de perfis/assinaturas só do dono ou do MASTER,
  registros filhos conferindo o pai e grants mínimos.

### Adicionado
- Testes automáticos no GitHub Actions a cada push na `main` e em pull
  request (`.github/workflows/test.yml`), incluindo testes de segurança.
- `docs/PLANO-7.0.md` com o planejamento da próxima versão.

## [6.8] — 2026-12-31

### Adicionado
- Aba **Execução**: cards dos 6 exercícios principais (agachamento, supino,
  remada, desenvolvimento, rosca, tríceps) com passo a passo, erros comuns
  e espaço reservado para o vídeo de demonstração.
- PWA instalável completo: botão **Instalar app**, atalhos do ícone
  (Treino de hoje, Registrar hidratação, Minha evolução) e cache offline
  só da casca do app.
- **Me motive**: 120 frases em 6 categorias, frase do dia e favoritas.
- **Painel do Atleta**: prontidão, sono manual, fadiga por grupo muscular
  e semana planejada.
- Solicitação pública de acesso com aprovação do MASTER e convite por
  e-mail (cadastro público do Supabase fechado).
- Mapa de músculos masculino e feminino, TAF e plano Hadassa A+.

### Corrigido
- Auditoria completa de 2026-12-28: datas locais, streak, cache do
  service worker, títulos cortados, mapa duplicado e validações.

## [6.0] — 2026-11-25

- Versão inicial publicada no repositório.
