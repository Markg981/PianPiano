-- PianPiano: dati degli account facoltativi.
--
-- Da incollare così com'è in Supabase → SQL Editor → New query → Run. Si può rilanciare senza
-- perdere dati: crea ciò che manca e aggiorna le funzioni.
--
-- Come è protetto:
--  * ogni riga appartiene a un account e le regole (Row Level Security) mostrano a ciascuno solo le sue;
--  * nessuno scrive direttamente nelle tabelle: si passa dalle funzioni qui sotto, che ricavano
--    l'account dal suo accesso (auth.uid()) e mai da un valore inviato dal browser;
--  * chi non ha fatto l'accesso (ruolo «anon») non può né leggere né chiamare nulla;
--  * le funzioni di gestione rispondono solo a chi è nella tabella degli amministratori, che si
--    modifica soltanto da qui (vedi in fondo).

create schema if not exists pianpiano;
revoke all on schema pianpiano from public, anon, authenticated;

-- ---------------------------------------------------------------- tabelle

create table if not exists public.records (
  user_id uuid not null references auth.users (id) on delete cascade,
  store text not null check (store in ('profiles', 'instruments', 'lessonProgress', 'pieceProgress', 'attempts', 'importedPieces', 'recordings')),
  key text not null check (char_length(key) between 1 and 400),
  data jsonb,
  deleted boolean not null default false,
  rev bigint not null,
  bytes integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, store, key),
  check (deleted = (data is null))
);
create index if not exists records_by_rev on public.records (user_id, rev);

-- Amministratori e account bloccati stanno in uno schema che l'API non mostra.
create table if not exists pianpiano.admins (user_id uuid primary key references auth.users (id) on delete cascade);
create table if not exists pianpiano.blocked (
  user_id uuid primary key references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create sequence if not exists pianpiano.rev;

-- ---------------------------------------------------------------- limiti e controlli

create or replace function pianpiano.limit_bytes() returns bigint language sql immutable set search_path = ''
  as $$ select 25::bigint * 1024 * 1024 $$;

create or replace function pianpiano.is_blocked(p_user uuid) returns boolean language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from pianpiano.blocked b where b.user_id = p_user) $$;

create or replace function pianpiano.is_admin(p_user uuid) returns boolean language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from pianpiano.admins a where a.user_id = p_user) $$;

create or replace function pianpiano.require_user() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  -- L'account potrebbe essere stato eliminato mentre il suo accesso è ancora valido.
  if v_user is null or not exists (select 1 from auth.users u where u.id = v_user) then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  return v_user;
end $$;

create or replace function pianpiano.require_admin() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := pianpiano.require_user();
begin
  if not pianpiano.is_admin(v_user) or pianpiano.is_blocked(v_user) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return v_user;
end $$;

-- ---------------------------------------------------------------- sincronizzazione

alter table public.records enable row level security;
-- Nessuna regola: la tabella non si tocca dall'API. Si leggono e scrivono le righe solo con le funzioni.
revoke all on public.records from public, anon, authenticated;

-- Le modifiche dopo `p_after`, in ordine. Si ferma a circa 2 MB per risposta.
create or replace function public.pull_records(p_after bigint default 0, p_limit integer default 500)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := pianpiano.require_user();
  v_rows jsonb;
  v_count integer;
  v_more boolean;
begin
  if pianpiano.is_blocked(v_user) then raise exception 'blocked' using errcode = '42501'; end if;
  with page as (
    select r.store, r.key, r.data, r.deleted, r.rev,
           sum(r.bytes) over (order by r.rev) - r.bytes as before_bytes
    from public.records r
    where r.user_id = v_user and r.rev > coalesce(p_after, 0)
    order by r.rev
    limit greatest(1, least(coalesce(p_limit, 500), 1000)) + 1
  ), kept as (
    select * from page where before_bytes < 2 * 1024 * 1024 order by rev limit greatest(1, least(coalesce(p_limit, 500), 1000))
  )
  select coalesce((select jsonb_agg(jsonb_build_object('store', k.store, 'key', k.key, 'data', k.data, 'deleted', k.deleted, 'rev', k.rev) order by k.rev) from kept k), '[]'::jsonb),
         (select count(*) from kept),
         (select count(*) from page) > (select count(*) from kept)
    into v_rows, v_count, v_more;
  return jsonb_build_object('records', v_rows, 'more', v_more);
end $$;

-- Scrive un gruppo di modifiche. Ognuna dice da quale versione parte (`base`): se nel frattempo un
-- altro dispositivo ha scritto, quella riga viene rifiutata e sarà l'app a unire le due versioni.
create or replace function public.push_records(p_records jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := pianpiano.require_user();
  v_before bigint;
  v_item jsonb;
  v_rev bigint;
  v_old record;
  v_ok boolean;
  v_data jsonb;
  v_deleted boolean;
  v_bytes integer;
  v_results jsonb := '[]'::jsonb;
begin
  if pianpiano.is_blocked(v_user) then raise exception 'blocked' using errcode = '42501'; end if;
  if jsonb_typeof(p_records) is distinct from 'array' or jsonb_array_length(p_records) > 500 then
    raise exception 'bad_request' using errcode = '22023';
  end if;
  -- Una scrittura alla volta per account: così le versioni diventano visibili nello stesso ordine
  -- in cui sono numerate, e chi legge «da qui in poi» non ne salta nessuna.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 7));
  select coalesce(max(r.rev), 0) into v_before from public.records r where r.user_id = v_user;

  for v_item in select value from jsonb_array_elements(p_records) loop
    v_deleted := coalesce((v_item ->> 'deleted')::boolean, false);
    v_data := case when v_deleted then null else v_item -> 'data' end;
    if not v_deleted and jsonb_typeof(v_data) is distinct from 'object' then
      raise exception 'bad_request' using errcode = '22023';
    end if;
    v_bytes := case when v_deleted then 0 else octet_length(v_data::text) end;

    select r.rev, r.deleted into v_old from public.records r
      where r.user_id = v_user and r.store = v_item ->> 'store' and r.key = v_item ->> 'key';
    v_ok := not found or v_old.rev = coalesce((v_item ->> 'base')::bigint, 0)
            or (v_old.deleted and (v_deleted or coalesce((v_item ->> 'base')::bigint, 0) = 0));
    v_rev := null;
    if v_ok then
      v_rev := nextval('pianpiano.rev');
      insert into public.records as r (user_id, store, key, data, deleted, rev, bytes, updated_at)
        values (v_user, v_item ->> 'store', v_item ->> 'key', v_data, v_deleted, v_rev, v_bytes, now())
        on conflict (user_id, store, key) do update
          set data = excluded.data, deleted = excluded.deleted, rev = excluded.rev, bytes = excluded.bytes, updated_at = excluded.updated_at;
    end if;
    v_results := v_results || jsonb_build_object('store', v_item ->> 'store', 'key', v_item ->> 'key', 'ok', v_ok, 'rev', v_rev);
  end loop;

  if (select coalesce(sum(r.bytes), 0) from public.records r where r.user_id = v_user) > pianpiano.limit_bytes()
     or (select count(*) from public.records r where r.user_id = v_user) > 60000 then
    raise exception 'quota' using errcode = '54000';
  end if;
  return jsonb_build_object('before', v_before, 'results', v_results);
end $$;

-- ---------------------------------------------------------------- il proprio account

create or replace function public.account_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := pianpiano.require_user();
begin
  return jsonb_build_object(
    'admin', pianpiano.is_admin(v_user),
    'blocked', pianpiano.is_blocked(v_user),
    'bytes', (select coalesce(sum(r.bytes), 0) from public.records r where r.user_id = v_user),
    'limit', pianpiano.limit_bytes());
end $$;

-- Elimina davvero: utente e, a cascata, tutte le sue righe.
create or replace function public.delete_my_account() returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := pianpiano.require_user();
begin
  delete from auth.users u where u.id = v_user;
end $$;

-- ---------------------------------------------------------------- gestione degli utenti

-- Solo ciò che serve a gestire gli account: niente nomi dei profili e niente progressi.
create or replace function public.admin_list_users(p_search text default '', p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_like text := '%' || replace(replace(replace(lower(coalesce(p_search, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform pianpiano.require_admin();
  return jsonb_build_object(
    'total', (select count(*) from auth.users u where lower(coalesce(u.email, '')) like v_like),
    'users', coalesce((
      select jsonb_agg(x.item order by x.created desc, x.id) from (
        select u.id, u.created_at as created, jsonb_build_object(
          'id', u.id, 'email', u.email, 'createdAt', u.created_at, 'lastSignInAt', u.last_sign_in_at,
          'confirmed', u.email_confirmed_at is not null,
          'blocked', pianpiano.is_blocked(u.id), 'admin', pianpiano.is_admin(u.id),
          'profiles', (select count(*) from public.records r where r.user_id = u.id and r.store = 'profiles' and not r.deleted),
          'bytes', (select coalesce(sum(r.bytes), 0) from public.records r where r.user_id = u.id)) as item
        from auth.users u where lower(coalesce(u.email, '')) like v_like
        order by u.created_at desc, u.id
        limit 50 offset greatest(0, coalesce(p_offset, 0))) x), '[]'::jsonb));
end $$;

create or replace function public.admin_set_blocked(p_user uuid, p_blocked boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pianpiano.require_admin();
  if pianpiano.is_admin(p_user) then raise exception 'is_admin' using errcode = '42501'; end if;
  if p_blocked then insert into pianpiano.blocked (user_id) values (p_user) on conflict do nothing;
  else delete from pianpiano.blocked b where b.user_id = p_user;
  end if;
end $$;

create or replace function public.admin_delete_user(p_user uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pianpiano.require_admin();
  if pianpiano.is_admin(p_user) then raise exception 'is_admin' using errcode = '42501'; end if;
  delete from auth.users u where u.id = p_user;
end $$;

-- ---------------------------------------------------------------- permessi

revoke all on all functions in schema pianpiano from public, anon, authenticated;
revoke all on all tables in schema pianpiano from public, anon, authenticated;
revoke all on all sequences in schema pianpiano from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'pull_records(bigint, integer)', 'push_records(jsonb)', 'account_status()', 'delete_my_account()',
    'admin_list_users(text, integer)', 'admin_set_blocked(uuid, boolean)', 'admin_delete_user(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- nominare un amministratore
--
-- Dopo aver creato il tuo account dall'app, esegui (con la tua email) in una query a parte:
--
--   insert into pianpiano.admins select id from auth.users where email = 'nome@esempio.it' on conflict do nothing;
--
-- Per togliere il ruolo: delete from pianpiano.admins where user_id = (select id from auth.users where email = '…');
