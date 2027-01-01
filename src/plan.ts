// Harmonogram i terminy. Daty to teksty RRRR-MM-DD, a długości to dni kalendarzowe.
import type { Buy, Offer, Quote, Stage } from './types'

export const addDays = (s: string, n: number) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }
export const diff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
/** Ostatni dzień pracy; schnięcie zaczyna się dzień później. */
export const endOf = (s: Stage) => (s.start_date ? addDays(s.start_date, s.days - 1) : null)
/** Pierwszy dzień, w którym może ruszyć następny etap. */
export const freeFrom = (s: Stage) => (s.start_date ? addDays(s.start_date, s.days + s.dry_days) : null)

export function earliest(s: Stage, all: Stage[]): string | null {
  return all.filter((x) => s.depends_on.includes(x.id)).map(freeFrom).reduce((a, b) => (b && (!a || b > a) ? b : a), null)
}
export const tooEarly = (s: Stage, all: Stage[]) => { const e = earliest(s, all); return !s.done && s.start_date && e && s.start_date < e ? e : null }

/** Czy etap a czeka (także pośrednio) na etap b. */
export function waitsFor(a: string, b: string, all: Stage[], seen = new Set<string>()): boolean {
  if (seen.has(a)) return false
  seen.add(a)
  return !!all.find((s) => s.id === a)?.depends_on.some((d) => d === b || waitsFor(d, b, all, seen))
}

/** from = układa nieukończone etapy od tej daty; null = tylko przesuwa te, które zaczynają się za wcześnie. */
export function schedule(stages: Stage[], from: string | null): Stage[] {
  const out = new Map(stages.map((s) => [s.id, { ...s }])), state = new Map<string, 1 | 2>()
  const visit = (id: string) => {
    const s = out.get(id)
    if (!s || state.has(id)) return
    state.set(id, 1)
    s.depends_on.forEach(visit)
    if (!s.done) {
      const e = earliest(s, [...out.values()])
      if (from) s.start_date = e && e > from ? e : from
      else if (s.start_date && e && s.start_date < e) s.start_date = e
    }
    state.set(id, 2)
  }
  stages.forEach((s) => visit(s.id))
  return stages.map((s) => out.get(s.id)!)
}

export const needBy = (b: Buy, stages: Stage[]) => b.need_by ?? stages.find((s) => s.id === b.stage_id)?.start_date ?? null
export const orderBy = (b: Buy, stages: Stage[]) => { const n = needBy(b, stages); return n && addDays(n, -b.lead_days) }

/** Suma oferty w groszach i pozycje, których w niej brakuje. */
export function offerTotal(q: Quote, o: Offer) {
  const missing = q.lines.filter((l) => o.prices[l.id] == null)
  return { total: q.lines.reduce((a, l) => a + Math.round((o.prices[l.id] ?? 0) * 100), 0), missing }
}
/** Najtańsza z ofert, które obejmują cały zakres. */
export const bestOffer = (q: Quote) => q.lines.length ? q.offers.map((o) => ({ o, ...offerTotal(q, o) })).filter((x) => !x.missing.length).sort((a, b) => a.total - b.total)[0]?.o.id ?? null : null
