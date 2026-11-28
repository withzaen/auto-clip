const tiny = document.createElement('canvas')

// Convert style settings into pixel values for a given canvas
function deriveStyle(st, canvas) {
  const [W, H] = canvas
  const k = Math.min(W, H) / 1080
  return {
    ...st,
    fontPx: st.font_size * k,
    letterPx: st.letter_spacing * k,
    strokePx: st.stroke_width * k,
    boxPx: st.box_width * W,
  }
}

// Numpad alignment (1-9) to horizontal and vertical alignment
export function anchorToAlign(an) {
  return {
    align: an % 3 === 1 ? 'left' : an % 3 === 2 ? 'center' : 'right',
    v_align: an >= 7 ? 'top' : an >= 4 ? 'middle' : 'bottom',
  }
}

// Caption anchor of a shot: automatic (from the plan) or manual (from the style)
function anchorFor(st, shot, canvas) {
  const [W, H] = canvas
  if (st.auto_position) return shot.cap
  const row = st.v_align === 'top' ? 7 : st.v_align === 'middle' ? 4 : 1
  const col = st.align === 'left' ? 0 : st.align === 'center' ? 1 : 2
  return { x: st.pos_x * W, y: st.pos_y * H, an: row + col }
}

function drawCaption(ctx, plan, shot, t, st) {
  const chunk = plan.chunks.find(c => t >= c[0].a && t < c[c.length - 1].b + 0.1)
  if (!chunk) return null
  let active = 0
  chunk.forEach((w, i) => { if (t >= w.a) active = i })
  ctx.font = `${st.italic ? 'italic ' : ''}${st.font_weight} ${st.fontPx}px '${st.font_family}', sans-serif`
  ctx.letterSpacing = st.letterPx + 'px'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  const space = ctx.measureText(' ').width
  const lines = [[]]
  let used = 0
  chunk.forEach((w, i) => {
    const width = ctx.measureText(w.text).width
    if (used + width > st.boxPx && lines[lines.length - 1].length) {
      lines.push([])
      used = 0
    }
    lines[lines.length - 1].push({ text: w.text, width, i })
    used += width + space
  })
  const anchor = anchorFor(st, shot, plan.canvas)
  const { align, v_align } = anchorToAlign(anchor.an)
  const lineH = st.fontPx * 1.2
  const blockH = lines.length * lineH
  const top = v_align === 'top' ? anchor.y : v_align === 'middle' ? anchor.y - blockH / 2 : anchor.y - blockH
  let minX = Infinity
  let maxX = -Infinity
  lines.forEach((line, li) => {
    const total = line.reduce((sum, k) => sum + k.width, 0) + space * (line.length - 1)
    let x = align === 'left' ? anchor.x : align === 'center' ? anchor.x - total / 2 : anchor.x - total
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x + total)
    const y = top + li * lineH + st.fontPx * 0.95
    line.forEach(k => {
      if (st.strokePx > 0) {
        ctx.lineWidth = st.strokePx * 2
        ctx.strokeStyle = st.stroke_color
        ctx.strokeText(k.text, x, y)
      }
      ctx.globalAlpha = st.opacity / 100
      ctx.fillStyle = k.i === active ? st.highlight : st.color
      ctx.fillText(k.text, x, y)
      ctx.globalAlpha = 1
      x += k.width + space
    })
  })
  return { bbox: { x: minX, y: top, w: maxX - minX, h: blockH }, anchor }
}

// Draw one preview frame. Returns the caption box and anchor (used for dragging), or null.
export function drawFrame(v, c, plan, proxy, style) {
  const [W, H] = plan.canvas
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
  if (v.seeking || !plan.shots.length) return null
  const ctx = c.getContext('2d')
  const t = v.currentTime + proxy.t0
  const shot = plan.shots.find(x => t >= x.a && t < x.b)
  if (!shot) {
    // In a part that was cut: jump to the next shot
    const next = plan.shots.find(x => x.a > t)
    if (next) v.currentTime = next.a - proxy.t0
    else { v.pause(); v.currentTime = plan.shots[0].a - proxy.t0 }
    return null
  }
  const [SW, SH] = plan.src
  const vw = v.videoWidth
  const vh = v.videoHeight
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  if (shot.mode === 'blur') {
    const mw = Math.max(2, Math.round(W / 24))
    const mh = Math.max(2, Math.round(H / 24))
    if (tiny.width !== mw || tiny.height !== mh) { tiny.width = mw; tiny.height = mh }
    const sc = Math.max(mw / SW, mh / SH)
    tiny.getContext('2d').drawImage(v, 0, 0, vw, vh, (mw - SW * sc) / 2, (mh - SH * sc) / 2, SW * sc, SH * sc)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(tiny, 0, 0, mw, mh, 0, 0, W, H)
    const f = Math.min(W / SW, H / SH)
    ctx.drawImage(v, 0, 0, vw, vh, (W - SW * f) / 2, (H - SH * f) / 2, SW * f, SH * f)
  } else {
    const k = vw / SW
    shot.crops.forEach((cr, i) => {
      const r = shot.tiles[i]
      ctx.drawImage(v, cr.x * k, cr.y * k, cr.cw * k, cr.ch * k, r.x, r.y, r.w, r.h)
    })
  }
  return drawCaption(ctx, plan, shot, t, deriveStyle(style, plan.canvas))
}
