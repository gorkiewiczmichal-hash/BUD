-- Wersja 2: harmonogram, zakupy, oferty, usterki, zdjęcia instalacji.
alter table public.stages drop column end_date;
alter table public.stages
  add column days int not null default 7 check (days between 1 and 1000),
  add column dry_days int not null default 0 check (dry_days between 0 and 365),
  add column depends_on uuid[] not null default '{}',
  add column done boolean not null default false;
-- Domyślnie każdy etap czeka na poprzedni. Czasy schnięcia są orientacyjne.
update public.stages s set depends_on = array[p.id] from public.stages p where p.sort = s.sort - 1;
update public.stages set dry_days = 14 where name = 'Tynki';
update public.stages set dry_days = 42 where name = 'Wylewki';

create function private.forget_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.stages set depends_on = array_remove(depends_on, old.id) where old.id = any(depends_on);
  return old;
end $$;
revoke all on function private.forget_stage() from public;
create trigger forget_stage after delete on public.stages for each row execute function private.forget_stage();

create table public.shopping (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  quantity text not null default '',
  room_id uuid references public.rooms,
  stage_id uuid references public.stages,
  need_by date,
  lead_days int not null default 0 check (lead_days between 0 and 1000),
  status text not null default 'do_kupienia' check (status in ('do_kupienia','zamowione','dostarczone')),
  notes text not null default ''
);
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array'),   -- [{id, name}]
  offers jsonb not null default '[]' check (jsonb_typeof(offers) = 'array'), -- [{id, contractor, prices: {id pozycji: kwota}, notes}]
  chosen uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
create trigger touch before update on public.quotes for each row execute function private.touch();

create table public.defects (
  id uuid primary key default gen_random_uuid(),
  description text not null check (description <> ''),
  room_id uuid references public.rooms,
  contractor_id uuid references public.contractors,
  due_date date,
  status text not null default 'otwarta' check (status in ('otwarta','poprawiona','odebrana')),
  created_at timestamptz not null default now()
);

-- Zdjęcie należy do dokumentu, do usterki albo do galerii instalacji.
alter table public.photos alter column document_id drop not null,
  add column defect_id uuid references public.defects on delete cascade,
  add column room_id uuid references public.rooms,
  add column stage_id uuid references public.stages,
  add column wall text not null default '',
  add column caption text not null default '',
  add check (num_nonnulls(document_id, defect_id) <= 1);
create index on public.photos (defect_id);

do $$ declare t text; begin
  foreach t in array array['shopping','quotes','defects'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy member_all on public.%I for all to authenticated using ((select private.is_member())) with check ((select private.is_member()))', t);
  end loop;
end $$;

create or replace function public.load_all() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'version', 2,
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
    'shopping', (select coalesce(jsonb_agg(s order by s.name),'[]') from public.shopping s),
    'quotes', (select coalesce(jsonb_agg(q order by q.created_at desc),'[]') from public.quotes q),
    'defects', (select coalesce(jsonb_agg(d order by d.created_at desc),'[]') from public.defects d),
    'photos', (select coalesce(jsonb_agg(p order by p.created_at),'[]') from public.photos p))
$$;

create or replace function private.restore_backup(b jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if (b->>'version')::int is distinct from 2 then raise exception 'Nieznana wersja kopii'; end if;
  truncate public.photos, public.defects, public.quotes, public.shopping, public.payments, public.splits, public.items, public.documents,
    public.contractors, public.categories, public.stages, public.rooms, public.settings;
  insert into public.settings select * from jsonb_populate_record(null::public.settings, b->'settings');
  foreach t in array array['rooms','stages','categories','contractors'] loop
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)', t, t) using b->t;
  end loop;
  insert into public.documents select * from jsonb_populate_recordset(null::public.documents, (select coalesce(jsonb_agg(d || '{"refund_of":null}'),'[]') from jsonb_array_elements(b->'documents') d));
  update public.documents d set refund_of = (x->>'refund_of')::uuid from jsonb_array_elements(b->'documents') x where d.id = (x->>'id')::uuid and x->>'refund_of' is not null;
  foreach t in array array['items','splits','payments','shopping','quotes','defects','photos'] loop
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)', t, t) using b->t;
  end loop;
end $$;
