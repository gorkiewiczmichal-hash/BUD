import { useEffect, useRef, type ReactNode } from 'react'
import type { Status } from './types'

const nf = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' as never })
const nf0 = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0, useGrouping: 'always' as never })
export const money = (g: number) => nf.format(g / 100) + '\u00a0zł'
export const money0 = (g: number) => nf0.format(Math.round(g / 100) || 0) + '\u00a0zł'
export const day = (s: string | null) => (s ? s.slice(0, 10).split('-').reverse().join('.') : '')

/** Pasek: pełny = zapłacone, jasny = zamówione, kreskowany = plan. Kreska = budżet. */
export function Bar({ s, budget }: { s: Record<Status, number>; budget?: number | null }) {
  const pos = [s.zaplacone, s.zamowione, s.plan].map((v) => Math.max(0, v)), total = pos.reduce((a, b) => a + b, 0)
  const max = Math.max(total, budget ?? 0) || 1
  return <div className="bar" aria-hidden="true">{pos.map((v, i) => <i key={i} className={['paid', 'due', 'plan'][i]} style={{ width: `${(v / max) * 100}%` }} />)}
    {!!budget && total > budget && <b style={{ left: `${(budget / max) * 100}%` }} />}</div>
}

export function Dialog({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}>
    <header><h2>{title}</h2><button type="button" className="icon" aria-label="Zamknij" onClick={onClose}><X /></button></header>
    <div className="dbody">{children}</div>{foot && <footer>{foot}</footer>}
  </dialog>
}
export const Field = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) => <label className={wide ? 'field wide' : 'field'}><span>{label}</span>{children}</label>

const I = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
export const X = () => <I d="M6 6l12 12M18 6L6 18" />
export const Plus = () => <I d="M12 5v14M5 12h14" />
export const HomeI = () => <I d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
export const ListI = () => <I d="M4 6h16M4 12h16M4 18h10" />
export const RoomI = () => <I d="M4 4h16v16H4zM4 13h8M12 4v5M12 13v3" />
export const CrewI = () => <I d="M5 15a7 7 0 0114 0M3 15h18v3H3zM10 8.3V5h4v3.3" />
export const MoreI = () => <I d="M4 12h2M11 12h2M18 12h2" />
export const Gear = () => <I d="M4 7h9M17 7h3M4 17h3M11 17h9M13 5v4M7 15v4" />
export const Folder = () => <I d="M3 6.5h6l2 2.5h10v10.5H3z" />
export const Chev = () => <I d="M9 6l6 6-6 6" />
