\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-000000000001','a'),('00000000-0000-0000-0000-000000000002','b'),('00000000-0000-0000-0000-000000000003','obcy');
insert into public.members values ('00000000-0000-0000-0000-000000000001','A'),('00000000-0000-0000-0000-000000000002','B');
insert into public.rooms (id,name,area_m2) values ('10000000-0000-0000-0000-000000000001','Kuchnia',12);

create function pg_temp.fails(q text, expect text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%'||expect||'%' then raise exception 'zły błąd: % (oczekiwano %)', sqlerrm, expect; end if; return; end;
  raise exception 'powinno się nie udać: %', q;
end $$;
create function pg_temp.doc(t text, amt text, split text, pay text default null) returns jsonb language sql as $$
 select jsonb_build_object('id',gen_random_uuid(),'type',t,'doc_date','2027-01-01','items',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'description','x','kind','material','split_mode','single','amount',amt::numeric,'budget',100,
  'splits',jsonb_build_array(jsonb_build_object('room_id',null,'amount',split::numeric)))),
  'payments',case when pay is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'amount',pay::numeric,'paid_date','2027-01-01')) end) $$;

-- obca osoba: nic nie widzi i nic nie zapisze
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ begin assert (select count(*) from public.rooms)=0; assert public.load_all()->'settings' = 'null' or public.load_all()->'settings' is null; end $$;
select pg_temp.fails($$insert into public.rooms(name) values ('x')$$,'row-level security');
select pg_temp.fails($$select public.save_document(pg_temp.doc('faktura','10','10'))$$,'row-level security');
select pg_temp.fails($$insert into public.members values ('00000000-0000-0000-0000-000000000003','x')$$,'permission denied');
select pg_temp.fails($$select private.make_backup()$$,'permission denied');
select pg_temp.fails($$insert into public.defects(description) values ('x')$$,'row-level security');
select pg_temp.fails($$insert into public.quotes(name) values ('x')$$,'row-level security');
-- niezalogowany
set role anon; set request.jwt.claim.sub='';
select pg_temp.fails($$select * from public.rooms$$,'permission denied');
select pg_temp.fails($$select public.load_all()$$,'permission denied');
-- druga osoba z pary
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
select public.save_document(pg_temp.doc('faktura','10.01','10.01','10.01'));
select public.save_document(pg_temp.doc('zwrot','-5','-5','-5'));
select public.save_document(pg_temp.doc('plan','1','100'));
select pg_temp.fails($$select public.save_document(pg_temp.doc('faktura','10','9'))$$,'BAD_SPLIT');
select pg_temp.fails($$select public.save_document(pg_temp.doc('faktura','-10','-10'))$$,'BAD_AMOUNT');
select pg_temp.fails($$select public.save_document(pg_temp.doc('zwrot','10','10'))$$,'BAD_AMOUNT');
select pg_temp.fails($$select public.save_document(pg_temp.doc('faktura','10','10','-1'))$$,'BAD_PAYMENT');
select pg_temp.fails($$select public.save_document(pg_temp.doc('plan','1','100','5'))$$,'PLAN_PAID');
select pg_temp.fails($$insert into public.members values ('00000000-0000-0000-0000-000000000003','x')$$,'permission denied');
-- edycja i konflikt dwóch osób; typ zwrotu z powiązaniem
do $$ declare d jsonb := pg_temp.doc('faktura','20','20','5'); u timestamptz; begin
  perform public.save_document(d); select updated_at into u from public.documents where id=(d->>'id')::uuid;
  perform public.save_document(d, u);
  assert (select count(*) from public.items where document_id=(d->>'id')::uuid)=1;
  begin perform public.save_document(d, u); raise exception 'brak konfliktu'; exception when others then assert sqlerrm='CONFLICT', sqlerrm; end;
  perform public.save_document(pg_temp.doc('zwrot','-3','-3') || jsonb_build_object('refund_of', d->>'id'));
end $$;
-- łączenie kategorii przenosi koszty i unieważnia otwarte formularze
do $$ declare a uuid; b uuid; d jsonb := pg_temp.doc('faktura','7','7'); u timestamptz; begin
  select id into a from public.categories where name='Płytki'; select id into b from public.categories where name='Inne';
  d := jsonb_set(d, '{items,0,category_id}', to_jsonb(a)); perform public.save_document(d);
  select updated_at into u from public.documents where id=(d->>'id')::uuid;
  perform public.merge_category(a, b);
  assert (select category_id from public.items where document_id=(d->>'id')::uuid)=b and not exists (select 1 from public.categories where id=a);
  begin perform public.save_document(d, u); raise exception 'brak konfliktu'; exception when others then assert sqlerrm='CONFLICT', sqlerrm; end;
  perform public.merge_category(b, null);
  assert (select category_id from public.items where document_id=(d->>'id')::uuid) is null;
  delete from public.documents where id=(d->>'id')::uuid;
end $$;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select public.merge_category((select id from public.categories limit 1), null);
reset role;
do $$ begin assert (select count(*) from public.categories)=14; end $$;
-- wersja 2: usunięty etap znika z zależności, zdjęcie ma jednego właściciela
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$ declare t uuid; w uuid; q timestamptz; begin
  select id into t from public.stages where name='Tynki'; select id into w from public.stages where name='Izolacja podłóg i ogrzewanie';
  assert (select depends_on from public.stages where id=w)=array[t];
  delete from public.stages where id=t; assert (select depends_on from public.stages where id=w)='{}';
  insert into public.shopping(name,stage_id,lead_days) values ('Drzwi',w,42);
  insert into public.defects(id,description) values ('20000000-0000-0000-0000-000000000001','Rysa');
  insert into public.quotes(name) values ('Tynki') returning updated_at into q; update public.quotes set name='Tynki 2'; assert (select updated_at from public.quotes)>q;
  insert into public.photos(public_id,defect_id) values ('wykanczanie/00000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001');
  insert into public.photos(public_id,room_id,wall) values ('wykanczanie/00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','północna');
end $$;
do $$ declare c uuid; ro uuid := '10000000-0000-0000-0000-000000000001'; n text; begin
  select id into c from public.photo_categories where name='Hydraulika'; select name into n from public.rooms where id=ro;
  assert public.photo_folder(null,null,ro,c)='Budowa/'||n||'/Hydraulika';
  assert public.photo_folder(null,null,null,null)='Budowa/Cały dom/Bez kategorii';
  assert public.photo_folder(null,'20000000-0000-0000-0000-000000000001',null,null)='Budowa/Cały dom/Usterki';
  assert private.folder_part(' Łazienka / WC & pralnia ','x')='Łazienka WC pralnia';
  assert (select count(*) from public.photos_to_move())=2;
  update public.photos set category_id=c where room_id=ro; update public.photos p set folder=t.target from public.photos_to_move() t where t.id=p.id;
  assert (select count(*) from public.photos_to_move())=0;
  update public.photo_categories set name='Woda' where id=c; assert (select target from public.photos_to_move())='Budowa/'||n||'/Woda';
end $$;
select pg_temp.fails($$delete from public.photo_categories where name='Woda'$$,'foreign key');
select pg_temp.fails($$insert into public.photos(public_id,defect_id,document_id) select 'wykanczanie/00000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001',id from public.documents limit 1$$,'check constraint');
select pg_temp.fails($$delete from public.stages where name='Izolacja podłóg i ogrzewanie'$$,'foreign key');
reset role;
-- kopia i przywrócenie dają te same dane
reset role;
do $$ declare a jsonb := public.load_all(); b jsonb; begin
  perform private.make_backup(); delete from public.documents; delete from public.defects;
  perform private.restore_backup((select data from public.backups order by id desc limit 1)); b := public.load_all();
  assert jsonb_array_length(a->'documents')=5 and (a->'documents') @> (b->'documents') and (b->'documents') @> (a->'documents');
  assert (a->'splits') @> (b->'splits') and (a->'items') @> (b->'items') and (a->'payments') @> (b->'payments') and (a->'rooms')=(b->'rooms') and (a->'stages')=(b->'stages') and (a->'quotes')=(b->'quotes') and (a->'shopping')=(b->'shopping') and (a->'defects')=(b->'defects') and (a->'photos')=(b->'photos') and (a->'photo_categories')=(b->'photo_categories') and (a->'settings')=(b->'settings');
  for i in 1..9 loop perform private.make_backup(); end loop; assert (select count(*) from public.backups)=8;
end $$;
\o
\echo OK
