// Usterki i zdjęcia instalacji.
import { useEffect, useState } from 'react'
import type { P } from './App'
import { errorText, shrink, type Api, type PhotoUrl } from './api'
import { today } from './form'
import { DEFECT, type Defect, type DefectStatus, type Photo } from './types'
import { day, Dialog, Field, Plus, X } from './ui'

function useUrls(api: Api, photos: Photo[]) {
  const [urls, setUrls] = useState<Record<string, PhotoUrl>>({}), [err, setErr] = useState(''), key = photos.map((p) => p.id).join()
  useEffect(() => { if (key) api.photoUrls(key.split(',')).then((u) => { setUrls(u); setErr('') }, (e) => setErr(errorText(e))) }, [key])
  return [urls, err] as const
}
type Pick = { file: File; url: string }
const pick = (l: FileList | null): Pick[] => [...(l ?? [])].map((file) => ({ file, url: URL.createObjectURL(file) }))
const AddPhoto = ({ onPick, disabled }: { onPick: (f: Pick[]) => void; disabled: boolean }) => <label className="addphoto"><Plus /> Zdjęcie<input type="file" accept="image/*" multiple disabled={disabled} onChange={(e) => { onPick(pick(e.target.files)); e.target.value = '' }} /></label>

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
  const [v, setV] = useState(d), [files, setFiles] = useState<Pick[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [ask, setAsk] = useState(false)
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

export function Gallery({ api, data, reload }: P) {
  const [room, setRoom] = useState('*'), [add, setAdd] = useState(false), [view, setView] = useState<string | null>(null)
  const all = data.photos.filter((x) => !x.document_id && !x.defect_id), list = all.filter((x) => room === '*' || (x.room_id ?? '') === room).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const [urls, err] = useUrls(api, list), name = (x: Photo) => data.rooms.find((r) => r.id === x.room_id)?.name ?? 'Cały dom', cur = all.find((x) => x.id === view)
  return <>
    <div className="row"><button className="primary" onClick={() => setAdd(true)}><Plus /> Dodaj zdjęcia</button>
      <select id="g-room" aria-label="Pomieszczenie" style={{ width: 'auto' }} value={room} onChange={(e) => setRoom(e.target.value)}><option value="*">Wszystkie pomieszczenia</option><option value="">Cały dom</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
    {err && <p className="error" role="alert">{err}</p>}
    {list.length ? <div className="gallery">{list.map((x) => <button key={x.id} onClick={() => setView(x.id)}>{urls[x.id] ? <img src={urls[x.id].thumb} loading="lazy" alt={`${name(x)} ${x.wall}`} /> : <span className="ph" />}<b>{name(x)}</b><small>{[x.wall, x.caption].filter(Boolean).join(' · ')}</small></button>)}</div>
      : <p className="empty">{all.length ? 'W tym pomieszczeniu nie ma jeszcze zdjęć.' : 'Zanim ekipa położy tynk, wylewkę lub płyty, sfotografuj każdą ścianę z miarką w kadrze. Później sprawdzisz, gdzie nie wiercić.'}</p>}
    {add && <PhotoDialog api={api} data={data} reload={reload} room={room === '*' ? '' : room} onClose={() => setAdd(false)} />}
    {cur && <Dialog title={name(cur)} onClose={() => setView(null)} foot={<Remove api={api} reload={reload} id={cur.id} done={() => setView(null)} />}>
      {urls[cur.id] && <a href={urls[cur.id].full} target="_blank" rel="noreferrer"><img className="large" src={urls[cur.id].full} alt={cur.caption || name(cur)} /></a>}
      <p>{[cur.wall, data.stages.find((s) => s.id === cur.stage_id)?.name, new Date(cur.created_at).toLocaleDateString('pl')].filter(Boolean).join(' · ')}</p>{cur.caption && <p className="notes">{cur.caption}</p>}</Dialog>}
  </>
}
function Remove({ api, reload, id, done }: { api: Api; reload: () => Promise<void>; id: string; done: () => void }) {
  const [ask, setAsk] = useState(false), [err, setErr] = useState('')
  return <><button className={ask ? 'danger' : 'quiet'} onClick={async () => { if (!ask) return setAsk(true); try { await api.removePhoto(id); await reload(); done() } catch (e) { setErr(errorText(e)) } }}>{ask ? 'Na pewno usuń' : 'Usuń zdjęcie'}</button><span className="over">{err}</span></>
}
function PhotoDialog({ api, data, reload, room, onClose }: { api: Api; data: P['data']; reload: () => Promise<void>; room: string; onClose: () => void }) {
  const [v, setV] = useState({ room, stage: '', wall: '', caption: '' }), [files, setFiles] = useState<Pick[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  async function save() {
    if (!files.length) return setErr('Wybierz co najmniej jedno zdjęcie.')
    setErr('')
    try { for (const [n, f] of files.entries()) { setBusy(`Wysyłam ${n + 1} z ${files.length}…`); await api.addPhoto({ room_id: v.room || null, stage_id: v.stage || null, wall: v.wall.trim(), caption: v.caption.trim() }, await shrink(f.file)); setFiles((o) => o.filter((x) => x !== f)) } await reload(); onClose() }
    catch (e) { setErr('Nie wszystkie zdjęcia się zapisały. ' + errorText(e)); setBusy(''); reload().catch(() => {}) }
  }
  return <Dialog title="Zdjęcia instalacji" onClose={onClose} foot={<><span className="grow" /><button className="primary" disabled={!!busy} onClick={save}>{busy || 'Zapisz'}</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <div className="photos">{files.map((f) => <figure key={f.url}><img src={f.url} alt={f.file.name} /><button className="icon" aria-label="Usuń zdjęcie" disabled={!!busy} onClick={() => setFiles(files.filter((x) => x !== f))}><X /></button></figure>)}<AddPhoto disabled={!!busy} onPick={(f) => setFiles([...files, ...f])} /></div>
    <div className="grid sep"><Field label="Pomieszczenie"><select id="p-room" value={v.room} onChange={(e) => setV({ ...v, room: e.target.value })}><option value="">Cały dom</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="Ściana lub miejsce"><input id="p-wall" placeholder="np. z oknem, podłoga" value={v.wall} onChange={(e) => setV({ ...v, wall: e.target.value })} /></Field>
      <Field label="Etap"><select id="p-stage" value={v.stage} onChange={(e) => setV({ ...v, stage: e.target.value })}><option value="">Nie wybrano</option>{data.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Wymiary i opis" wide><textarea id="p-cap" rows={3} placeholder="np. przewód 30 cm od narożnika, 110 cm od podłogi" value={v.caption} onChange={(e) => setV({ ...v, caption: e.target.value })} /></Field></div>
  </Dialog>
}
