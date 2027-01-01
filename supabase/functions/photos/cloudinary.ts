// Podpisy Cloudinary. Sekret nigdy nie trafia do przeglądarki.
async function sha1(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))
}
export async function signParams(params: Record<string, string | number>, secret: string): Promise<string> {
  const s = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&')
  return [...await sha1(s + secret)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export async function signedUrl(cloud: string, publicId: string, transformation: string, secret: string): Promise<string> {
  const path = `${transformation}/${publicId}.jpg`
  const sig = btoa(String.fromCharCode(...await sha1(path + secret))).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 8)
  return `https://res.cloudinary.com/${cloud}/image/authenticated/s--${sig}--/${transformation}/v1/${publicId}.jpg`
}
