import { useState } from 'react'
import { dec, type P } from './App'
import { errorText } from './api'
import { byStatus, gr, nextSort, parseMoney, sum, zl } from './calc'
import { today } from './form'
import { addDays, diff, earliest, endOf, freeFrom, schedule, tooEarly, waitsFor } from './plan'
import type { Stage } from './types'
import { Bar, day, Dialog, Field, money0, Plus } from './ui'

const short = (s: string) => `${s.slice(8)}.${s.slice(5, 7)}`

export function Schedule(p: P) {
  const { api, data, act } = p, stages = data.stages, now = today()
  const [edit, setEdit] = useState<Stage | null>(null), [from, setFrom] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const clash = stages.filter((s) => tooEarly(s, stages)), dated = stages.filter((s) => s.start_date)
  const save = async (next: Stage[]) => {
    setBusy(true)
    await act(async () => { for (const s of next) if (s.start_date !== stages.find((x) => x.id === s.id)!.start_date) await api.upsert('stages', { ...s }) })
    setBusy(false); setFrom(null)
  }
  const min = dated.map((s) => s.start_date!).sort()[0], max = dated.map((s) => freeFrom(s)!).sort().at(-1)!
  const span = min ? Math.max(1, diff(min, max)) : 1, pos = (d: string) => (diff(min, d) / span) * 100
  const months: string[] = []
  if (min) for (let m = min.slice(0, 7) + '-01'; m < max; m = addDays(m.slice(0, 8) + '28', 7).slice(0, 7) + '-01') if (m >= min) months.push(m)
  const step = Math.ceil(months.length / 5), preview = from ? schedule(stages, from) : null
  const finish = (a: Stage[]) => a.filter((s) => s.start_date).map((s) => endOf(s)!).sort().at(-1)
  return <>
    <div className="row"><button className="primary" onClick={() => setEdit({ id: '', name: '', sort: nextSort(stages), budget: null, start_date: null, days: 7, dry_days: 0, depends_on: stages.length ? [stages.at(-1)!.id] : [], done: false })}><Plus /> Dodaj etap</button>
      <button disabled={!stages.length} onClick={() => setFrom(now)}>Ułóż terminy od daty</button></div>
    {!!clash.length && <div className="error"><p>Za wcześnie zaczyna się: {clash.map((s) => s.name).join(', ')}. Poprzednie prace lub schnięcie jeszcze trwają.</p><button disabled={busy} onClick={() => save(schedule(stages, null))}>Przesuń kolidujące</button></div>}
    {dated.length ? <p>Koniec prac: <strong>{day(finish(stages)!)}</strong>{dated.length < stages.length && `, bez etapów, które nie mają daty (${stages.length - dated.length})`}.</p> : <p className="empty">Etapy nie mają jeszcze dat. Ustaw czas trwania etapów, a potem wybierz „Ułóż terminy od daty”.</p>}
    <div className="gantt">
      {!!min && <div className="months" aria-hidden="true">{months.filter((_, k) => k % step === 0).map((m) => <i key={m} style={{ left: pos(m) + '%' }}>{`${m.slice(5, 7)}.${m.slice(0, 4)}`}</i>)}{now >= min && now <= max && <b style={{ left: pos(now) + '%' }}>dziś</b>}</div>}
      {stages.map((s) => { const e = tooEarly(s, stages); return <button key={s.id} className={s.done ? 'done' : ''} onClick={() => setEdit(s)}>
        <span><b>{s.name}</b><small className={e ? 'over' : ''}>{s.done ? 'zakończony' : s.start_date ? `${short(s.start_date)}–${short(endOf(s)!)}${s.dry_days ? `, schnie do ${short(addDays(freeFrom(s)!, -1))}` : ''}${e ? `, możliwy od ${short(e)}` : ''}` : `bez daty, ${s.days} dni`}</small></span>
        {!!min && <span className="track">{now >= min && now <= max && <u style={{ left: pos(now) + '%' }} />}{s.start_date && <><i className={e ? 'bad' : 'paid'} style={{ left: pos(s.start_date) + '%', width: (s.days / span) * 100 + '%' }} />{!!s.dry_days && <i className="plan" style={{ left: pos(addDays(s.start_date, s.days)) + '%', width: (s.dry_days / span) * 100 + '%' }} />}</>}</span>}
      </button> })}
    </div>
    <p className="hint">Pełny pasek to praca, kreskowany to schnięcie. Czasy schnięcia są orientacyjne, więc wpisz te od producenta lub wykonawcy. Liczą się dni kalendarzowe.</p>
    {from != null && <Dialog title="Ułóż terminy" onClose={() => setFrom(null)} foot={<><span className="grow" /><button className="primary" disabled={busy || !from} onClick={() => save(preview!)}>{busy ? 'Zapisuję…' : 'Ustaw te terminy'}</button></>}>
      <Field label="Początek prac"><input id="s-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
      <p>Każdy niezakończony etap dostanie najwcześniejszy możliwy termin. Obecne daty zostaną zastąpione.</p>
      {preview && <ul className="entries">{preview.filter((s) => !s.done).map((s) => <li key={s.id} className="flat"><span>{s.name}</span><span className="amt">{day(s.start_date)}</span></li>)}</ul>}</Dialog>}
    {edit && <StageDialog key={edit.id} {...p} s={edit} onClose={() => setEdit(null)} />}
  </>
}

function StageDialog({ api, data, rows, reload, s, onClose }: P & { s: Stage; onClose: () => void }) {
  const [v, setV] = useState({ ...s, days: String(s.days), dry: String(s.dry_days), money: dec(s.budget), start: s.start_date ?? '' }), [err, setErr] = useState(''), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false)
  const mine = rows.filter((r) => s.id && r.stage === s.id), b = s.budget == null ? null : gr(s.budget)
  const e = earliest({ ...s, depends_on: v.depends_on }, data.stages)
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); await reload(); onClose() } catch (x) { setErr(errorText(x)); setBusy(false); setAsk(false) } }
  const save = () => {
    const days = Number(v.days), dry = Number(v.dry || 0), m = parseMoney(v.money)
    if (!v.name.trim()) return setErr('Wpisz nazwę etapu.')
    if (!(Number.isInteger(days) && days >= 1 && days <= 1000) || !(Number.isInteger(dry) && dry >= 0 && dry <= 365)) return setErr('Podaj liczbę dni jako liczbę całkowitą.')
    if (m != null && !(m >= 0)) return setErr('Sprawdź budżet.')
    run(() => api.upsert('stages', { id: s.id || crypto.randomUUID(), name: v.name.trim(), sort: s.sort, budget: m == null ? null : zl(m), start_date: v.start || null, days, dry_days: dry, depends_on: v.depends_on, done: v.done }))
  }
  return <Dialog title={s.name || 'Nowy etap'} onClose={onClose} foot={<>{s.id && <button className={ask ? 'danger' : 'quiet'} disabled={busy} onClick={() => (ask ? run(() => api.remove('stages', s.id)) : setAsk(true))}>{ask ? 'Na pewno usuń' : 'Usuń'}</button>}<span className="grow" /><button className="primary" disabled={busy} onClick={save}>Zapisz</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <div className="grid"><Field label="Nazwa" wide><input id="s-name" value={v.name} onChange={(x) => setV({ ...v, name: x.target.value })} /></Field>
      <Field label="Początek"><input id="s-start" type="date" value={v.start} onChange={(x) => setV({ ...v, start: x.target.value })} /></Field>
      <Field label="Praca, dni"><input id="s-days" inputMode="numeric" value={v.days} onChange={(x) => setV({ ...v, days: x.target.value })} /></Field>
      <Field label="Schnięcie, dni"><input id="s-dry" inputMode="numeric" value={v.dry} onChange={(x) => setV({ ...v, dry: x.target.value })} /></Field>
      <Field label="Budżet, zł"><input id="s-money" inputMode="decimal" value={v.money} onChange={(x) => setV({ ...v, money: x.target.value })} /></Field></div>
    {e && !v.done && v.start !== e && <p className="hint">Najwcześniej może ruszyć {day(e)}. <button type="button" className="link" onClick={() => setV({ ...v, start: e })}>Wstaw tę datę</button></p>}
    <label className="check"><input type="checkbox" checked={v.done} onChange={(x) => setV({ ...v, done: x.target.checked })} /> Etap zakończony</label>
    {mine.length > 0 && <><p>Koszty etapu: <strong>{money0(sum(mine))}</strong>{b != null && ` z ${money0(b)}`}</p><Bar s={byStatus(mine)} budget={b} /></>}
    <h2>Czeka na zakończenie</h2>
    {data.stages.filter((x) => x.id !== s.id && !(s.id && waitsFor(x.id, s.id, data.stages))).map((x) => <label className="check" key={x.id}><input type="checkbox" checked={v.depends_on.includes(x.id)} onChange={(c) => setV({ ...v, depends_on: c.target.checked ? [...v.depends_on, x.id] : v.depends_on.filter((d) => d !== x.id) })} /> {x.name}</label>)}
  </Dialog>
}
