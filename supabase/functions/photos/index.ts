import { withSupabase } from 'npm:@supabase/server@1'
import { signedUrl, signParams } from './cloudinary.ts'

const env = (k: string) => {
  const v = Deno.env.get(k)
  if (!v) throw new Error(`Brak sekretu ${k}`)
  return v
}
const bad = (error: string, status = 400) => Response.json({ error }, { status })

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    // Zapytania idą z uprawnieniami użytkownika, więc obowiązują reguły dostępu bazy.
    const { data: me } = await ctx.supabase.from('members').select('user_id').limit(1)
    if (!me?.length) return bad('Brak dostępu', 403)

    const body = await req.json().catch(() => null)
    const cloud = env('CLOUDINARY_CLOUD_NAME'), key = env('CLOUDINARY_API_KEY'), secret = env('CLOUDINARY_API_SECRET')
    const timestamp = Math.floor(Date.now() / 1000)

    if (body?.action === 'sign') {
      const params = { public_id: `wykanczanie/${crypto.randomUUID()}`, timestamp, type: 'authenticated' }
      return Response.json({
        url: `https://api.cloudinary.com/v1_1/${cloud}/image/upload`,
        fields: { ...params, api_key: key, signature: await signParams(params, secret) },
      })
    }

    if (body?.action === 'urls' && Array.isArray(body.ids) && body.ids.length <= 50) {
      const { data, error } = await ctx.supabase.from('photos').select('id, public_id').in('id', body.ids)
      if (error) return bad('Nie udało się odczytać zdjęć', 500)
      const urls: Record<string, { thumb: string; full: string }> = {}
      for (const p of data) {
        urls[p.id] = {
          thumb: await signedUrl(cloud, p.public_id, 'c_fill,h_240,w_240', secret),
          full: await signedUrl(cloud, p.public_id, 'c_limit,w_2000', secret),
        }
      }
      return Response.json({ urls })
    }

    if (body?.action === 'delete' && typeof body.id === 'string') {
      const { data } = await ctx.supabase.from('photos').select('public_id').eq('id', body.id).maybeSingle()
      if (!data) return bad('Nie ma takiego zdjęcia', 404)
      const params = { invalidate: 'true', public_id: data.public_id, timestamp, type: 'authenticated' }
      const form = new FormData()
      for (const [k, v] of Object.entries({ ...params, api_key: key, signature: await signParams(params, secret) })) form.set(k, String(v))
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/destroy`, { method: 'POST', body: form })
      const out = await res.json().catch(() => ({}))
      if (out.result !== 'ok' && out.result !== 'not found') return bad('Cloudinary nie usunęło zdjęcia', 502)
      const { error } = await ctx.supabase.from('photos').delete().eq('id', body.id)
      return error ? bad('Nie udało się usunąć wpisu', 500) : Response.json({ ok: true })
    }
    return bad('Nieznana operacja')
  }),
}
