-- Fitness Pro: reforco da liberacao MASTER de treino, TAF e dieta (2027-01-02).
-- Rodar UMA vez no SQL Editor do Supabase, no projeto do Fitness Pro.
-- A liberacao em si ja funciona sem esta migration (fica em
-- auth.users.raw_app_meta_data, que so o servidor altera). Esta
-- Esta migration substitui a 007 (inclui TAF/dieta): rodar so a 008 basta.
-- A migration fecha a porta de tras: mesmo chamando a API direto, aluno
-- sem liberacao nao grava treino/TAF/dieta novos no snapshot. O que ja estava
-- salvo e preservado (se o MASTER bloquear e depois liberar, os dados
-- antigos continuam la). MASTER (owner) nunca e afetado.
begin;

create or replace function public.save_fitness_state(expected_user_id uuid, expected_revision integer, new_snapshot jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  saved_revision integer;
  meta jsonb;
  old_snapshot jsonb;
  is_master boolean;
begin
  if account_id is null or account_id is distinct from expected_user_id then
    raise exception 'Autenticação necessária' using errcode = '42501';
  end if;
  if expected_revision is null or expected_revision < 0 then
    raise exception 'Revisão inválida' using errcode = '22023';
  end if;

  select raw_app_meta_data into meta from auth.users where id = account_id;
  select exists (select 1 from public.user_roles
                 where user_id = account_id and role = 'owner') into is_master;
  select snapshot into old_snapshot from public.fitness_state where user_id = account_id;

  if not is_master then
    -- Sem liberacao explicita (false): mantem treino/TAF/dieta ja salvos e
    -- descarta qualquer alteracao nova nesses topicos.
    if meta -> 'workout_access' = 'false'::jsonb then
      new_snapshot := case when old_snapshot ? 'workouts'
        then jsonb_set(new_snapshot, '{workouts}', old_snapshot -> 'workouts')
        else new_snapshot - 'workouts' end;
      new_snapshot := case when old_snapshot ? 'loads'
        then jsonb_set(new_snapshot, '{loads}', old_snapshot -> 'loads')
        else new_snapshot - 'loads' end;
      new_snapshot := case when old_snapshot ? 'plans'
        then jsonb_set(new_snapshot, '{plans}', old_snapshot -> 'plans')
        else new_snapshot - 'plans' end;
      new_snapshot := case when old_snapshot ? 'femalePlans'
        then jsonb_set(new_snapshot, '{femalePlans}', old_snapshot -> 'femalePlans')
        else new_snapshot - 'femalePlans' end;
      new_snapshot := case when old_snapshot ? 'done'
        then jsonb_set(new_snapshot, '{done}', old_snapshot -> 'done')
        else new_snapshot - 'done' end;
      new_snapshot := case when old_snapshot ? 'doneDate'
        then jsonb_set(new_snapshot, '{doneDate}', old_snapshot -> 'doneDate')
        else new_snapshot - 'doneDate' end;
      new_snapshot := case when old_snapshot ? 'muscleMapDone'
        then jsonb_set(new_snapshot, '{muscleMapDone}', old_snapshot -> 'muscleMapDone')
        else new_snapshot - 'muscleMapDone' end;
    end if;
    if meta -> 'taf_access' = 'false'::jsonb then
      new_snapshot := case when old_snapshot ? 'taf'
        then jsonb_set(new_snapshot, '{taf}', old_snapshot -> 'taf')
        else new_snapshot - 'taf' end;
    end if;
    if meta -> 'diet_access' = 'false'::jsonb then
      new_snapshot := case when old_snapshot ? 'meals'
        then jsonb_set(new_snapshot, '{meals}', old_snapshot -> 'meals')
        else new_snapshot - 'meals' end;
      new_snapshot := case when old_snapshot ? 'goal'
        then jsonb_set(new_snapshot, '{goal}', old_snapshot -> 'goal')
        else new_snapshot - 'goal' end;
      new_snapshot := case when old_snapshot ? 'dietInitialWeight'
        then jsonb_set(new_snapshot, '{dietInitialWeight}', old_snapshot -> 'dietInitialWeight')
        else new_snapshot - 'dietInitialWeight' end;
    end if;
  end if;

  if expected_revision = 0 then
    insert into public.fitness_state (user_id, revision, snapshot)
    values (account_id, 1, new_snapshot)
    on conflict (user_id) do nothing
    returning revision into saved_revision;
  else
    update public.fitness_state
    set revision = revision + 1, snapshot = new_snapshot, updated_at = now()
    where user_id = account_id and revision = expected_revision
    returning revision into saved_revision;
  end if;

  return saved_revision;
end;
$$;

revoke all on function public.save_fitness_state(uuid, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_fitness_state(uuid, integer, jsonb) to authenticated;

commit;
