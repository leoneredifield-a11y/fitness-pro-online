# Fitness Pro 7.0 — Plano

Planejamento de 2027-01-01. Nada aqui está implementado ainda; é o roteiro
para sair do documento JSON único por perfil sem perder dado de ninguém.

## Onde estamos (fato, código atual)

- Cada conta guarda tudo num documento JSON (`fitness_state.snapshot`),
  com revisão para evitar sobrescrita entre aparelhos.
- Limite de **8 MiB por perfil, incluindo fotos** em base64 dentro do JSON.
  Quem fotografa progresso toda semana bate no teto e para de salvar.
- Importar backup **substitui** os registros do perfil de destino.
- As tabelas relacionais da migration 001 (planos, sessões, séries,
  refeições, água, medidas) existem com RLS, mas o app não usa.
- Bucket privado `progress-photos` já existe (migration 001), com policy
  por pasta do usuário, mas o app não usa.

## Metas da 7.0

1. **Fotos fora do JSON** — Supabase Storage no bucket `progress-photos`,
   caminho `<user_id>/<foto>.jpg`, URL assinada de curta duração para exibir.
   O JSON guarda só a referência. Isso derruba o problema dos 8 MiB.
2. **Registros individuais** — treinos, refeições, água, sono e medidas
   viram linhas nas tabelas relacionais (reaproveitar as da 001, ajustando
   colunas que faltarem), com RLS dono-ou-MASTER conferindo o pai
   (migration 005 já deixou as policies prontas).
3. **Backup sem apagar** — importação com prévia (o que entra, o que já
   existe), mesclagem por data/id e nunca substituir sem confirmação
   explícita. Exportação continua JSON legível.
4. **Sincronização confiável** — fila offline por registro (não snapshot
   inteiro), conflito resolvido por registro com "última alteração vence"
   registrada, e rascunho local apagado no logout (já feito na 6.8+).

## Ordem sugerida (cada passo utilizável sozinho)

| Passo | Entrega | Risco |
|---|---|---|
| 1 | Fotos novas vão para o Storage; fotos antigas migram sob demanda ao abrir | Baixo — JSON antigo continua válido |
| 2 | Leitura dupla: app lê tabelas novas e cai para o JSON se vazio | Baixo |
| 3 | Escrita nas tabelas por domínio (água → sono → refeições → treinos) | Médio — um domínio por vez |
| 4 | Importação com prévia e mesclagem | Médio |
| 5 | Aposentar o snapshot: JSON vira só exportação/backup | Alto — só com todos migrados e conferidos |

## Regras que não mudam

- Cadastro público do Supabase continua **fechado**: entra quem o MASTER
  aprova depois de confirmar o pagamento, via convite.
- MASTER único (migration 005) e leitura de dados de terceiros só dele.
- Plano gratuito sem cartão (Render Free + Supabase Free): conferir limites
  de Storage/banda do plano antes do passo 1 e comprimir foto no cliente
  (máx. ~1600px, JPEG) para caber.
- Nenhuma migração de dado sem backup exportado antes e conferência
  conta a conta.

## Fora do escopo da 7.0

- App nativo nas lojas (o PWA cobre).
- Pagamento dentro do app (confirmação continua manual pelo MASTER).
- IA de treino/dieta automática.
