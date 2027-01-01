import { createClient, type Session } from '@supabase/supabase-js'
import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/overpass'
import { supabaseApi } from './api'
import { App } from './App'
import './style.css'
import { Field } from './ui'

const root = createRoot(document.getElementById('root')!)
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_KEY: key } = import.meta.env

function Live() {
  const sb = useMemo(() => createClient(url, key), []), api = useMemo(() => supabaseApi(sb), [sb])
  const [session, setSession] = useState<Session | null | undefined>()
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { const { data } = sb.auth.onAuthStateChange((_, s) => setSession(s)); return () => data.subscription.unsubscribe() }, [sb])
  if (session === undefined) return <main className="center"><p>Wczytuję…</p></main>
  if (session) return <App key={session.user.id} api={api} account={{ email: session.user.email ?? '', signOut: () => void sb.auth.signOut(), setPassword: async (password) => { const { error } = await sb.auth.updateUser({ password }); if (error) throw error } }} />
  return <main className="center"><form className="login" onSubmit={async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    const f = new FormData(e.currentTarget)
    const { error } = await sb.auth.signInWithPassword({ email: String(f.get('email')), password: String(f.get('password')) })
    if (error) setErr(error.code === 'invalid_credentials' ? 'Zły e-mail lub hasło.' : 'Nie udało się zalogować. Sprawdź internet i spróbuj ponownie.')
    setBusy(false)
  }}><h1>Wykańczanie domu</h1>{err && <p className="error" role="alert">{err}</p>}
    <Field label="E-mail"><input name="email" type="email" autoComplete="username" required /></Field>
    <Field label="Hasło"><input name="password" type="password" autoComplete="current-password" required /></Field>
    <button className="primary" disabled={busy}>{busy ? 'Loguję…' : 'Zaloguj się'}</button></form></main>
}

if (import.meta.env.MODE === 'demo') import('./demo').then(({ demoApi }) => { const api = demoApi(); root.render(<StrictMode><App api={api} /></StrictMode>) })
else root.render(<StrictMode>{url && key ? <Live /> : <main className="center"><p>Brakuje adresu bazy. Uzupełnij plik .env.production według README.</p></main>}</StrictMode>)
