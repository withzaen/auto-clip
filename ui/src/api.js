export const API = 'http://localhost:8000'

export async function api(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
  const res = await fetch(API + path, options)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

const loaded = new Set()

// Register installed font files with the browser so the preview can use them
export async function loadFonts(list) {
  for (const f of list) {
    if (loaded.has(f.file)) continue
    loaded.add(f.file)
    try {
      const face = new FontFace(f.family, 'url(' + API + f.url + ')', {
        weight: String(f.weight),
        style: f.italic ? 'italic' : 'normal',
      })
      await face.load()
      document.fonts.add(face)
    } catch {
      loaded.delete(f.file)
    }
  }
}
