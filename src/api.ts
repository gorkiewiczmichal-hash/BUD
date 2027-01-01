import type { SupabaseClient } from '@supabase/supabase-js'
import type { Data, PhotoOwner, Quote, SaveDoc, Settings, Table } from './types'

export type PhotoUrl = { thumb: string; full: string }
export interface Api {
  demo?: boolean
  load(): Promise<Data>
  saveDoc(d: SaveDoc, expected: string | null): Promise<void>
  removeDoc(id: string): Promise<void>
  upsert(t: Table, row: { id: string } & Record<string, unknown>): Promise<void>
  remove(t: Table, id: string): Promise<void>
  mergeCategory(from: string, to: string | null): Promise<void>
  saveSettings(p: Partial<Settings>): Promise<void>
  saveQuote(q: Quote, isNew: boolean): Promise<void>
  removeDefect(id: string): Promise<void>
  addPhoto(owner: PhotoOwner, photo: Blob): Promise<void>
  updatePhoto(id: string, owner: PhotoOwner): Promise<void>
  /** Układa zdjęcia w folderach Cloudinary. */
  placePhotos(): Promise<void>
  photoUrls(ids: string[]): Promise<Record<string, PhotoUrl>>
  removePhoto(id: string): Promise<void>
}

const MESSAGES: Record<string, string> = {
  CONFLICT: 'Ktoś zmienił ten wpis w międzyczasie. Zamknij go i otwórz ponownie, żeby zobaczyć aktualną wersję.',
  BAD_SPLIT: 'Podział na pomieszczenia nie zgadza się z kwotą pozycji.',
  BAD_AMOUNT: 'Sprawdź kwoty pozycji.', BAD_PAYMENT: 'Sprawdź kwoty płatności.',
  PLAN_PAID: 'Plan nie może mieć płatności. Zmień rodzaj wpisu.',
}
export function errorText(e: unknown): string {
  const x = e as { code?: string; message?: string }
  if (x?.code === '23503') return 'Nie można usunąć, bo są do tego przypisane koszty, zdjęcia lub inne wpisy. Najpierw je przenieś.'
  for (const k in MESSAGES) if (x?.message?.includes(k)) return MESSAGES[k]
  if (/fetch|network/i.test(x?.message ?? '')) return 'Brak połączenia. Sprawdź internet i spróbuj ponownie.'
  return x?.message || 'Coś poszło nie tak. Spróbuj ponownie.'
}

export function supabaseApi(sb: SupabaseClient): Api {
  const ok = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data }
  const photos = async (body: object) => {
    const { data, error } = await sb.functions.invoke('photos', { body })
    if (error) throw new Error('Usługa zdjęć nie odpowiada. Spróbuj ponownie za chwilę.')
    return data
  }
  const cache: Record<string, PhotoUrl> = {}
  const dropPhotos = async (col: 'document_id' | 'defect_id', id: string) => { for (const p of ok(await sb.from('photos').select('id').eq(col, id)) ?? []) await photos({ action: 'delete', id: p.id }) }
  const place = async () => { for (let left = 1, n = 0; left > 0 && n < 20; n++) left = (await photos({ action: 'place' })).left }
  return {
    async load() {
      const d = ok(await sb.rpc('load_all')) as Data
      if (!d.settings) throw new Error('To konto nie ma dostępu do danych. Trzeba je dopisać do tabeli members.')
      return d
    },
    async saveDoc(doc, expected) { ok(await sb.rpc('save_document', { doc, expected })) },
    async removeDoc(id) {
      await dropPhotos('document_id', id)
      ok(await sb.from('documents').delete().eq('id', id))
    },
    async removeDefect(id) { await dropPhotos('defect_id', id); ok(await sb.from('defects').delete().eq('id', id)) },
    async saveQuote({ created_at, updated_at, ...q }, isNew) {
      if (isNew) return void ok(await sb.from('quotes').insert(q))
      if (!ok(await sb.from('quotes').update(q).eq('id', q.id).eq('updated_at', updated_at).select('id'))?.length) throw new Error('CONFLICT')
    },
    async upsert(t, row) {
      ok(await sb.from(t).upsert(row))
      // Wpis jest już zapisany. Nieudane przeniesienie powtórzy się przy otwarciu galerii.
      if (t === 'rooms' || t === 'photo_categories' || t === 'defects') await place().catch(() => {})
    },
    async updatePhoto(id, owner) { ok(await sb.from('photos').update(owner).eq('id', id)); await place().catch(() => {}) },
    placePhotos: place,
    async remove(t, id) { ok(await sb.from(t).delete().eq('id', id)) },
    async mergeCategory(from_id, to_id) { ok(await sb.rpc('merge_category', { from_id, to_id })) },
    async saveSettings(p) { ok(await sb.from('settings').update(p).eq('id', 1)) },
    async addPhoto(owner, blob) {
      const { url, fields } = await photos({ action: 'sign', owner })
      const form = new FormData()
      for (const k in fields) form.set(k, String(fields[k]))
      form.set('file', blob)
      const res = await fetch(url, { method: 'POST', body: form })
      if (!res.ok) throw new Error('Cloudinary nie przyjęło zdjęcia. Spróbuj ponownie.')
      ok(await sb.from('photos').insert({ ...owner, public_id: fields.public_id, folder: fields.asset_folder ?? null }))
    },
    async photoUrls(ids) {
      const miss = ids.filter((i) => !cache[i])
      for (let k = 0; k < miss.length; k += 50) Object.assign(cache, (await photos({ action: 'urls', ids: miss.slice(k, k + 50) })).urls)
      return Object.fromEntries(ids.filter((i) => cache[i]).map((i) => [i, cache[i]]))
    },
    async removePhoto(id) { await photos({ action: 'delete', id }) },
  }
}

/** Zmniejsza zdjęcie przed wysłaniem. Usuwa też dane o lokalizacji. */
export async function shrink(file: File, max = 2000): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`Nie umiem otworzyć pliku „${file.name}”. Użyj zdjęcia JPG lub PNG.`) })
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Nie udało się zmniejszyć zdjęcia.'))), 'image/jpeg', 0.82))
}
