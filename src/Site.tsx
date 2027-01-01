// Usterki i zdjęcia instalacji.
import { useEffect, useState } from 'react'
import type { P } from './App'
import { errorText, shrink, type Api, type PhotoUrl } from './api'
import { today } from './form'
import { DEFECT, type Defect, type DefectStatus, type Photo } from './types'
import { day, Dialog, Field, Folder, Plus, X } from './ui'

function useUrls(api: Api, photos: Photo[]) {
  const [urls, setUrls] = useState<Record<string, PhotoUrl>>({}), [err, setErr] = useState(''), key = photos.map((p) => p.id).join()
  useEffect(() => { if (key) api.photoUrls(key.split(',')).then((u) => { setUrls(u); setErr('') }, (e) => setErr(errorText(e))) }, [key])
  return [urls, err] as const
}
type Picked = { file: File; url: string }
const pick = (l: FileList | null): Picked[] => [...(l ?? [])].map((file) => ({ file, url: URL.createObjectURL(file) }))
const AddPhoto = ({ onPick, disabled }: { onPick: (f: Picked[]) => void; disabled: boolean }) => <label className="addphoto"><Plus /> Zdjęcie<input type="file" accept="image/*" multiple disabled={disabled} onChange={(e) => { onPick(pick(e.target.files)); e.target.value = '' }} /></label>

export function Defects(p: P) {
  const { api, data } = p, now = today(), [edit, setEdit] = useState<{ d: Defect; isNew: boolean } | null>(null), [who, setWho] = useState('')
  const photos = data.photos.filter((x) => x.defect_id), [urls, err] = useUrls(api, photos)
  const list = data.defects.filter((d) => !who || d.contractor_id === who).sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
  return <>
    <div className="row"><button className="primary" onClick={() => setEdit({ isNew: true, d: { id: crypto.randomUUID(), description: '', room_id: null, contractor_id: null, due_date: null, status: 'otwarta', created_at: '' } })}><Plus /> Dodaj usterkę</button>
      <select id="u-who" aria-label="Wykonawca" style={{ width: 'auto' }} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Wszyscy wykonawcy</option>{data.contractors.filter((c) => data.defects.some((d) => d.contractor_id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
    {err && <p className="error" role="alert">{err}</p>}
    {!list.length && <p className="empty">Nie ma usterek. Dopisuj je ze zdjęciem podczas odbioru, a zobaczysz je też przy płatnościach dla wykonawcy.</p>}
    {(Object.keys(DEFECT) as DefectStatus[]).map((st) => { const a = list.filter((d) => d.status === st); return !!a.length && <section key={st}><h2>{DEFECT[st]}</h2><ul className="entries">{a.map((d) => { const ph = photos.find((x) => x.defect_id === d.id), late = st === 'otwarta' && d.due_date && d.due_date < now; return <li key={d.id}>
      <button onClick={() => setEdit({ d, isNew: false })}><span><b>{d.description}</b><small>{[data.rooms.find((r) => r.id === d.room_id)?.name ?? 'Cały dom', data.contractors.find((c) => c.id === d.contractor_id)?.name].filter(Boolean).join(' · ')}</small>{d.due_date && st !== 'odebrana' && <small className={late ? 'over' : ''}>{late ? 'po terminie, ' : 'do '}{day(d.due_date)}</small>}</span>{ph && urls[ph.id] && <img className="mini" src={urls[ph.id].thumb} alt="" />}</button></li> })}</ul></section> })}
    {edit && <DefectDialog key={edit.d.id} {...p} {...edit} onClose={() => setEdit(null)} />}
  </>
}

function DefectDialog({ api, data, reload, d, isNew, onClose }: P & { d: Defect; isNew: boolean; onClose: () => void }) {
  const [v, setV] = useState(d), [files, setFiles] = useState<Picked[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [ask, setAsk] = useState(false)
  const photos = data.photos.filter((x) => x.defect_id === d.id), [urls, uerr] = useUrls(api, photos)
  async function save() {
    if (!v.description.trim()) return setErr('Opisz usterkę.')
    setErr(''); setBusy('Zapisuję…')
    let ok = false
    try {
      const { created_at, ...row } = v
      await api.upsert('defects', { ...row, ...(isNew && api.demo ? { created_at: today() } : {}), description: v.description.trim() }); ok = true
      for (const [n, f] of files.entries()) { setBusy(`Wysyłam zdjęcie ${n + 1} z ${files.length}…`); await api.addPhoto({ defect_id: d.id }, await shrink(f.file)); setFiles((o) => o.filter((x) => x !== f)) }
      await reload(); onClose()
    } catch (e) { setErr((ok ? 'Usterka jest zapisana, ale zdjęcie nie. ' : '') + errorText(e)); setBusy('') }
  }
  const remove = async () => { setBusy('Usuwam…'); try { await api.removeDefect(d.id); await reload(); onClose() } catch (e) { setErr(errorText(e)); setBusy(''); setAsk(false) } }
  return <Dialog title={isNew ? 'Nowa usterka' : 'Usterka'} onClose={onClose} foot={<>{!isNew && <button className={ask ? 'danger' : 'quiet'} disabled={!!busy} onClick={() => (ask ? remove() : setAsk(true))}>{ask ? 'Na pewno usuń' : 'Usuń'}</button>}<span className="grow" /><button className="primary" disabled={!!busy} onClick={save}>{busy || 'Zapisz'}</button></>}>
    {(err || uerr) && <p className="error" role="alert">{err || uerr}</p>}
    <div className="grid"><Field label="Co jest do poprawy" wide><textarea id="u-desc" rows={3} autoFocus={isNew} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
      <Field label="Pomieszczenie"><select id="u-room" value={v.room_id ?? ''} onChange={(e) => setV({ ...v, room_id: e.target.value || null })}><option value="">Cały dom</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="Wykonawca"><select id="u-con" value={v.contractor_id ?? ''} onChange={(e) => setV({ ...v, contractor_id: e.target.value || null })}><option value="">Nie wybrano</option>{data.contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Poprawić do"><input id="u-due" type="date" value={v.due_date ?? ''} onChange={(e) => setV({ ...v, due_date: e.target.value || null })} /></Field>
      <Field label="Status"><select id="u-st" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as DefectStatus })}>{Object.entries(DEFECT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field></div>
    <section className="sep photos">{photos.map((x) => <figure key={x.id}>{urls[x.id] ? <a href={urls[x.id].full} target="_blank" rel="noreferrer"><img src={urls[x.id].thumb} alt="Zdjęcie usterki" /></a> : <span />}<button className="icon" aria-label="Usuń zdjęcie" disabled={!!busy} onClick={async () => { try { await api.removePhoto(x.id); await reload() } catch (e) { setErr(errorText(e)) } }}><X /></button></figure>)}
      {files.map((f) => <figure key={f.url}><img src={f.url} alt={f.file.name} /><button className="icon" aria-label="Usuń zdjęcie" disabled={!!busy} onClick={() => setFiles(files.filter((x) => x !== f))}><X /></button></figure>)}
      <AddPhoto disabled={!!busy} onPick={(f) => setFiles([...files, ...f])} /></section>
  </Dialog>
}

type Info = { room: string; category: string; stage: string; wall: string; caption: string }
const owner = (v: Info) => ({ room_id: v.room || null, category_id: v.category || null, stage_id: v.stage || null, wall: v.wall.trim(), caption: v.caption.trim() })
const InfoFields = ({ data, v, setV }: { data: P['data']; v: Info; setV: (v: Info) => void }) => <div className="grid sep">
  <Field label="Pomieszczenie"><select id="p-room" value={v.room} onChange={(e) => setV({ ...v, room: e.target.value })}><option value="">Cały dom</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
  <Field label="Kategoria"><select id="p-cat" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}><option value="">Bez kategorii</option>{data.photo_categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
  <Field label="Ściana lub miejsce"><input id="p-wall" placeholder="np. z oknem, podłoga" value={v.wall} onChange={(e) => setV({ ...v, wall: e.target.value })} /></Field>
  <Field label="Etap"><select id="p-stage" value={v.stage} onChange={(e) => setV({ ...v, stage: e.target.value })}><option value="">Nie wybrano</option>{data.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
  <Field label="Wymiary i opis" wide><textarea id="p-cap" rows={3} placeholder="np. przewód 30 cm od narożnika, 110 cm od podłogi" value={v.caption} onChange={(e) => setV({ ...v, caption: e.target.value })} /></Field></div>

// Folder jest w adresie (#instalacje/pomieszczenie/kategoria), więc działa też „wstecz” w telefonie. „-” to brak pomieszczenia lub kategorii.
const pathOf = () => location.hash.slice(1).split('/').slice(1, 3)
const to = (...ids: string[]) => ['#instalacje', ...ids.map((i) => i || '-')].join('/')

export function Gallery({ api, data, reload }: P) {
  const [path, setPath] = useState(pathOf), [add, setAdd] = useState<Info | null>(null), [names, setNames] = useState(false), [view, setView] = useState<string | null>(null), [moveErr, setMoveErr] = useState('')
  useEffect(() => { const f = () => setPath(pathOf()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  // Starsze zdjęcia i zmienione nazwy trafiają do właściwych folderów przy otwarciu galerii.
  useEffect(() => { if (data.photos.length) api.placePhotos().catch((e) => setMoveErr('Zdjęcia są widoczne, ale nie udało się ułożyć folderów w Cloudinary. ' + errorText(e))) }, [])
  const all = data.photos.filter((x) => !x.document_id && !x.defect_id).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const rooms = [...data.rooms.map((r) => ({ id: r.id, name: r.name })), { id: '', name: 'Cały dom' }], cats = [...data.photo_categories, { id: '', name: 'Bez kategorii' }]
  const find = (l: { id: string; name: string }[], id?: string) => id == null ? undefined : l.find((x) => x.id === (id === '-' ? '' : id))
  const room = find(rooms, path[0]), cat = room && find(cats, path[1])
  const inRoom = all.filter((x) => room && (x.room_id ?? '') === room.id), shown = cat ? inRoom.filter((x) => (x.category_id ?? '') === cat.id) : []
  const folders = cat ? [] : room
    ? cats.map((c) => ({ ...c, href: to(room.id, c.id), photos: inRoom.filter((x) => (x.category_id ?? '') === c.id) })).filter((f) => f.id || f.photos.length)
    : rooms.map((r) => ({ ...r, href: to(r.id), photos: all.filter((x) => (x.room_id ?? '') === r.id) }))
  const [urls, err] = useUrls(api, cat ? shown : folders.flatMap((f) => f.photos.slice(0, 1))), cur = all.find((x) => x.id === view)
  return <>
    <div className="row"><button className="primary" onClick={() => setAdd({ room: room?.id ?? '', category: cat?.id ?? '', stage: '', wall: '', caption: '' })}><Plus /> Dodaj zdjęcia</button>{!cat && <button onClick={() => setNames(true)}>Kategorie zdjęć</button>}</div>
    {room && <nav className="crumbs" aria-label="Folder"><a href={to()}>Wszystkie</a><span aria-hidden="true">/</span>{cat ? <><a href={to(room.id)}>{room.name}</a><span aria-hidden="true">/</span><b aria-current="page">{cat.name}</b></> : <b aria-current="page">{room.name}</b>}</nav>}
    {(err || moveErr) && <p className="error" role="alert">{err || moveErr}</p>}
    {!all.length && !room && <p className="empty">Zanim ekipa położy tynk, wylewkę lub płyty, sfotografuj każdą ścianę z miarką w kadrze. Później sprawdzisz, gdzie nie wiercić.</p>}
    {!cat && <div className="folders">{folders.map((f) => { const c = f.photos[0]; return <a key={f.id} href={f.href} className={c ? '' : 'none'}><span className="cover">{c && urls[c.id] ? <img src={urls[c.id].thumb} alt="" /> : <Folder />}</span><b>{f.name}</b><small>{c ? `zdjęcia: ${f.photos.length}` : 'pusty'}</small></a> })}</div>}
    {cat && (shown.length ? <div className="gallery">{shown.map((x) => <button key={x.id} onClick={() => setView(x.id)}>{urls[x.id] ? <img src={urls[x.id].thumb} loading="lazy" alt={`${room!.name}, ${cat.name} ${x.wall}`} /> : <span className="ph" />}{(x.wall || x.caption) && <small>{[x.wall, x.caption].filter(Boolean).join(' · ')}</small>}</button>)}</div>
      : <p className="empty">Ten folder jest pusty. Zdjęcia dodane tutaj od razu trafią do tego pomieszczenia i kategorii.</p>)}
    {add && <PhotoDialog api={api} data={data} reload={reload} start={add} onClose={() => setAdd(null)} />}
    {cur && <ViewDialog key={cur.id} api={api} data={data} reload={reload} x={cur} url={urls[cur.id]} onClose={() => setView(null)} />}
    {names && <CatsDialog api={api} data={data} reload={reload} onClose={() => setNames(false)} />}
  </>
}
type Sub = Pick<P, 'api' | 'data' | 'reload'> & { onClose: () => void }

function ViewDialog({ api, data, reload, x, url, onClose }: Sub & { x: Photo; url?: PhotoUrl }) {
  const [v, setV] = useState<Info>({ room: x.room_id ?? '', category: x.category_id ?? '', stage: x.stage_id ?? '', wall: x.wall, caption: x.caption }), [ask, setAsk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); await reload(); onClose() } catch (e) { setErr(errorText(e)); setBusy(false) } }
  return <Dialog title={data.rooms.find((r) => r.id === x.room_id)?.name ?? 'Cały dom'} onClose={onClose} foot={<><button className={ask ? 'danger' : 'quiet'} disabled={busy} onClick={() => (ask ? run(() => api.removePhoto(x.id)) : setAsk(true))}>{ask ? 'Na pewno usuń' : 'Usuń zdjęcie'}</button><span className="grow" /><button className="primary" disabled={busy} onClick={() => run(() => api.updatePhoto(x.id, owner(v)))}>{busy ? 'Zapisuję…' : 'Zapisz'}</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    {url && <a href={url.full} target="_blank" rel="noreferrer"><img className="large" src={url.full} alt={x.caption || 'Zdjęcie instalacji'} /></a>}
    <p className="hint">Dodane {new Date(x.created_at).toLocaleDateString('pl')}</p><InfoFields data={data} v={v} setV={setV} />
  </Dialog>
}

function CatsDialog({ api, data, reload, onClose }: Sub) {
  const [names, setNames] = useState<Record<string, string>>({}), [fresh, setFresh] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const list = data.photo_categories, n = (s: string) => s.trim().toLocaleLowerCase('pl')
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); await reload() } catch (e) { setErr(errorText(e)) } setBusy(false) }
  const free = (name: string, id = '') => { if (!name.trim()) setErr('Wpisz nazwę kategorii.'); else if (list.some((c) => c.id !== id && n(c.name) === n(name))) setErr('Taka kategoria już istnieje.'); else return true; return false }
  return <Dialog title="Kategorie zdjęć" onClose={onClose} foot={<><span className="grow" /><button onClick={onClose}>Gotowe</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <p className="hint">Zmiana nazwy kategorii przenosi też jej zdjęcia w Cloudinary. Usunąć można tylko pustą kategorię.</p>
    {list.map((c) => { const val = names[c.id] ?? c.name; return <form className="names" key={c.id} onSubmit={(e) => { e.preventDefault(); if (free(val, c.id)) run(() => api.upsert('photo_categories', { ...c, name: val.trim() })) }}><input className="grow" aria-label={`Nazwa: ${c.name}`} value={val} onChange={(e) => setNames({ ...names, [c.id]: e.target.value })} />
      {val !== c.name ? <button disabled={busy}>Zapisz</button> : <button type="button" className="icon" aria-label={`Usuń: ${c.name}`} disabled={busy} onClick={() => run(() => api.remove('photo_categories', c.id))}><X /></button>}</form> })}
    <form className="names sep" onSubmit={(e) => { e.preventDefault(); if (free(fresh)) run(async () => { await api.upsert('photo_categories', { id: crypto.randomUUID(), name: fresh.trim(), sort: Math.max(0, ...list.map((c) => c.sort)) + 1 }); setFresh('') }) }}><input id="pc-new" className="grow" aria-label="Nowa kategoria" placeholder="Nowa kategoria, np. Alarm" value={fresh} onChange={(e) => setFresh(e.target.value)} /><button disabled={busy}><Plus /> Dodaj</button></form>
  </Dialog>
}

function PhotoDialog({ api, data, reload, start, onClose }: Sub & { start: Info }) {
  const [v, setV] = useState(start), [files, setFiles] = useState<Picked[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  async function save() {
    if (!files.length) return setErr('Wybierz co najmniej jedno zdjęcie.')
    setErr('')
    try { for (const [n, f] of files.entries()) { setBusy(`Wysyłam ${n + 1} z ${files.length}…`); await api.addPhoto(owner(v), await shrink(f.file)); setFiles((o) => o.filter((x) => x !== f)) } await reload(); onClose() }
    catch (e) { setErr('Nie wszystkie zdjęcia się zapisały. ' + errorText(e)); setBusy(''); reload().catch(() => {}) }
  }
  return <Dialog title="Zdjęcia instalacji" onClose={onClose} foot={<><span className="grow" /><button className="primary" disabled={!!busy} onClick={save}>{busy || 'Zapisz'}</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <div className="photos">{files.map((f) => <figure key={f.url}><img src={f.url} alt={f.file.name} /><button className="icon" aria-label="Usuń zdjęcie" disabled={!!busy} onClick={() => setFiles(files.filter((x) => x !== f))}><X /></button></figure>)}<AddPhoto disabled={!!busy} onPick={(f) => setFiles([...files, ...f])} /></div>
    <InfoFields data={data} v={v} setV={setV} />
  </Dialog>
}
