import { useState } from 'react'
import { dec, Groups, type P } from './App'
import { errorText } from './api'
import { byStatus, gr, nextSort, parseMoney, sum, zl } from './calc'
import type { Category } from './types'
import { Bar, Chev, Dialog, Field, money, money0, Plus } from './ui'

export function Categories(p: P) {
  const { api, data, rows, act } = p, list = data.categories
  const [edit, setEdit] = useState<Category | null>(null), [busy, setBusy] = useState(false)
  const swap = async (k: number, to: number) => {
    setBusy(true)
    const order = [...list]; [order[k], order[to]] = [order[to], order[k]]
    await act(async () => { for (const [n, c] of order.entries()) if (c.sort !== n + 1) await api.upsert('categories', { ...c, sort: n + 1 }) })
    setBusy(false)
  }
  const none = rows.filter((r) => !r.category), planned = list.reduce((a, c) => a + gr(c.budget), 0)
  return <>
    <p className="hint">Dotknij kategorii, żeby zmienić nazwę lub budżet, zobaczyć koszty albo połączyć ją z inną.{!!planned && ` Budżety kategorii razem: ${money0(planned)}.`}</p>
    <div className="row"><button className="primary" onClick={() => setEdit({ id: '', name: '', budget: null, sort: nextSort(list) })}><Plus /> Dodaj kategorię</button><a className="btn" href="#koszty">Wróć do kosztów</a></div>
    <ul className="cats">{list.map((c, k) => {
      const mine = rows.filter((r) => r.category === c.id), v = sum(mine), b = c.budget == null ? null : gr(c.budget)
      return <li key={c.id}><button onClick={() => setEdit(c)}><span>{c.name}<small className={b != null && v > b ? 'over' : ''}>{b == null ? 'bez budżetu' : v > b ? `${money0(v - b)} ponad budżet` : `zostaje ${money0(b - v)} z ${money0(b)}`}</small></span><strong>{money0(v)}</strong><Bar s={byStatus(mine)} budget={b} /></button>
        <button className="icon up" aria-label={`Przesuń wyżej: ${c.name}`} disabled={busy || !k} onClick={() => swap(k, k - 1)}><Chev /></button><button className="icon" aria-label={`Przesuń niżej: ${c.name}`} disabled={busy || k === list.length - 1} onClick={() => swap(k, k + 1)}><Chev /></button></li>
    })}</ul>
    {!!none.length && <p>Koszty bez kategorii: <strong>{money(sum(none))}</strong>. <a href="#koszty" onClick={() => p.setFilters({ category: '-' })}>Pokaż je</a></p>}
    {edit && <CategoryDialog key={edit.id} {...p} c={edit} onClose={() => setEdit(null)} />}
  </>
}

function CategoryDialog({ api, data, rows, reload, open, c, onClose }: P & { c: Category; onClose: () => void }) {
  const [name, setName] = useState(c.name), [budget, setBudget] = useState(dec(c.budget)), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false), [to, setTo] = useState('')
  const mine = rows.filter((r) => c.id && r.category === c.id)
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); await reload(); onClose() } catch (e) { setErr(errorText(e)); setBusy(false) } }
  const save = () => {
    const n = name.trim(), b = parseMoney(budget)
    if (!n) return setErr('Wpisz nazwę kategorii.')
    if (data.categories.some((x) => x.id !== c.id && x.name.toLocaleLowerCase('pl') === n.toLocaleLowerCase('pl'))) return setErr('Taka kategoria już istnieje. Żeby je połączyć, wybierz „Usuń lub połącz”.')
    if (b != null && !(b >= 0)) return setErr('Sprawdź budżet. Wpisz go np. tak: 12000.')
    run(() => api.upsert('categories', { id: c.id || crypto.randomUUID(), name: n, sort: c.sort, budget: b == null ? null : zl(b) }))
  }
  return <Dialog title={c.name || 'Nowa kategoria'} onClose={onClose} foot={del
    ? <><button disabled={busy} onClick={() => setDel(false)}>Wróć</button><span className="grow" /><button className="danger" disabled={busy} onClick={() => run(() => api.mergeCategory(c.id, to || null))}>{mine.length ? 'Przenieś koszty i usuń' : 'Usuń kategorię'}</button></>
    : <>{c.id && <button className="quiet" disabled={busy} onClick={() => setDel(true)}>Usuń lub połącz</button>}<span className="grow" /><button className="primary" disabled={busy} onClick={save}>Zapisz</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    {del ? mine.length ? <><p>W tej kategorii są koszty na {money(sum(mine))}. Żaden nie zniknie, tylko zmieni kategorię. Budżet usuwanej kategorii nie przechodzi dalej.</p>
      <Field label="Przenieś koszty do"><select id="k-to" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Bez kategorii</option>{data.categories.filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></>
      : <p>Ta kategoria nie ma kosztów, więc można ją bezpiecznie usunąć.</p>
    : <><div className="grid"><Field label="Nazwa"><input id="k-name" value={name} autoFocus={!c.id} onChange={(e) => setName(e.target.value)} /></Field><Field label="Budżet, zł"><input id="k-budget" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></Field></div>
      {mine.length > 0 && <><h2>Koszty: {money(sum(mine))}</h2><Groups data={data} rows={mine} dims={['room']} open={(id) => { onClose(); open(id) }} /></>}</>}
  </Dialog>
}
