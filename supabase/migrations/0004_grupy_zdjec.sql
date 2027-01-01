-- Kategorie zdjęć i foldery w Cloudinary: Budowa / pomieszczenie / kategoria.
create table public.photo_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  sort int not null default 0
);
insert into public.photo_categories(name, sort) values ('Instalacja elektryczna',1),('Hydraulika',2),('Gaz',3),('Rekuperacja',4);
alter table public.photo_categories enable row level security;
revoke all on public.photo_categories from anon, authenticated;
grant select, insert, update, delete on public.photo_categories to authenticated;
create policy member_all on public.photo_categories for all to authenticated using ((select private.is_member())) with check ((select private.is_member()));

-- folder = gdzie zdjęcie leży teraz w Cloudinary; null = jeszcze nieprzeniesione
alter table public.photos add column category_id uuid references public.photo_categories, add column folder text;
create index on public.photos (category_id);

-- Nazwa bez znaków, których Cloudinary nie przyjmuje w folderach.
create function private.folder_part(name text, fallback text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(btrim(regexp_replace(name, '[/\\?&#%<>+[:cntrl:][:space:]]+', ' ', 'g')), ''), fallback)
$$;
create function public.photo_folder(document_id uuid, defect_id uuid, room_id uuid, category_id uuid) returns text
language sql stable security invoker set search_path = '' as $$
  select case
    when $1 is not null then 'Budowa/Faktury i paragony'
    else 'Budowa/' || private.folder_part((select r.name from public.rooms r where r.id = coalesce((select d.room_id from public.defects d where d.id = $2), $3)), 'Cały dom') || '/' ||
      case when $2 is not null then 'Usterki' else private.folder_part((select c.name from public.photo_categories c where c.id = $4), 'Bez kategorii') end
  end
$$;
create function public.photos_to_move() returns table (id uuid, public_id text, target text)
language sql stable security invoker set search_path = '' as $$
  select x.id, x.public_id, x.target from (
    select p.*, public.photo_folder(p.document_id, p.defect_id, p.room_id, p.category_id) as target from public.photos p) x
  where x.folder is distinct from x.target order by x.created_at
$$;
revoke all on function private.folder_part(text,text), public.photo_folder(uuid,uuid,uuid,uuid), public.photos_to_move() from public, anon;
grant execute on function private.folder_part(text,text), public.photo_folder(uuid,uuid,uuid,uuid), public.photos_to_move() to authenticated;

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
    'photo_categories', (select coalesce(jsonb_agg(c order by c.sort, c.name),'[]') from public.photo_categories c),
    'photos', (select coalesce(jsonb_agg(p order by p.created_at),'[]') from public.photos p))
$$;

create or replace function private.restore_backup(b jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if (b->>'version')::int is distinct from 2 then raise exception 'Nieznana wersja kopii'; end if;
  truncate public.photos, public.photo_categories, public.defects, public.quotes, public.shopping, public.payments, public.splits, public.items, public.documents,
    public.contractors, public.categories, public.stages, public.rooms, public.settings;
  insert into public.settings select * from jsonb_populate_record(null::public.settings, b->'settings');
  foreach t in array array['rooms','stages','categories','contractors'] loop
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)', t, t) using b->t;
  end loop;
  insert into public.documents select * from jsonb_populate_recordset(null::public.documents, (select coalesce(jsonb_agg(d || '{"refund_of":null}'),'[]') from jsonb_array_elements(b->'documents') d));
  update public.documents d set refund_of = (x->>'refund_of')::uuid from jsonb_array_elements(b->'documents') x where d.id = (x->>'id')::uuid and x->>'refund_of' is not null;
  foreach t in array array['items','splits','payments','shopping','quotes','defects','photo_categories','photos'] loop
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)', t, t) using b->t;
  end loop;
end $$;
