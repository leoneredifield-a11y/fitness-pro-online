-- Fitness Pro · migration 006: assinaturas de Web Push (lembretes com app fechado)
-- Rodar uma vez no SQL Editor do projeto Supabase do Fitness Pro.
-- Não apaga dado nenhum. Depois de rodar, configurar VAPID_PUBLIC_KEY /
-- VAPID_PRIVATE_KEY no Render para o push sair do servidor.
-- A chave privada VAPID nunca vai para o cliente nem para o repositório.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Sem policy para anon/authenticated: só o servidor (service_role) lê e grava.
revoke all on public.push_subscriptions from anon, authenticated, public;
grant select, insert, update, delete on public.push_subscriptions to service_role;
