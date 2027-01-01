-- Fitness Pro: auditoria de seguranca (2027-01-01).
-- Rodar UMA vez no SQL Editor do Supabase, no projeto do Fitness Pro.
-- Pode rodar mesmo se a 004 ainda nao rodou (inclui os grants dela).
-- Nao apaga dados. Se existir mais de um MASTER (owner), para com erro
-- claro antes de mudar qualquer coisa: resolva manualmente qual conta
-- e o MASTER, remova o papel owner das outras e rode de novo.
begin;

do $$
declare
  owners integer;
begin
  select count(*) into owners from public.user_roles where role = 'owner';
  if owners > 1 then
    raise exception 'Existem % contas com papel owner. Deixe apenas o MASTER e rode a migration 005 de novo.', owners;
  end if;
end $$;

-- 1) MASTER unico: no maximo uma linha com role = 'owner'.
create unique index if not exists user_roles_single_owner_idx
  on public.user_roles (role) where role = 'owner';

-- 2) Registro da confirmacao de pagamento na aprovacao do cadastro.
alter table public.registration_requests
  add column if not exists payment_confirmed_at timestamptz,
  add column if not exists payment_confirmed_by uuid references auth.users(id) on delete set null;

-- 3) Leitura de profiles/subscriptions: dono da conta ou MASTER.
--    Antes, qualquer papel de equipe (admin/support) lia todo mundo.
drop policy if exists "profile_select_own_or_staff" on public.profiles;
drop policy if exists "profile_select_own_or_owner" on public.profiles;
create policy "profile_select_own_or_owner" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_owner());

drop policy if exists "subscriptions_read_self_or_staff" on public.subscriptions;
drop policy if exists "subscriptions_read_self_or_owner" on public.subscriptions;
create policy "subscriptions_read_self_or_owner" on public.subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_owner());

-- 4) Registros filhos conferem o pai: exercicio so no plano do proprio
--    usuario, serie so na sessao do proprio usuario, sessao so aponta
--    para plano proprio (ou nenhum).
drop policy if exists "workout_exercises_own" on public.workout_exercises;
create policy "workout_exercises_own" on public.workout_exercises
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.workout_plans p
                where p.id = plan_id and p.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.workout_plans p
                where p.id = plan_id and p.user_id = (select auth.uid()))
  );

drop policy if exists "workout_sets_own" on public.workout_sets;
create policy "workout_sets_own" on public.workout_sets
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.workout_sessions s
                where s.id = session_id and s.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.workout_sessions s
                where s.id = session_id and s.user_id = (select auth.uid()))
  );

drop policy if exists "workout_sessions_own" on public.workout_sessions;
create policy "workout_sessions_own" on public.workout_sessions
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and (plan_id is null or exists (select 1 from public.workout_plans p
                where p.id = plan_id and p.user_id = (select auth.uid())))
  )
  with check (
    user_id = (select auth.uid())
    and (plan_id is null or exists (select 1 from public.workout_plans p
                where p.id = plan_id and p.user_id = (select auth.uid())))
  );

-- 5) RLS ligado em tudo (reafirma, nao muda dado).
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.workout_plans enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.workout_sets enable row level security;
alter table public.meals enable row level security;
alter table public.water_logs enable row level security;
alter table public.user_goals enable row level security;
alter table public.body_measurements enable row level security;
alter table public.fitness_state enable row level security;
alter table public.registration_requests enable row level security;

-- 6) Grants minimos (inclui o endurecimento da 004).
revoke all on public.profiles, public.user_roles, public.subscriptions,
  public.workout_plans, public.workout_exercises, public.workout_sessions,
  public.workout_sets, public.meals, public.water_logs, public.user_goals,
  public.body_measurements, public.fitness_state, public.registration_requests
  from public, anon;

revoke all on public.profiles, public.user_roles, public.fitness_state,
  public.registration_requests from authenticated;
grant select, update (full_name, birth_date, sex) on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select on public.fitness_state to authenticated;
grant select on public.subscriptions to authenticated;
grant select, insert, update, delete on public.workout_plans, public.workout_exercises,
  public.workout_sessions, public.workout_sets, public.meals, public.water_logs,
  public.user_goals, public.body_measurements to authenticated;

grant select, insert, update, delete on public.profiles, public.user_roles,
  public.subscriptions, public.workout_plans, public.workout_exercises,
  public.workout_sessions, public.workout_sets, public.meals, public.water_logs,
  public.user_goals, public.body_measurements, public.fitness_state
  to service_role;
grant select, insert, update on public.registration_requests to service_role;

-- 7) Funcoes: has_staff_access nao e mais usada por policy nenhuma;
--    authenticated nao precisa executar. is_owner e save_fitness_state sim.
revoke all on function public.has_staff_access() from public, anon, authenticated;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;
revoke all on function public.save_fitness_state(uuid, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_fitness_state(uuid, integer, jsonb) to authenticated;

commit;

-- Conferencia depois de rodar (opcional, so leitura):
-- select role, count(*) from public.user_roles group by role;
-- select policyname, tablename from pg_policies
--   where schemaname = 'public' order by tablename, policyname;
