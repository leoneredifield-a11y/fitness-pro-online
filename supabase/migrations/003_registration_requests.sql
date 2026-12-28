-- Fitness Pro 6.8: solicitações públicas de cadastro.
-- A tabela só é acessível pelo servidor com a chave secreta (service_role).
-- Nenhum acesso para anon/authenticated: sem políticas de RLS para eles.

create table if not exists public.registration_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  email text not null check (email = lower(email) and char_length(email) <= 254),
  training_access text not null check (training_access in ('male', 'female')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- Uma solicitação pendente por e-mail.
create unique index if not exists registration_requests_pending_email_idx
  on public.registration_requests (email)
  where status = 'pending';

create index if not exists registration_requests_status_created_idx
  on public.registration_requests (status, created_at);

alter table public.registration_requests enable row level security;

revoke all on public.registration_requests from anon, authenticated;
grant all on public.registration_requests to service_role;
