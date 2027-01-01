import { useEffect, useRef, useState } from 'react'
import { errorText, shrink, type Api, type PhotoUrl } from './api'
import { docTotals, nextSort, parseMoney, zl } from './calc'
import { changeType, draftTotal, draftValue, newDraft, newItem, newPay, splitOf, toDraft, toSave, type Draft, type DraftItem } from './form'
import { DOC_TYPES, KINDS, type Data, type DocType, type Kind, type SplitMode } from './types'
import { day, Dialog, Field, money, Plus, X } from './ui'

const MODES: Record<Exclude<SplitMode, 'single'>, string> = { equal: 'Po równo', area: 'Według m²', manual: 'Ręcznie' }

export function CostForm({ api, data, docId, preset, onClose, onSaved }: { api: Api; data: Data; docId?: string; preset?: Partial<Draft>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [x, setX] = useState<Draft>(() => (docId ? toDraft(data, docId) : { ...newDraft(), ...preset }))
  const first = useRef(JSON.stringify(x))
  const [files, setFiles] = useState<{ file: File; url: string }[]>([])
  const [urls, setUrls] = useState<Record<string, PhotoUrl>>({})
  const [gone, setGone] = useState<string[]>([])
  const [more, setMore] = useState(!!docId)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(''), [ask, setAsk] = useState<'' | 'delete' | 'close'>('')
  const saved = useRef(false)
  const [newCat, setNewCat] = useState<{ item: string; name: string } | null>(null)
  async function addCat() {
    const name = newCat!.name.trim()
    if (!name) return
    const same = data.categories.find((c) => c.name.toLocaleLowerCase('pl') === name.toLocaleLowerCase('pl')), id = same?.id ?? crypto.randomUUID()
    try { if (!same) { await api.upsert('categories', { id, name, budget: null, sort: nextSort(data.categories) }); await onSaved() } item(newCat!.item, { category_id: id }); setNewCat(null) } catch (e) { setErr(errorText(e)) }
  }
  const photos = data.photos.filter((p) => p.document_id === x.id && !gone.includes(p.id)), photoKey = photos.map((p) => p.id).join()
  useEffect(() => { if (photoKey) api.photoUrls(photoKey.split(',')).then(setUrls, (e) => setErr(errorText(e))) }, [photoKey])

  const set = (p: Partial<Draft>) => setX((o) => ({ ...o, ...p }))
  const item = (id: string, p: Partial<DraftItem>) => setX((o) => ({ ...o, items: o.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }))
  const pay = (id: string, p: object) => setX((o) => ({ ...o, payments: o.payments.map((i) => (i.id === id ? { ...i, ...p } : i)) }))
  const plan = x.type === 'plan', total = draftTotal(x)
  const scheduled = x.payments.reduce((a, p) => a + (parseMoney(p.amount) || 0), 0)
  const hasPaid = !!docId && !!docTotals(data).get(docId)?.paid
  const close = () => (busy ? undefined : !saved.current && (JSON.stringify(x) !== first.current || files.length) ? setAsk('close') : onClose())

  async function save() {
    setErr('')
    const name = x.contractor.trim(), low = name.toLocaleLowerCase('pl')
    const known = data.contractors.find((c) => c.name.toLocaleLowerCase('pl') === low)
    const contractor = name ? known?.id ?? crypto.randomUUID() : null
    const doc = toSave(data, x, contractor)
    if (typeof doc === 'string') return setErr(doc)
    try {
      if (!saved.current) {
        setBusy('Zapisuję…')
        if (name && !known) await api.upsert('contractors', { id: contractor!, name, kind: x.type === 'umowa' ? 'wykonawca' : 'sklep' })
        await api.saveDoc(doc, x.expected)
        saved.current = true // przy błędzie zdjęć ponawiamy już tylko zdjęcia
      }
      for (const [n, f] of files.entries()) {
        setBusy(`Wysyłam zdjęcie ${n + 1} z ${files.length}…`)
        await api.addPhoto({ document_id: x.id }, await shrink(f.file))
        setFiles((o) => o.filter((v) => v !== f))
      }
      await onSaved(); onClose()
    } catch (e) {
      setErr((saved.current ? 'Koszt jest zapisany, ale zdjęcie nie. ' : '') + errorText(e)); setBusy('')
      if (saved.current) await onSaved().catch(() => {})
    }
  }
  async function remove() {
    setBusy('Usuwam…'); setErr('')
    try { await api.removeDoc(x.id); await onSaved(); onClose() } catch (e) { setErr(errorText(e)); setBusy(''); setAsk('') }
  }

  const roomSelect = (i: DraftItem, k: number) => <select aria-label={`Pomieszczenie ${k + 1}`} value={i.rooms[k].id} onChange={(e) => item(i.id, { rooms: i.rooms.map((r, n) => (n === k ? { ...r, id: e.target.value } : r)) })}>
    <option value="">Cały dom</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>

  return <Dialog title={docId ? DOC_TYPES[x.type] : 'Nowy koszt'} onClose={close} foot={
    ask === 'delete' ? <><span className="grow">Usunąć ten wpis razem ze zdjęciami?</span><button onClick={() => setAsk('')}>Nie</button><button className="danger" disabled={!!busy} onClick={remove}>{busy || 'Usuń'}</button></>
    : ask === 'close' ? <><span className="grow">Zamknąć bez zapisywania?</span><button onClick={() => setAsk('')}>Wróć</button><button className="danger" onClick={onClose}>Zamknij</button></>
    : <>{docId && !saved.current && <button className="quiet" disabled={!!busy} onClick={() => setAsk('delete')}>Usuń</button>}<strong className="grow sum">{money(x.type === 'zwrot' ? -total : total)}</strong>
      <button className="primary" disabled={!!busy} onClick={save}>{busy || (saved.current ? 'Wyślij zdjęcia ponownie' : 'Zapisz')}</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <fieldset disabled={!!busy || saved.current}>
      <div className="seg" role="group" aria-label="Rodzaj wpisu">{(Object.keys(DOC_TYPES) as DocType[]).map((t) => <button type="button" key={t} aria-pressed={x.type === t} disabled={t === 'plan' && hasPaid} onClick={() => setX(changeType(x, t))}>{DOC_TYPES[t]}</button>)}</div>
      {x.type === 'umowa' && <p className="hint">Faktur do tej umowy nie dodawaj osobno. Dopisz je tu jako płatności i zdjęcia, żeby kwota nie liczyła się dwa razy.</p>}
      {plan && <p className="hint">Gdy zamówisz, zmień „Plan” na paragon, fakturę lub umowę. Kwota przejdzie sama.</p>}

      {x.items.map((i, n) => {
        const parts = splitOf(data, x.type, i)
        return <section className="item" key={i.id}>
          {x.items.length > 1 && <div className="ihead"><b>Pozycja {n + 1}</b><button type="button" className="icon" aria-label={`Usuń pozycję ${n + 1}`} onClick={() => set({ items: x.items.filter((v) => v.id !== i.id) })}><X /></button></div>}
          <div className="grid">
            {plan ? <><Field label="Budżet, zł"><input id={`b${n}`} inputMode="decimal" value={i.budget} onChange={(e) => item(i.id, { budget: e.target.value })} autoFocus={!docId && !n} /></Field>
              <Field label="Oferta, zł"><input id={`o${n}`} inputMode="decimal" value={i.offer} placeholder="Jeśli już jest" onChange={(e) => item(i.id, { offer: e.target.value })} /></Field></>
              : <Field label="Kwota brutto, zł"><input id={`a${n}`} className="big" inputMode="decimal" value={i.amount} onChange={(e) => item(i.id, { amount: e.target.value })} autoFocus={!docId && !n} /></Field>}
            <Field label="Za co" wide={plan}><input id={`d${n}`} value={i.description} onChange={(e) => item(i.id, { description: e.target.value })} /></Field>
            {i.rooms.length === 1 && <Field label="Pomieszczenie">{roomSelect(i, 0)}</Field>}
            <Field label="Kategoria"><select id={`k${n}`} value={i.category_id} onChange={(e) => (e.target.value === '+' ? setNewCat({ item: i.id, name: '' }) : item(i.id, { category_id: e.target.value }))}><option value="">Bez kategorii</option>{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="+">+ Nowa kategoria…</option></select></Field>
          </div>
          {newCat?.item === i.id && <div className="split"><Field label="Nazwa nowej kategorii"><input id="newcat" autoFocus value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCat() } }} /></Field><div className="row"><button type="button" className="primary" onClick={addCat}>Dodaj kategorię</button><button type="button" onClick={() => setNewCat(null)}>Anuluj</button></div></div>}
          {i.rooms.length > 1 && <div className="split">
            <div className="seg" role="group" aria-label="Sposób podziału">{(Object.keys(MODES) as (keyof typeof MODES)[]).map((m) => <button type="button" key={m} aria-pressed={i.mode === m} onClick={() => item(i.id, { mode: m, rooms: m === 'manual' ? i.rooms.map((r, k) => ({ ...r, amount: String(zl(parts[k])).replace('.', ',') })) : i.rooms })}>{MODES[m]}</button>)}</div>
            {i.rooms.map((r, k) => <div className="srow" key={k}>{roomSelect(i, k)}
              {i.mode === 'manual' ? <input aria-label="Kwota części" inputMode="decimal" value={r.amount} onChange={(e) => item(i.id, { rooms: i.rooms.map((v, m) => (m === k ? { ...v, amount: e.target.value } : v)) })} /> : <output>{money(parts[k])}</output>}
              <button type="button" className="icon" aria-label="Usuń z podziału" onClick={() => { const rooms = i.rooms.filter((_, m) => m !== k); item(i.id, { rooms, mode: rooms.length === 1 ? 'single' : i.mode }) }}><X /></button></div>)}
            {i.mode === 'manual' && (() => { const left = (draftValue(x.type, i) || 0) - parts.reduce((a, b) => a + b, 0); return left ? <p className="hint warn">{Number.isNaN(left) ? 'Sprawdź wpisane kwoty.' : left > 0 ? `Zostało do podziału ${money(left)}.` : `O ${money(-left)} za dużo.`}</p> : null })()}
          </div>}
          <button type="button" className="link" onClick={() => { const free = data.rooms.filter((r) => !i.rooms.some((v) => v.id === r.id)).map((r) => ({ id: r.id, amount: '' })), whole = i.rooms.length === 1 && !i.rooms[0].id && free.length > 1; item(i.id, { mode: i.rooms.length === 1 ? 'equal' : i.mode, rooms: whole ? free.slice(0, 2) : [...i.rooms, free[0] ?? { id: '', amount: '' }] }) }}>{i.rooms.length > 1 ? 'Dodaj pomieszczenie' : 'Podziel na pomieszczenia'}</button>
          {more && <div className="grid">
            <Field label="Etap"><select value={i.stage_id} onChange={(e) => item(i.id, { stage_id: e.target.value })}><option value="">Bez etapu</option>{data.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <Field label="Rodzaj"><select value={i.kind} onChange={(e) => item(i.id, { kind: e.target.value as Kind })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Ilość"><input inputMode="decimal" value={i.quantity} onChange={(e) => item(i.id, { quantity: e.target.value })} /></Field>
            <Field label="Jednostka"><input value={i.unit} placeholder="m², szt." onChange={(e) => item(i.id, { unit: e.target.value })} /></Field>
            <Field label="Stawka VAT"><select value={i.vat} onChange={(e) => item(i.id, { vat: e.target.value })}><option value="">Nie podaję</option><option value="8">8%</option><option value="23">23%</option></select></Field>
            {!plan && <Field label="Budżet na to, zł"><input inputMode="decimal" value={i.budget} onChange={(e) => item(i.id, { budget: e.target.value })} /></Field>}
          </div>}
        </section>
      })}
      <div className="row"><button type="button" onClick={() => set({ items: [...x.items, newItem(x.items.at(-1)?.rooms[0].id, x.items.at(-1))] })}><Plus /> Kolejna pozycja</button>
        {!more && <button type="button" onClick={() => setMore(true)}>Więcej pól</button>}</div>

      <div className="grid sep">
        <Field label={plan ? 'Data wpisu' : 'Data'}><input type="date" value={x.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="Wykonawca lub sklep"><input list="cons" value={x.contractor} onChange={(e) => set({ contractor: e.target.value })} /></Field>
        <datalist id="cons">{data.contractors.map((c) => <option key={c.id} value={c.name} />)}</datalist>
        {more && <><Field label="Numer dokumentu"><input value={x.number} onChange={(e) => set({ number: e.target.value })} /></Field>
          <Field label="Uwagi"><input value={x.notes} onChange={(e) => set({ notes: e.target.value })} /></Field></>}
        {x.type === 'zwrot' && <Field label="Zwrot z zakupu" wide><select value={x.refund_of} onChange={(e) => set({ refund_of: e.target.value })}><option value="">Nie wskazuję</option>
          {data.documents.filter((d) => d.type !== 'zwrot' && d.type !== 'plan').map((d) => <option key={d.id} value={d.id}>{day(d.doc_date)} · {data.contractors.find((c) => c.id === d.contractor_id)?.name ?? DOC_TYPES[d.type]} · {data.items.find((i) => i.document_id === d.id)?.description}</option>)}</select></Field>}
      </div>

      {!plan && <section className="sep"><label className="check"><input type="checkbox" checked={x.paidNow} onChange={(e) => set({ paidNow: e.target.checked, payments: e.target.checked ? [] : x.payments })} /> {x.type === 'zwrot' ? 'Pieniądze już wróciły' : 'Zapłacone w całości'}</label>
        {!x.paidNow && <>{x.payments.map((p, n) => <div className="pay" key={p.id}>
          <Field label="Kwota, zł"><input inputMode="decimal" value={p.amount} onChange={(e) => pay(p.id, { amount: e.target.value })} /></Field>
          <Field label="Termin"><input type="date" value={p.due} onChange={(e) => pay(p.id, { due: e.target.value })} /></Field>
          <Field label="Zapłacono dnia"><input type="date" value={p.paid} onChange={(e) => pay(p.id, { paid: e.target.value })} /></Field>
          <Field label="Opis"><input value={p.note} placeholder="np. zaliczka" onChange={(e) => pay(p.id, { note: e.target.value })} /></Field>
          <button type="button" className="icon" aria-label={`Usuń płatność ${n + 1}`} onClick={() => set({ payments: x.payments.filter((v) => v.id !== p.id) })}><X /></button></div>)}
          <div className="row"><button type="button" onClick={() => set({ payments: [...x.payments, { ...newPay(), amount: total > scheduled ? String(zl(total - scheduled)).replace('.', ',') : '' }] })}><Plus /> Płatność lub transza</button>
            {total !== scheduled && x.payments.length > 0 && <span className="hint warn">{total > scheduled ? `Bez ustalonej płatności: ${money(total - scheduled)}` : `Płatności są wyższe o ${money(scheduled - total)}`}</span>}</div></>}
      </section>}
    </fieldset>

    <section className="sep"><div className="photos">
      {photos.map((p) => <figure key={p.id}>{urls[p.id] ? <a href={urls[p.id].full} target="_blank" rel="noreferrer"><img src={urls[p.id].thumb} alt="Zdjęcie dokumentu" /></a> : <span />}
        <button type="button" className="icon" aria-label="Usuń zdjęcie" disabled={!!busy} onClick={async () => { try { await api.removePhoto(p.id); setGone((g) => [...g, p.id]); await onSaved() } catch (e) { setErr(errorText(e)) } }}><X /></button></figure>)}
      {files.map((f) => <figure key={f.url}><img src={f.url} alt={f.file.name} /><button type="button" className="icon" aria-label="Usuń zdjęcie" disabled={!!busy} onClick={() => setFiles(files.filter((v) => v !== f))}><X /></button></figure>)}
      <label className="addphoto"><Plus /> Zdjęcie<input type="file" accept="image/*" multiple disabled={!!busy} onChange={(e) => { setFiles([...files, ...[...(e.target.files ?? [])].map((file) => ({ file, url: URL.createObjectURL(file) }))]); e.target.value = '' }} /></label>
    </div></section>
  </Dialog>
}
