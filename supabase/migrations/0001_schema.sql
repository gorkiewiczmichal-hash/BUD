-- Wykańczanie domu: tabele, reguły dostępu i funkcje.
create schema if not exists private;

create table public.members (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null
);
create table public.settings (
  id int primary key default 1 check (id = 1),
  total_budget numeric(12,2) check (total_budget >= 0),
  reserve_pct numeric(5,2) not null default 10 check (reserve_pct between 0 and 100),
  last_download_at timestamptz
);
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  floor int not null default 0,
  area_m2 numeric(8,2) check (area_m2 > 0),
  height_m numeric(5,2) check (height_m > 0),
  budget numeric(12,2) check (budget >= 0),
  notes text not null default '',
  sort int not null default 0
);
create table public.stages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  sort int not null default 0,
  budget numeric(12,2) check (budget >= 0),
  start_date date, end_date date
);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  sort int not null default 0,
  budget numeric(12,2) check (budget >= 0)
);
create table public.contractors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  kind text not null default 'sklep' check (kind in ('wykonawca','sklep')),
  phone text not null default '',
  notes text not null default ''
);
create table public.documents (
  id uuid primary key,
  type text not null check (type in ('paragon','faktura','umowa','plan','zwrot')),
  number text not null default '',
  doc_date date not null,
  contractor_id uuid references public.contractors,
  refund_of uuid references public.documents on delete set null,
  notes text not null default '',
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.items (
  id uuid primary key,
  document_id uuid not null references public.documents on delete cascade,
  sort int not null default 0,
  description text not null check (description <> ''),
  quantity numeric(12,3), unit text not null default '',
  budget numeric(12,2) check (budget >= 0),
  offer numeric(12,2) check (offer >= 0),
  amount numeric(12,2),
  vat_rate numeric(4,1),
  kind text not null default 'material' check (kind in ('material','robocizna','transport','narzedzia')),
  category_id uuid references public.categories,
  stage_id uuid references public.stages,
  split_mode text not null default 'single' check (split_mode in ('single','equal','area','manual'))
);
create table public.splits (
  item_id uuid not null references public.items on delete cascade,
  room_id uuid references public.rooms, -- null = cały dom
  amount numeric(12,2) not null,
  unique nulls not distinct (item_id, room_id)
);
create table public.payments (
  id uuid primary key,
  document_id uuid not null references public.documents on delete cascade,
  amount numeric(12,2) not null check (amount <> 0),
  due_date date, paid_date date,
  note text not null default ''
);
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents on delete cascade,
  public_id text not null unique check (public_id ~ '^wykanczanie/[0-9a-f-]{36}$'),
  created_at timestamptz not null default now()
);
create table public.backups (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  data jsonb not null
);
create index on public.items (document_id);
create index on public.payments (document_id);
create index on public.photos (document_id);
create index on public.documents (contractor_id);

create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.members where user_id = (select auth.uid())) $$;
revoke all on function private.is_member() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_member() to authenticated;

-- Dostęp mają tylko osoby wpisane do tabeli members.
do $$ declare t text; begin
  foreach t in array array['members','settings','rooms','stages','categories','contractors','documents','items','splits','payments','photos','backups'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    if t in ('members','backups') then
      execute format('grant select on public.%I to authenticated', t);
      execute format('create policy member_read on public.%I for select to authenticated using ((select private.is_member()))', t);
    else
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
      execute format('create policy member_all on public.%I for all to authenticated using ((select private.is_member())) with check ((select private.is_member()))', t);
    end if;
  end loop;
end $$;

-- Wszystkie dane jednym zapytaniem (ekran aplikacji i kopia zapasowa).
create function public.load_all() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'version', 1,
    'settings', (select to_jsonb(s) from public.settings s),
    'members', (select coalesce(jsonb_agg(m order by m.name),'[]') from public.members m),
    'rooms', (select coalesce(jsonb_agg(r order by r.floor desc, r.sort, r.name),'[]') from public.rooms r),
    'stages', (select coalesce(jsonb_agg(s order by s.sort, s.name),'[]') from public.stages s),
    'categories', (select coalesce(jsonb_agg(c order by c.sort, c.name),'[]') from public.categories c),
    'contractors', (select coalesce(jsonb_agg(c order by c.name),'[]') from public.contractors c),
    'documents', (select coalesce(jsonb_agg(d order by d.doc_date desc, d.created_at desc),'[]') from public.documents d),
    'items', (select coalesce(jsonb_agg(i order by i.document_id, i.sort),'[]') from public.items i),
    'splits', (select coalesce(jsonb_agg(s),'[]') from public.splits s),
    'payments', (select coalesce(jsonb_agg(p order by coalesce(p.paid_date,p.due_date)),'[]') from public.payments p),
    'photos', (select coalesce(jsonb_agg(p order by p.created_at),'[]') from public.photos p))
$$;

-- Zapis zakupu z pozycjami, podziałem i płatnościami w jednej transakcji.
-- expected = updated_at znane aplikacji; null = nowy wpis.
create function public.save_document(doc jsonb, expected timestamptz default null) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid := (doc->>'id')::uuid;
  dtype text := doc->>'type';
  it jsonb; val numeric; s numeric;
begin
  if expected is null then
    insert into public.documents (id, type, number, doc_date, contractor_id, refund_of, notes)
    values (did, dtype, coalesce(doc->>'number',''), (doc->>'doc_date')::date, (doc->>'contractor_id')::uuid,
            (doc->>'refund_of')::uuid, coalesce(doc->>'notes',''));
  else
    update public.documents set type = dtype, number = coalesce(doc->>'number',''), doc_date = (doc->>'doc_date')::date,
      contractor_id = (doc->>'contractor_id')::uuid, refund_of = (doc->>'refund_of')::uuid,
      notes = coalesce(doc->>'notes',''), updated_at = clock_timestamp()
    where id = did and updated_at = expected;
    if not found then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
    delete from public.items where document_id = did;
    delete from public.payments where document_id = did;
  end if;
  if jsonb_array_length(coalesce(doc->'items','[]')) = 0 then raise exception 'NO_ITEMS'; end if;

  for it in select * from jsonb_array_elements(doc->'items') loop
    val := case when dtype = 'plan' then coalesce((it->>'offer')::numeric, (it->>'budget')::numeric) else (it->>'amount')::numeric end;
    if val is null or (dtype = 'zwrot' and val > 0) or (dtype <> 'zwrot' and val < 0) then raise exception 'BAD_AMOUNT'; end if;
    insert into public.items (id, document_id, sort, description, quantity, unit, budget, offer, amount, vat_rate, kind, category_id, stage_id, split_mode)
    values ((it->>'id')::uuid, did, coalesce((it->>'sort')::int,0), it->>'description', (it->>'quantity')::numeric, coalesce(it->>'unit',''),
      (it->>'budget')::numeric, (it->>'offer')::numeric, (it->>'amount')::numeric, (it->>'vat_rate')::numeric, it->>'kind',
      (it->>'category_id')::uuid, (it->>'stage_id')::uuid, it->>'split_mode');
    insert into public.splits (item_id, room_id, amount)
      select (it->>'id')::uuid, (x->>'room_id')::uuid, (x->>'amount')::numeric from jsonb_array_elements(it->'splits') x;
    select sum(amount) into s from public.splits where item_id = (it->>'id')::uuid;
    if s is distinct from round(val, 2) then raise exception 'BAD_SPLIT'; end if;
  end loop;

  insert into public.payments (id, document_id, amount, due_date, paid_date, note)
    select (x->>'id')::uuid, did, (x->>'amount')::numeric, (x->>'due_date')::date, (x->>'paid_date')::date, coalesce(x->>'note','')
    from jsonb_array_elements(coalesce(doc->'payments','[]')) x;
  if dtype = 'plan' and exists (select 1 from public.payments where document_id = did) then raise exception 'PLAN_PAID'; end if;
  if exists (select 1 from public.payments where document_id = did and (amount < 0) <> (dtype = 'zwrot')) then raise exception 'BAD_PAYMENT'; end if;
end $$;

-- Przenosi koszty do innej kategorii (null = bez kategorii) i usuwa starą, w jednej transakcji.
create function public.merge_category(from_id uuid, to_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if from_id = to_id then raise exception 'SAME_CATEGORY'; end if;
  -- zmiana updated_at chroni przed zapisem starej wersji z formularza otwartego u drugiej osoby
  update public.documents set updated_at = clock_timestamp() where id in (select document_id from public.items where category_id = from_id);
  update public.items set category_id = to_id where category_id = from_id;
  delete from public.categories where id = from_id;
end $$;

-- Cotygodniowa kopia w bazie (8 ostatnich).
create function private.make_backup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.backups (data) values (public.load_all());
  delete from public.backups where id not in (select id from public.backups order by id desc limit 8);
end $$;

-- Przywrócenie kopii. Tylko z edytora SQL; zastępuje wszystkie dane poza kontami.
create function private.restore_backup(b jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if (b->>'version')::int is distinct from 1 then raise exception 'Nieznana wersja kopii'; end if;
  truncate public.photos, public.payments, public.splits, public.items, public.documents, public.contractors, public.categories, public.stages, public.rooms, public.settings;
  insert into public.settings select * from jsonb_populate_record(null::public.settings, b->'settings');
  foreach t in array array['rooms','stages','categories','contractors'] loop
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)', t, t) using b->t;
  end loop;
  insert into public.documents select * from jsonb_populate_recordset(null::public.documents, (select coalesce(jsonb_agg(d || '{"refund_of":null}'),'[]') from jsonb_array_elements(b->'documents') d));
  update public.documents d set refund_of = (x->>'refund_of')::uuid from jsonb_array_elements(b->'documents') x where d.id = (x->>'id')::uuid and x->>'refund_of' is not null;
  foreach t in array array['items','splits','payments','photos'] loop
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)', t, t) using b->t;
  end loop;
end $$;

revoke all on function private.make_backup(), private.restore_backup(jsonb) from public;
revoke all on function public.load_all(), public.save_document(jsonb, timestamptz), public.merge_category(uuid, uuid) from public, anon;
grant execute on function public.load_all(), public.save_document(jsonb, timestamptz), public.merge_category(uuid, uuid) to authenticated;

insert into public.settings default values;
insert into public.stages (sort, name) select o, n from unnest(array[
  'Projekt instalacji i układ pomieszczeń','Instalacje podtynkowe','Tynki','Izolacja podłóg i ogrzewanie','Wylewki',
  'Poddasze i zabudowy g-k','Płytki i hydroizolacja','Malowanie','Podłogi','Drzwi wewnętrzne',
  'Biały montaż, kuchnia, oświetlenie','Odbiór i formalności']) with ordinality x(n,o);
insert into public.categories (sort, name) select o, n from unnest(array[
  'Elektryka','Wod.-kan.','Ogrzewanie','Wentylacja','Tynki i gładzie','Wylewki i izolacje','Zabudowa g-k','Płytki','Podłogi',
  'Malowanie','Drzwi','Armatura i ceramika','Kuchnia i AGD','Oświetlenie','Meble','Inne']) with ordinality x(n,o);
