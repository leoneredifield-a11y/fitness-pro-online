# Fitness Pro

Aplicação web em português. O Render serve a interface e as rotas administrativas em Node.js 24. O Supabase autentica as contas e guarda o estado de cada perfil. O acesso é por e-mail e senha. O Administrador Master gerencia contas por convite e aprova solicitações públicas de cadastro. Novos visitantes podem solicitar acesso na tela inicial; o acesso só é liberado após aprovação do Master e envio do convite por e-mail.

## 1. Configurar o Supabase

1. Crie ou selecione o projeto e mantenha a Data API habilitada. No SQL Editor, execute os arquivos em ordem:
   - `supabase/migrations/001_initial_schema.sql` para um projeto que ainda não recebeu o esquema original.
   - `supabase/migrations/002_online_fitness_state.sql` para adicionar a integração online.
   - `supabase/migrations/003_registration_requests.sql` para habilitar solicitações públicas de cadastro na versão 6.8.
   - `supabase/migrations/004_harden_grants.sql` para endurecer os grants.
   - `supabase/migrations/005_seguranca_master_unico.sql` para MASTER único, leitura só do dono ou do MASTER, registros filhos conferindo o pai e registro da confirmação de pagamento. Se houver mais de um `owner`, ela para com erro: deixe só o MASTER e rode de novo.
   Execute cada migração uma única vez, em ordem. A 005 inclui os grants da 004, então quem ainda não rodou a 004 pode rodar só a 005.
2. Em Authentication, habilite o provedor Email, configure uma senha mínima de 10 caracteres e desabilite o cadastro público se o acesso for apenas por convite.
3. Configure SMTP próprio no Supabase para enviar convites e links de recuperação aos usuários. Use os templates padrão de Invite e Reset Password, com `{{ .ConfirmationURL }}`. Desative rastreamento de cliques no provedor SMTP se ele reescrever links de autenticação.
4. Em Authentication → Users, crie a primeira conta e confirme o e-mail. Depois, no SQL Editor, substitua o e-mail abaixo pelo da conta administrativa e confirme que a consulta retornou o ID esperado.

```sql
insert into public.user_roles (user_id, role)
select id, 'owner'::public.app_role
from auth.users
where lower(email) = lower('admin@exemplo.com')
on conflict do nothing
returning user_id;
```

[Permissões da Data API](https://supabase.com/docs/guides/api/securing-your-api) · [SMTP no Supabase](https://supabase.com/docs/guides/auth/auth-smtp) · [Templates de e-mail](https://supabase.com/docs/guides/auth/auth-email-templates)

## 2. Publicar no Render

1. Coloque o conteúdo desta pasta na raiz de um repositório Git que o Render possa acessar. No Render, crie um Blueprint a partir do repositório. O `render.yaml` configura Node.js, build com `npm ci`, início com `npm start` e verificação em `/health`.
2. Nas variáveis do serviço, informe `SUPABASE_URL` com a URL do projeto, `SUPABASE_PUBLISHABLE_KEY` com a chave pública `sb_publishable_...` e `SUPABASE_SECRET_KEY` com a chave de servidor `sb_secret_...`. A chave de servidor fica nas variáveis do Render.
3. Em Authentication → URL Configuration no Supabase, configure **Site URL** com o endereço público gerado pelo Render, por exemplo `https://fitness-pro.onrender.com`. Em **Redirect URLs**, inclua o endereço exato com `/?senha=1`, por exemplo `https://fitness-pro.onrender.com/?senha=1`. Se usar domínio próprio, defina também `APP_URL` no Render com a origem final.
4. Abra `/health` na URL do serviço e confira `{"ok":true}`. Entre com a conta Master, convide uma conta de teste e confirme o recebimento do convite. Defina a senha, registre uma refeição e confira o mesmo registro em outro navegador. Teste a recuperação de senha e a exclusão dessa conta de teste pela tela Master.

[Blueprints do Render](https://render.com/docs/blueprint-spec) · [Chaves do Supabase](https://supabase.com/docs/guides/getting-started/api-keys) · [URLs de redirecionamento](https://supabase.com/docs/guides/auth/redirect-urls)

## Fitness Pro 6.8 — solicitação de cadastro

A tela inicial ganhou um formulário público de solicitação de acesso. O visitante informa nome, e-mail e área de treino (masculina ou feminina). A solicitação fica pendente; não cria usuário nem libera login automaticamente. O Master visualiza a fila em **Dados → Gerenciar usuários → Solicitações de cadastro**, marca **Pagamento confirmado** (o servidor recusa aprovar sem isso) e usa **Aprovar e enviar convite**. A conta só é criada pelo fluxo de convite do Supabase Auth.

**Treino, TAF e dieta são liberados pelo MASTER por aluno**, separadamente (Dados → Gerenciar usuários → caixinhas **Treino liberado** / **TAF liberado** / **Dieta liberada**, gravadas em `app_metadata` do Supabase Auth) — dá para liberar só dieta e TAF, sem treino. Conta nova convidada pelo app nasce sem os três; quem já usava continua liberado até o MASTER desligar. Os outros tópicos são liberados para todos. Opcional: rodar `supabase/migrations/008_liberacao_treino_taf_dieta.sql` uma vez (substitui a 007) para barrar também gravação direta pela API.

A tabela `public.registration_requests` é acessível somente pelo servidor com a chave secreta. A rota pública aplica validação de campos e limite de 5 solicitações por IP real do cliente a cada hora. O cadastro público do Supabase continua desabilitado: ninguém cria conta sem passar pela solicitação e pela aprovação do MASTER.

## Executar localmente

Com Node.js 24, copie `.env.example` para `.env`, informe as três variáveis do Supabase e execute:

```sh
npm ci
npm start
```

Abra `http://localhost:3000`. Para testar links de e-mail localmente, inclua `http://localhost:3000/?senha=1` na lista de redirecionamento do Supabase.

## Dados da versão anterior

Crie as contas por convite. Em cada perfil do HTML antigo, use **Exportar backup**. Importe esse JSON na conta correspondente da versão online e aguarde a confirmação de sincronização. A importação substitui os registros do perfil de destino. As senhas passam a ser definidas no Supabase Auth.

Os registros da interface são salvos como um documento JSON privado por conta, com revisão para evitar sobrescrita entre dispositivos. O limite é de 8 MiB por perfil, incluindo fotos JPG compactadas. Em caso de conflito de edição, exporte um backup das alterações locais antes de recarregar. A função de apagar dados da interface limpa o perfil, e a exclusão administrativa também remove a conta Auth.

## Instalar como aplicativo no celular (PWA)

O Fitness Pro é instalável direto do navegador, sem loja de aplicativos:

- **Android (Chrome):** abra o site e toque em **Instalar app** no aviso que aparece na tela (ou menu ⋮ → **Instalar app**).
- **iPhone (Safari):** abra o site, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.

Instalado, ele abre em tela cheia, com ícone próprio e atalhos (segurar o ícone): Treino de hoje, Registrar hidratação e Minha evolução. O cache offline guarda apenas a casca do app; dados da conta continuam no Supabase e exigem conexão para sincronizar.

## Notificações push (tela de bloqueio, app fechado)

Pré-requisitos: migration `006_push_subscriptions.sql` rodada no Supabase
do Fitness Pro e o app instalado no aparelho com permissão de notificação
(iPhone: iOS 16.4+ e app na Tela de Início).

Não é preciso configurar chave nenhuma: o servidor deriva o par VAPID do
segredo já presente no ambiente do Render. Para usar chaves próprias,
defina `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e opcionalmente
`VAPID_SUBJECT` (URL https ou mailto) no ambiente — a chave privada nunca
vai para o cliente nem para o repositório. Trocar a chave invalida as
assinaturas existentes; o app reassina sozinho na próxima abertura com
permissão concedida.

Limite honesto do plano gratuito: o agendador roda a cada minuto enquanto o
servidor está acordado. Se ele estiver dormindo na hora do lembrete, o
envio acontece quando acordar — treino com até 3h de atraso; depois disso,
o lembrete do dia é descartado. Sem promessa de entrega garantida.
