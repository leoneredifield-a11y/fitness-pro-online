-- Fitness Pro: endurecer grants das tabelas/funcoes da migration 001.
-- Rodar uma vez no SQL Editor do Supabase. Nao altera dados nem policies.
begin;

revoke all on public.subscriptions, public.workout_plans, public.workout_exercises,
  public.workout_sessions, public.workout_sets, public.meals, public.water_logs,
  public.user_goals, public.body_measurements from public, anon;
grant select, insert, update, delete on public.workout_plans, public.workout_exercises,
  public.workout_sessions, public.workout_sets, public.meals, public.water_logs,
  public.user_goals, public.body_measurements to authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions, public.workout_plans, public.workout_exercises,
  public.workout_sessions, public.workout_sets, public.meals, public.water_logs,
  public.user_goals, public.body_measurements to service_role;

revoke all on function public.has_staff_access() from public, anon;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.has_staff_access() to authenticated;
grant execute on function public.is_owner() to authenticated;

-- registration_requests: minimo necessario (servidor usa service_role).
revoke all on public.registration_requests from public, anon, authenticated;
grant select, insert, update on public.registration_requests to service_role;

commit;
