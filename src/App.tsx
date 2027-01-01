import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorText, type Api } from './api'
import { applyFilters, byStatus, docTotals, gr, groupRows, parseMoney, sum, summary, toRows, zl, type Dim, type Filters, type Row } from './calc'
import { Categories } from './Categories'
import { CostForm } from './CostForm'
import { exportBackup, exportExcel } from './export'
import { markPaid, newItem, today, type Draft } from './form'
import { Defects, Gallery } from './Site'
import { Offers } from './Offers'
import { orderBy, tooEarly } from './plan'
import { Schedule } from './Schedule'
import { Shopping } from './Shopping'
import { DOC_TYPES, KINDS, STATUSES, type Contractor, type Data, type Room } from './types'
import { Bar, Chev, CrewI, MoreI, day, Dialog, Field, Gear, HomeI, ListI, money, money0, Plus, RoomI, X } from './ui'

const DIMS: Record<Dim, string> = { room: 'Pomieszczenie', stage: 'Etap', category: 'Kategoria', kind: 'Rodzaj', contractor: 'Wykonawca lub sklep', status: 'Status' }
const TABS = [['pulpit', 'Pulpit', HomeI], ['koszty', 'Koszty', ListI], ['pokoje', 'Pokoje', RoomI], ['wiecej', 'Więcej', MoreI]] as const
// Te ekrany są na telefonie pod „Więcej”, a na szerokim ekranie wprost w menu.
const EXTRA = [['ekipy', 'Ekipy'], ['harmonogram', 'Harmonogram'], ['zakupy', 'Zakupy'], ['oferty', 'Oferty'], ['usterki', 'Usterki'], ['instalacje', 'Instalacje']] as const
const TITLES: Record<string, string> = { ...Object.fromEntries([...TABS, ...EXTRA].map((t) => [t[0], t[1]])), ustawienia: 'Ustawienia', kategorie: 'Kategorie', instalacje: 'Zdjęcia instalacji', oferty: 'Porównanie ofert' }
type Tab = (typeof TABS)[number][0] | (typeof EXTRA)[number][0] | 'ustawienia' | 'kategorie'
const tabOf = (): Tab => { const h = location.hash.slice(1).split('/')[0]; return h === 'dane' ? 'ustawienia' : h === 'kategorie' ? h : [...TABS, ...EXTRA].find((t) => t[0] === h)?.[0] ?? 'pulpit' }
const floorName = (f: number) => (f < 0 ? 'Piwnica' : f === 0 ? 'Parter' : f === 1 ? 'Piętro' : `Piętro ${f}`)
const names = (d: Data, dim: Dim): [string, string][] => dim === 'kind' ? Object.entries(KINDS) : dim === 'status' ? Object.entries(STATUSES)
  : [...(dim === 'room' ? d.rooms : dim === 'stage' ? d.stages : dim === 'category' ? d.categories : d.contractors).map((x) => [x.id, x.name] as [string, string]), ['-', dim === 'room' ? 'Cały dom' : dim === 'stage' ? 'Bez etapu' : dim === 'category' ? 'Bez kategorii' : 'Nie podano']]
const budgetOf = (d: Data, dim: Dim, key: string) => { const x = (dim === 'room' ? d.rooms : dim === 'stage' ? d.stages : dim === 'category' ? d.categories : []).find((v) => v.id === key); return x?.budget == null ? null : gr(x.budget) }

export function App({ api, account }: { api: Api; account?: { email: string; signOut: () => void; setPassword: (p: string) => Promise<void> } }) {
  const [data, setData] = useState<Data | null>(null), [err, setErr] = useState(''), [tab, setTab] = useState<Tab>(tabOf)
  const [form, setForm] = useState<{ id?: string; preset?: Partial<Draft> } | null>(null)
  const [room, setRoom] = useState<Partial<Room> | null>(null), [filters, setFilters] = useState<Filters>({})
  const reload = useCallback(async () => { const d = await api.load(); d.categories.sort((a, b) => a.name.localeCompare(b.name, 'pl')); setData(d); setErr('') }, [api])
  useEffect(() => {
    const go = () => reload().catch((e) => setErr(errorText(e))), vis = () => { if (!document.hidden) go() }, hash = () => { setTab(tabOf()); scrollTo(0, 0) }
    go(); document.addEventListener('visibilitychange', vis); addEventListener('hashchange', hash)
    return () => { document.removeEventListener('visibilitychange', vis); removeEventListener('hashchange', hash) }
  }, [reload])
  const rows = useMemo(() => (data ? toRows(data) : []), [data])
  const act = async (f: () => Promise<void>) => { try { await f(); await reload() } catch (e) { setErr(errorText(e)) } }

  if (!data) return <main className="center">{err ? <><p className="error" role="alert">{err}</p><div className="row"><button onClick={() => reload().catch((e) => setErr(errorText(e)))}>Spróbuj ponownie</button>{account && <button onClick={account.signOut}>Wyloguj</button>}</div></> : <p>Wczytuję…</p>}</main>
  const p = { api, data, rows, act, reload, open: (id: string) => setForm({ id }), addCost: (preset: Partial<Draft>) => setForm({ preset }), openRoom: (r: Partial<Room>) => setRoom(r), filters, setFilters }
  return <>
    <nav aria-label="Główne"><span className="brand">Wykańczanie domu</span>
      {TABS.map(([id, label, Icon]) => <a key={id} href={'#' + id} className={id === 'wiecej' ? 'narrow' : ''} aria-current={tab === id || (tab === 'kategorie' && id === 'koszty') || (id === 'wiecej' && EXTRA.some((e) => e[0] === tab)) ? 'page' : undefined}><Icon />{label}</a>)}
      {EXTRA.map(([id, label]) => <a key={id} href={'#' + id} className="wideonly" aria-current={tab === id ? 'page' : undefined}>{label}</a>)}
      <button className="add" onClick={() => setForm({})}><Plus /><span>Dodaj koszt</span></button></nav>
    <main>
      <div className="top"><h1>{TITLES[tab]}</h1><a className="icon" href="#dane" aria-label="Ustawienia"><Gear /></a></div>
      {api.demo && <p className="hint">Wersja pokazowa z przykładowymi danymi. Zmiany znikną po odświeżeniu.</p>}
      {err && <p className="error" role="alert">{err} <button className="link" onClick={() => setErr('')}>Ukryj</button></p>}
      {tab === 'pulpit' ? <Dash {...p} add={() => setForm({})} /> : tab === 'koszty' ? <Costs {...p} /> : tab === 'pokoje' ? <Rooms {...p} /> : tab === 'ekipy' ? <Crews {...p} /> : tab === 'wiecej' ? <More data={data} /> : tab === 'harmonogram' ? <Schedule {...p} /> : tab === 'zakupy' ? <Shopping {...p} /> : tab === 'oferty' ? <Offers {...p} /> : tab === 'usterki' ? <Defects {...p} /> : tab === 'instalacje' ? <Gallery {...p} /> : tab === 'kategorie' ? <Categories {...p} /> : <Settings {...p} account={account} />}
    </main>
    {room && <RoomDialog {...p} room={room} onClose={() => setRoom(null)} toCost={(id) => setForm({ preset: { items: [newItem(id)] } })} />}
    {form && <CostForm key={form.id ?? 'new'} api={api} data={data} docId={form.id} preset={form.preset} onClose={() => setForm(null)} onSaved={reload} />}
  </>
}
export type P = { api: Api; data: Data; rows: Row[]; act: (f: () => Promise<void>) => Promise<void>; reload: () => Promise<void>; open: (id: string) => void; addCost: (p: Partial<Draft>) => void; openRoom: (r: Partial<Room>) => void; filters: Filters; setFilters: (f: Filters) => void }

function Dash({ data, rows, openRoom, add }: P & { add: () => void }) {
  const s = summary(data, rows), house = rows.filter((r) => !r.room)
  const floors = [...new Set(data.rooms.map((r) => r.floor))].sort((a, b) => b - a)
  return <>
    <section className="lead">
      <div><p>{s.free == null ? 'Prognoza końcowa' : s.free < 0 ? 'Ponad budżet' : 'Zostaje z budżetu'}</p>
        <strong className={s.free != null && s.free < 0 ? 'huge over' : 'huge'}>{money0(s.free == null ? s.forecast : Math.abs(s.free))}</strong>
        {s.budget == null ? <p><a href="#dane">Ustaw budżet całkowity</a>, żeby zobaczyć, ile zostaje.</p> : <p>Po odjęciu prognozy i rezerwy {money0(s.reserve)}.</p>}</div>
      <dl>{([['paid', 'Zapłacone', s.zaplacone], ['due', 'Zamówione, do zapłaty', s.zamowione], ['plan', 'Jeszcze w planie', s.plan], ['', 'Prognoza końcowa', s.forecast], ...(s.budget == null ? [] : [['', 'Budżet', s.budget]])] as [string, string, number][]).map(([c, l, v]) => <div key={l}><dt>{c && <i className={'key ' + c} />}{l}</dt><dd>{money0(v)}</dd></div>)}</dl>
      <Bar s={s} budget={s.budget} />
    </section>
    {data.rooms.length ? <section className="house" aria-label="Przekrój domu">
      <div className="roof" />
      {floors.map((f) => <div className="floor" key={f}>{data.rooms.filter((r) => r.floor === f).map((r) => {
        const v = sum(rows.filter((x) => x.room === r.id)), b = gr(r.budget), over = !!b && v > b
        return <button key={r.id} className={over ? 'over' : ''} style={{ flexGrow: r.area_m2 ?? 10 }} onClick={() => openRoom(r)}><i style={{ height: b ? `${Math.min(100, Math.max(0, (v / b) * 100))}%` : 0 }} /><b>{r.name}</b><span>{money0(v)}</span>{!!b && <small>{Math.round((v / b) * 100)}% budżetu</small>}</button>
      })}</div>)}
      <a className="slab" href="#koszty"><b>Cały dom</b><span>{money0(sum(house))}</span><small>koszty wspólne</small></a>
    </section> : <section className="empty"><h2>Zacznij od pomieszczeń</h2><p>Dodaj je z metrażem i budżetem, a tutaj pojawi się przekrój domu z kosztami.</p><div className="row"><button className="primary" onClick={() => openRoom({})}>Dodaj pomieszczenie</button><button onClick={add}>Dodaj koszt</button></div></section>}
  </>
}

const load = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') ?? d } catch { return d } }
const store = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* bez zapamiętania */ } }

function Costs({ data, rows, open, filters, setFilters, act }: P) {
  const [dims, setDims] = useState<[Dim, Dim | '']>(() => load('grupy', ['room', 'category'])), [q, setQ] = useState(''), [more, setMore] = useState(Object.values(filters).some(Boolean))
  const list = applyFilters(rows, filters, q), [a, b] = dims, n = Object.values(filters).filter(Boolean).length
  const change = (d: [Dim, Dim | '']) => { setDims(d); store('grupy', d) }
  return <>
    <div className="tools">
      <Field label="Grupuj po"><select id="g1" value={a} onChange={(e) => change([e.target.value as Dim, b === e.target.value ? '' : b])}>{Object.entries(DIMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="A potem po"><select id="g2" value={b} onChange={(e) => change([a, e.target.value as Dim])}><option value="">Od razu pozycje</option>{Object.entries(DIMS).filter(([k]) => k !== a).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Szukaj"><input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <button aria-expanded={more} onClick={() => setMore(!more)}>Filtry{n ? ` (${n})` : ''}</button>
      <a className="btn" href="#kategorie">Kategorie</a>
      <button onClick={() => act(() => exportExcel(data, list))} disabled={!list.length}>Pobierz Excel</button>
    </div>
    {more && <div className="tools filters">{(Object.keys(DIMS) as Dim[]).map((d) => <Field key={d} label={DIMS[d]}><select id={'f-' + d} value={filters[d] ?? ''} onChange={(e) => setFilters({ ...filters, [d]: e.target.value })}><option value="">Wszystko</option>{names(data, d).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>)}
      {!!n && <button onClick={() => setFilters({})}>Wyczyść</button>}</div>}
    <p className="total"><span>Razem</span><strong>{money(sum(list))}</strong></p>
    {list.length ? <Groups data={data} rows={list} dims={b ? [a, b] : [a]} open={open} whole={!q && !n} /> : <p className="empty">{rows.length ? 'Nic nie pasuje do filtrów.' : 'Nie ma jeszcze kosztów. Dodaj pierwszy przyciskiem „Dodaj koszt”.'}</p>}
  </>
}

export function Groups({ data, rows, dims, open, whole }: { data: Data; rows: Row[]; dims: Dim[]; open: (id: string) => void; whole?: boolean }) {
  const [d, ...rest] = dims, label = new Map(names(data, d))
  return <div className="groups">{groupRows(rows, d).map((g) => {
    const b = whole ? budgetOf(data, d, g.key) : null, area = d === 'room' ? data.rooms.find((r) => r.id === g.key)?.area_m2 : null
    return <details key={d + g.key}><summary><Chev /><span className="gname">{label.get(g.key) ?? '?'}{b != null && <small className={g.value > b ? 'over' : ''}>{g.value > b ? `${money0(g.value - b)} ponad budżet` : `zostaje ${money0(b - g.value)}`}</small>}{b == null && !!area && whole && <small>{money0(g.value / area)} za m²</small>}</span><strong>{money(g.value)}</strong><Bar s={byStatus(g.rows)} budget={b} /></summary>
      {rest.length ? <Groups data={data} rows={g.rows} dims={rest} open={open} /> : <Entries data={data} rows={g.rows} open={open} />}</details>
  })}</div>
}
function Entries({ data, rows, open }: { data: Data; rows: Row[]; open: (id: string) => void }) {
  return <ul className="entries">{rows.map((r, k) => <li key={r.item.id + r.room + r.status + k}><button onClick={() => open(r.doc.id)}><span><b>{r.item.description}</b><small>{[day(r.doc.doc_date), data.contractors.find((c) => c.id === r.contractor)?.name, r.room ? data.rooms.find((x) => x.id === r.room)?.name : 'Cały dom'].filter(Boolean).join(' · ')}</small></span><span className="amt">{money(r.value)}<small><i className={'key ' + { zaplacone: 'paid', zamowione: 'due', plan: 'plan' }[r.status]} />{{ zaplacone: 'zapłacone', zamowione: 'do zapłaty', plan: 'plan' }[r.status]}</small></span></button></li>)}</ul>
}

function Rooms({ data, rows, openRoom }: P) {
  const floors = [...new Set(data.rooms.map((r) => r.floor))].sort((a, b) => b - a)
  return <><div className="row"><button className="primary" onClick={() => openRoom({})}><Plus /> Dodaj pomieszczenie</button></div>{floors.map((f) => <section key={f}><h2>{floorName(f)}</h2><div className="tiles">{data.rooms.filter((r) => r.floor === f).map((r) => {
    const mine = rows.filter((x) => x.room === r.id), v = sum(mine), b = r.budget == null ? null : gr(r.budget)
    return <button key={r.id} onClick={() => openRoom(r)}><b>{r.name}</b><small>{r.area_m2 ? `${String(r.area_m2).replace('.', ',')} m²` : 'bez metrażu'}</small><strong>{money0(v)}</strong><Bar s={byStatus(mine)} budget={b} /><small className={b != null && v > b ? 'over' : ''}>{b == null ? 'bez budżetu' : v > b ? `${money0(v - b)} ponad budżet` : `z ${money0(b)}`}</small></button>
  })}</div></section>)}</>
}

const numOr = (s: string) => { const n = s.trim() ? Number(s.replace(',', '.')) : null; return n != null && !(n > 0) ? NaN : n }
export const dec = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','))

function RoomDialog({ api, data, rows, reload, open, room, onClose, toCost }: P & { room: Partial<Room>; onClose: () => void; toCost: (id: string) => void }) {
  const r = data.rooms.find((x) => x.id === room.id), [edit, setEdit] = useState(!r), [err, setErr] = useState(''), [ask, setAsk] = useState(false)
  const [v, setV] = useState({ name: r?.name ?? '', floor: String(r?.floor ?? 0), area: dec(r?.area_m2), height: dec(r?.height_m), budget: dec(r?.budget), notes: r?.notes ?? '' })
  const on = (k: keyof typeof v) => ({ id: 'r-' + k, value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) })
  const mine = rows.filter((x) => r && x.room === r.id), total = sum(mine)
  async function save() {
    const area_m2 = numOr(v.area), height_m = numOr(v.height), b = parseMoney(v.budget)
    if (!v.name.trim()) return setErr('Wpisz nazwę pomieszczenia.')
    if ([area_m2, height_m].some(Number.isNaN) || (b != null && !(b >= 0))) return setErr('Sprawdź liczby: metraż, wysokość i budżet.')
    try { await api.upsert('rooms', { id: r?.id ?? crypto.randomUUID(), name: v.name.trim(), floor: Number(v.floor), area_m2, height_m, budget: b == null ? null : zl(b), notes: v.notes, sort: r?.sort ?? data.rooms.length }); await reload(); r ? setEdit(false) : onClose() } catch (e) { setErr(errorText(e)) }
  }
  if (edit) return <Dialog title={r ? 'Edycja pomieszczenia' : 'Nowe pomieszczenie'} onClose={() => (r ? setEdit(false) : onClose())} foot={<>{r && <button className={ask ? 'danger' : 'quiet'} onClick={async () => { if (!ask) return setAsk(true); try { await api.remove('rooms', r.id); await reload(); onClose() } catch (e) { setErr(errorText(e)); setAsk(false) } }}>{ask ? 'Na pewno usuń' : 'Usuń'}</button>}<span className="grow" /><button className="primary" onClick={save}>Zapisz</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <div className="grid"><Field label="Nazwa"><input {...on('name')} autoFocus /></Field><Field label="Poziom"><select {...on('floor')}>{[-1, 0, 1, 2].map((f) => <option key={f} value={f}>{floorName(f)}</option>)}</select></Field>
      <Field label="Powierzchnia, m²"><input inputMode="decimal" {...on('area')} /></Field><Field label="Wysokość, m"><input inputMode="decimal" {...on('height')} /></Field><Field label="Budżet, zł"><input inputMode="decimal" {...on('budget')} /></Field><Field label="Notatki" wide><textarea rows={4} {...on('notes')} /></Field></div></Dialog>
  const b = r!.budget == null ? null : gr(r!.budget)
  return <Dialog title={r!.name} onClose={onClose} foot={<><button onClick={() => setEdit(true)}>Edytuj</button><span className="grow" /><button className="primary" onClick={() => { onClose(); toCost(r!.id) }}>Dodaj koszt</button></>}>
    <p className="hint">{[floorName(r!.floor), r!.area_m2 && `${dec(r!.area_m2)} m²`, r!.height_m && `wysokość ${dec(r!.height_m)} m`].filter(Boolean).join(' · ')}</p>
    <p className="huge">{money0(total)}</p><Bar s={byStatus(mine)} budget={b} />
    <p>{b == null ? 'Budżet nie jest ustawiony.' : total > b ? <span className="over">{money0(total - b)} ponad budżet {money0(b)}.</span> : `Z budżetu ${money0(b)} zostaje ${money0(b - total)}.`}{!!r!.area_m2 && !!total && ` To ${money0(total / r!.area_m2)} za m².`}</p>
    {r!.notes && <p className="notes">{r!.notes}</p>}
    {mine.length ? <Groups data={data} rows={mine} dims={['category']} open={(id) => { onClose(); open(id) }} /> : <p className="hint">Nie ma jeszcze kosztów w tym pomieszczeniu.</p>}</Dialog>
}

function Crews({ api, data, act, open }: P) {
  const [edit, setEdit] = useState<Contractor | null>(null), tot = docTotals(data), docs = new Map(data.documents.map((d) => [d.id, d])), now = today()
  const name = (id: string | null) => data.contractors.find((c) => c.id === id)?.name ?? 'Nie podano'
  const due = data.payments.filter((p) => !p.paid_date && docs.has(p.document_id)).sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
  const openDefects = (id: string | null) => data.defects.filter((u) => id && u.contractor_id === id && u.status !== 'odebrana').length
  const [busy, setBusy] = useState('')
  const list = data.contractors.map((c) => { const t = { value: 0, paid: 0, left: 0 }; for (const d of data.documents) if (d.contractor_id === c.id && d.type !== 'plan') { const x = tot.get(d.id)!; t.value += x.value; t.paid += x.paid; t.left += x.left } return { c, t } }).sort((a, b) => b.t.value - a.t.value)
  return <>
    <div className="row"><button className="primary" onClick={() => setEdit({ id: '', name: '', kind: 'wykonawca', phone: '', notes: '' })}><Plus /> Dodaj wykonawcę lub sklep</button></div>
    <h2>Do zapłaty</h2>
    {due.length ? <ul className="entries dues">{due.map((p) => { const d = docs.get(p.document_id)!; return <li key={p.id}><button onClick={() => open(d.id)}><span><b>{name(d.contractor_id)}</b><small className={p.due_date && p.due_date < now ? 'over' : ''}>{[p.due_date ? (p.due_date < now ? 'po terminie, ' : '') + day(p.due_date) : 'bez terminu', p.note].filter(Boolean).join(' · ')}</small>{openDefects(d.contractor_id) > 0 && <small className="over">nieodebrane usterki: {openDefects(d.contractor_id)}</small>}</span><span className="amt">{money(gr(p.amount))}</span></button>
      <button disabled={!!busy} onClick={async () => { setBusy(p.id); await act(() => api.saveDoc(markPaid(data, d.id, p.id), d.updated_at)); setBusy('') }}>{d.type === 'zwrot' ? 'Wróciło' : 'Zapłacone'}</button></li> })}</ul> : <p className="hint">Nie ma zaplanowanych płatności. Terminy i transze dodasz w umowie lub fakturze.</p>}
    {(['wykonawca', 'sklep'] as const).map((k) => <section key={k}><h2>{k === 'sklep' ? 'Sklepy' : 'Wykonawcy'}</h2><ul className="entries">{list.filter((x) => x.c.kind === k).map(({ c, t }) => <li key={c.id}><button onClick={() => setEdit(c)}><span><b>{c.name}</b><small>{c.phone || 'bez telefonu'}</small></span><span className="amt">{money(t.value)}<small>{t.left ? `zostało ${money(t.left)}` : 'rozliczone'}</small></span></button></li>)}</ul></section>)}
    {edit && <CrewDialog key={edit.id} {...{ api, data, act, open }} c={edit} onClose={() => setEdit(null)} />}
  </>
}
function CrewDialog({ api, data, act, open, c, onClose }: Pick<P, 'api' | 'data' | 'act' | 'open'> & { c: Contractor; onClose: () => void }) {
  const [v, setV] = useState(c), [err, setErr] = useState(''), docs = data.documents.filter((d) => c.id && d.contractor_id === c.id), tot = docTotals(data)
  const run = async (f: () => Promise<void>) => { try { await f() } catch (e) { return setErr(errorText(e)) } await act(async () => {}); onClose() }
  return <Dialog title={c.name || 'Nowy kontakt'} onClose={onClose} foot={<>{c.id && !docs.length && <button className="quiet" onClick={() => run(() => api.remove('contractors', c.id))}>Usuń</button>}<span className="grow" /><button className="primary" onClick={() => (v.name.trim() ? run(() => api.upsert('contractors', { ...v, id: c.id || crypto.randomUUID(), name: v.name.trim() })) : setErr('Wpisz nazwę.'))}>Zapisz</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <div className="grid"><Field label="Nazwa"><input id="c-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field><Field label="Typ"><select id="c-kind" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as Contractor['kind'] })}><option value="wykonawca">Wykonawca</option><option value="sklep">Sklep</option></select></Field>
      <Field label="Telefon"><input id="c-phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field><Field label="Notatki" wide><textarea id="c-notes" rows={3} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field></div>
    {c.phone && <p><a href={'tel:' + c.phone.replace(/\s/g, '')}>Zadzwoń: {c.phone}</a></p>}
    <ul className="entries">{docs.map((d) => { const t = tot.get(d.id)!; return <li key={d.id}><button onClick={() => { onClose(); open(d.id) }}><span><b>{DOC_TYPES[d.type]} {d.number}</b><small>{day(d.doc_date)}</small></span><span className="amt">{money(t.value)}<small>{d.type === 'plan' ? 'plan' : t.left ? `zostało ${money(t.left)}` : 'rozliczone'}</small></span></button></li> })}</ul></Dialog>
}

function Settings({ api, data, act, account }: P & { account?: { email: string; signOut: () => void; setPassword: (p: string) => Promise<void> } }) {
  const s = data.settings, [budget, setBudget] = useState(dec(s.total_budget)), [res, setRes] = useState(dec(s.reserve_pct)), [msg, setMsg] = useState(''), [pw, setPw] = useState('')
  const save = () => { const b = parseMoney(budget), r = Number(res.replace(',', '.')); if ((b != null && !(b >= 0)) || !(r >= 0 && r <= 100)) return setMsg('Sprawdź budżet i rezerwę (0–100%).'); setMsg(''); act(async () => { await api.saveSettings({ total_budget: b == null ? null : zl(b), reserve_pct: r }); setMsg('Zapisano.') }) }
  const old = !s.last_download_at || Date.now() - Date.parse(s.last_download_at) > 7 * 864e5
  return <>
    <section><h2>Budżet</h2><div className="tools"><Field label="Budżet całkowity, zł"><input id="s-budget" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></Field><Field label="Rezerwa, %"><input id="s-res" inputMode="decimal" value={res} onChange={(e) => setRes(e.target.value)} /></Field><button className="primary" onClick={save}>Zapisz</button></div>{msg && <p className="hint" role="status">{msg}</p>}</section>
    <div className="cols"><section><h2>Etapy</h2><p>Nazwy, budżety, terminy i zależności etapów ustawisz w harmonogramie.</p><a className="btn" href="#harmonogram">Otwórz harmonogram</a></section><section><h2>Kategorie wydatków</h2><p>Masz ich {data.categories.length}. Dodasz je, połączysz i ustawisz im budżety na osobnym ekranie.</p><a className="btn" href="#kategorie">Zarządzaj kategoriami</a></section></div>
    <section><h2>Kopia danych</h2><p className={old ? 'warn' : ''}>{s.last_download_at ? `Ostatnio pobrana ${new Date(s.last_download_at).toLocaleDateString('pl')}.` : 'Nie była jeszcze pobierana.'}{old && ' Pobieraj ją co tydzień i trzymaj poza aplikacją.'}</p><p className="hint">Plik zawiera wszystkie wpisy, bez zdjęć. Zdjęcia są w Cloudinary.</p>
      <button onClick={() => act(async () => { exportBackup(data); await api.saveSettings({ last_download_at: new Date().toISOString() }) })}>Pobierz kopię</button></section>
    {account && <section><h2>Konto</h2><p>{account.email}</p><form className="tools" onSubmit={(e) => { e.preventDefault(); if (pw.length < 10) return setMsg('Hasło musi mieć co najmniej 10 znaków.'); account.setPassword(pw).then(() => { setPw(''); setMsg('Hasło zmienione.') }, (x) => setMsg(errorText(x))) }}><Field label="Nowe hasło"><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field><button>Zmień hasło</button><button type="button" onClick={account.signOut}>Wyloguj</button></form></section>}
  </>
}
function More({ data }: { data: Data }) {
  const now = today(), late = data.shopping.filter((b) => b.status === 'do_kupienia' && (orderBy(b, data.stages) ?? '9') <= now).length
  const clash = data.stages.filter((s) => tooEarly(s, data.stages)).length, bad = data.defects.filter((d) => d.status !== 'odebrana').length
  const notes: Record<string, [string, boolean?]> = {
    ekipy: ['kontakty, płatności i transze'], harmonogram: clash ? [`${clash} z kolizją terminów`, true] : ['etapy, schnięcie i kolejność'],
    zakupy: late ? [`${late} do zamówienia teraz`, true] : ['co i do kiedy zamówić'], oferty: [`porównania: ${data.quotes.length}`],
    usterki: [bad ? `nieodebrane: ${bad}` : 'wszystko odebrane'], instalacje: [`zdjęcia: ${data.photos.filter((p) => !p.document_id && !p.defect_id).length}`] }
  return <ul className="entries more">{EXTRA.map(([id]) => <li key={id}><a href={'#' + id}><span><b>{TITLES[id]}</b><small className={notes[id][1] ? 'over' : ''}>{notes[id][0]}</small></span><Chev /></a></li>)}
    <li><a href="#kategorie"><span><b>Kategorie</b><small>nazwy i budżety</small></span><Chev /></a></li><li><a href="#dane"><span><b>Ustawienia</b><small>budżet, kopia danych, konto</small></span><Chev /></a></li></ul>
}
