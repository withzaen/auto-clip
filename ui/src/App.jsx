/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useRef, useState } from 'react'
import { API, api, loadFonts } from './api.js'
import { makeT, weightName } from './i18n.js'
import { anchorToAlign, drawFrame } from './draw.js'

const TABS = [['layout', 'layout'], ['caption', 'text'], ['export', 'export']]
const CANVASES = ['9:16', '4:5', '1:1', '16:9']
const LAYOUTS = ['blur', 'follow', 'split']
const DEFAULT_STYLE = {
  font_family: 'Liberation Sans', font_weight: 700, italic: false, font_size: 78, letter_spacing: 0,
  align: 'center', v_align: 'bottom', auto_position: true, pos_x: 0.5, pos_y: 0.78,
  color: '#FFFFFF', opacity: 100, highlight: '#FFFF00', stroke_color: '#000000', stroke_width: 7,
  uppercase: true, words_per_line: 4, box_width: 0.88,
}
const DEFAULT = {
  canvas: '9:16', layout: 'blur', texts: {}, cut: [], start: null, end: null, focus_x: null,
  style: DEFAULT_STYLE,
}
const ICONS = {
  plus: 'M12 5v14M5 12h14',
  layout: 'M4 5h16v14H4zM12 5v14',
  text: 'M5 6h14M12 6v13M9 19h6',
  export: 'M12 4v10M8 10l4 4 4-4M5 19h14',
  align_left: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  align_center: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  align_right: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  v_top: 'M5 4h14M12 20V8M8 12l4-4 4 4',
  v_middle: 'M5 12h14M12 4v5M9 6l3 3 3-3M12 20v-5M9 18l3-3 3 3',
  v_bottom: 'M5 20h14M12 4v12M8 12l4 4 4-4',
}

const clamp01 = v => Math.min(1, Math.max(0, v))
const clampPct = v => Math.min(100, Math.max(0, v || 0))

function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox='0 0 24 24' fill='none' stroke='currentColor'
      strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
      <path d={ICONS[name]} />
    </svg>
  )
}

function mergeSettings(saved) {
  const base = saved || {}
  return { ...DEFAULT, ...base, style: { ...DEFAULT_STYLE, ...(base.style || {}) } }
}

// Ask the desktop app for a path; in a browser fall back to a simple prompt
async function pickPath(kind, question, suggestion) {
  if (window.desktop) return window.desktop[kind](suggestion)
  return window.prompt(question, suggestion || '')
}

function weightsFor(installed, family) {
  const list = [...new Set(installed.filter(f => f.family === family && !f.italic).map(f => f.weight))]
  list.sort((a, b) => a - b)
  return list.length ? list : [400, 700]
}

export default function App() {
  const [lang, setLang] = useState(localStorage.getItem('lang') || 'en')
  const [stems, setStems] = useState([])
  const [stem, setStem] = useState('')
  const [version, setVersion] = useState(0)
  const [clips, setClips] = useState([])
  const [edits, setEdits] = useState({})
  const [number, setNumber] = useState(1)
  const [s, setS] = useState(DEFAULT)
  const [loadId, setLoadId] = useState(0)
  const [plan, setPlan] = useState(null)
  const [proxy, setProxy] = useState(null)
  const [selected, setSelected] = useState(null)
  const [editing, setEditing] = useState(null)
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState('layout')
  const [fonts, setFonts] = useState({ catalog: {}, installed: [] })
  const [config, setConfig] = useState({ output_dir: '' })
  const [status, setStatus] = useState({ running: false, log: '' })
  const [processingVideo, setProcessingVideo] = useState('')
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const latest = useRef({})
  const capInfo = useRef(null)
  const drag = useRef(null)
  const requestId = useRef(0)
  const t = makeT(lang)
  const st = s.style
  useEffect(() => {
    latest.current = { plan, proxy, style: st }    // read by the drawing loop
  })

  // One-time loading: projects, fonts, config
  useEffect(() => {
    api('/api/projects').then(list => { setStems(list); if (list.length) setStem(list[0]) }).catch(e => setMessage(String(e)))
    api('/api/fonts').then(d => { setFonts(d); loadFonts(d.installed) }).catch(() => {})
    api('/api/config').then(setConfig).catch(() => {})
  }, [])

  useEffect(() => { localStorage.setItem('lang', lang) }, [lang])

  // Load the clips of the selected project
  useEffect(() => {
    if (!stem) return
    api('/api/project/' + stem)
      .then(d => { setClips(d.clips); setEdits(d.edits); setNumber(1) })
      .catch(e => setMessage(String(e)))
  }, [stem, version])

  // Change of clip: load saved settings and prepare the preview video
  useEffect(() => {
    if (!stem || !clips.length) return
    setProxy(null)
    setPlan(null)
    setSelected(null)
    setS(mergeSettings(edits[String(number)]))
    setLoadId(x => x + 1)
    setMessage(t('preparing'))
    api(`/api/prepare/${stem}/${number}`, {})
      .then(p => { setProxy(p); setMessage('') })
      .catch(e => setMessage(String(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stem, number, clips])

  // Recompute the plan only when something structural changes (style edits are drawn locally)
  const structural = JSON.stringify([s.canvas, s.layout, s.texts, s.cut, s.start, s.end, s.focus_x,
    st.uppercase, st.words_per_line])
  useEffect(() => {
    if (!stem || !clips.length) return
    const timer = setTimeout(() => {
      const id = ++requestId.current
      setMessage(t('calculating'))
      api(`/api/plan/${stem}/${number}`, s)
        .then(p => { if (id === requestId.current) { setPlan(p); setMessage(p.note || '') } })
        .catch(e => { if (id === requestId.current) setMessage(String(e)) })
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stem, number, clips, loadId, structural])

  // Preview drawing loop
  useEffect(() => {
    let raf
    const loop = () => {
      const { plan, proxy, style } = latest.current
      const v = videoRef.current
      const c = canvasRef.current
      if (plan && proxy && v && c && v.videoWidth && v.readyState >= 2) {
        capInfo.current = drawFrame(v, c, plan, proxy, style)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  // Follow the progress of a video being processed
  useEffect(() => {
    if (!status.running) return
    const timer = setInterval(() => {
      api('/api/status').then(d => {
        setStatus(d)
        if (!d.running) {
          const base = processingVideo.split('/').pop()
          api('/api/projects').then(list => {
            setStems(list)
            setStem(base.slice(0, base.lastIndexOf('.')))
            setVersion(x => x + 1)
          })
        }
      })
    }, 2000)
    return () => clearInterval(timer)
  }, [status.running, processingVideo])

  const patch = o => setS(prev => ({ ...prev, ...o }))
  const patchStyle = o => setS(prev => ({ ...prev, style: { ...prev.style, ...o } }))
  const setText = (i, value, original) => {
    if (value === original) return
    setS(prev => ({ ...prev, texts: { ...prev.texts, [i]: value } }))
  }
  const toggleCut = i => setS(prev => ({
    ...prev,
    cut: prev.cut.includes(i) ? prev.cut.filter(x => x !== i) : [...prev.cut, i],
  }))
  const seek = time => { if (videoRef.current && proxy) videoRef.current.currentTime = time - proxy.t0 }
  const togglePlay = () => {
    const v = videoRef.current
    if (v.paused) v.play(); else v.pause()
  }

  const addVideo = async () => {
    const video = await pickPath('pickVideo', t('enterVideoPath'))
    if (!video) return
    api('/api/process', { video })
      .then(() => { setProcessingVideo(video); setStatus({ running: true, log: '' }) })
      .catch(e => setMessage(String(e)))
  }
  const chooseFolder = async () => {
    const dir = await pickPath('pickFolder', t('enterFolder'), config.output_dir)
    if (dir) api('/api/config', { output_dir: dir }).then(setConfig).catch(e => setMessage(String(e)))
  }
  const saveSettings = () => api(`/api/save/${stem}/${number}`, s)
    .then(() => { setEdits(prev => ({ ...prev, [number]: s })); setMessage(t('saved')) })
    .catch(e => setMessage(String(e)))
  const exportClip = async saveAs => {
    let outputPath = null
    if (saveAs) {
      outputPath = await pickPath('saveVideo', t('enterOutputPath'), `${config.output_dir}/${stem}_clip${number}.mp4`)
      if (!outputPath) return
    }
    setMessage(t('exporting'))
    api(`/api/export/${stem}/${number}`, { settings: s, output_path: outputPath })
      .then(d => setMessage(t('exportDone') + ' ' + d.file))
      .catch(e => setMessage(String(e)))
  }

  const onFamily = async family => {
    let installed = fonts.installed
    if (!installed.some(f => f.family === family) && fonts.catalog[family]) {
      setMessage(t('downloadingFont') + ' ' + family + '...')
      try {
        const d = await api('/api/fonts/download', { family })
        installed = d.installed
        setFonts(f => ({ ...f, installed }))
        await loadFonts(installed)
        setMessage('')
      } catch (e) {
        setMessage(String(e))
        return
      }
    }
    const w = weightsFor(installed, family)
    patchStyle({ font_family: family, font_weight: w.includes(st.font_weight) ? st.font_weight : (w.includes(400) ? 400 : w[0]) })
  }
  const importFont = async () => {
    const path = await pickPath('pickFont', t('enterFontPath'))
    if (!path) return
    try {
      const d = await api('/api/fonts/import', { path })
      setFonts(f => ({ ...f, installed: d.installed }))
      await loadFonts(d.installed)
      const w = weightsFor(d.installed, d.family)
      patchStyle({ font_family: d.family, font_weight: w.includes(400) ? 400 : w[0] })
    } catch (e) {
      setMessage(String(e))
    }
  }

  // Drag the caption in the preview
  const toCanvas = e => {
    const r = e.currentTarget.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width * plan.canvas[0], (e.clientY - r.top) / r.height * plan.canvas[1]]
  }
  const onDown = e => {
    const info = capInfo.current
    if (!plan || !info) return
    const [x, y] = toCanvas(e)
    const b = info.bbox
    if (x < b.x - 24 || x > b.x + b.w + 24 || y < b.y - 24 || y > b.y + b.h + 24) return
    const [W, H] = plan.canvas
    drag.current = { dx: info.anchor.x - x, dy: info.anchor.y - y }
    e.currentTarget.setPointerCapture(e.pointerId)
    patchStyle({ ...anchorToAlign(info.anchor.an), auto_position: false, pos_x: info.anchor.x / W, pos_y: info.anchor.y / H })
  }
  const onMove = e => {
    if (!drag.current || !plan) return
    const [x, y] = toCanvas(e)
    const [W, H] = plan.canvas
    patchStyle({ pos_x: clamp01((x + drag.current.dx) / W), pos_y: clamp01((y + drag.current.dy) / H) })
  }
  const onUp = () => { drag.current = null }

  const families = [...new Set([st.font_family, ...fonts.installed.map(f => f.family)])]
  const catalogOnly = Object.keys(fonts.catalog).filter(f => !families.includes(f))
  const weights = weightsFor(fonts.installed, st.font_family)
  const selectedWord = plan && selected !== null ? plan.words.find(w => w.i === selected) : null

  return (
    <div className='app'>

      <main className='content'>
        <header className='card topbar'>
          <span className='title'>{t('appName')}</span>
          <select value={stem} onChange={e => setStem(e.target.value)} title={t('project')}>
            {stems.map(x => <option key={x}>{x}</option>)}
          </select>
          <button className='pill' onClick={addVideo}>+ {t('addVideo')}</button>
          <span className='msg'>{status.running ? t('processing') : message}</span>
        </header>
        {status.running && <pre className='card log'>{status.log}</pre>}
        <div className='grid'>
          <section className='card clips'>
            <h4>{t('clips')}</h4>
            {clips.length === 0 && <p className='hint'>{t('noClips')}</p>}
            {clips.map((c, i) => (
              <div key={i} className={'clip' + (i + 1 === number ? ' on' : '')} onClick={() => setNumber(i + 1)}>
                {c.title}
                <div className='clip-info'>
                  <small>{t('score')} {c.score} -</small>
                  <small>{plan ? '  ' +plan.total.toFixed(1) + ' ' + t('seconds') : ''}</small>
                </div>
              </div>
            ))}
          </section>
          <section className='card stage'>
            <video ref={videoRef} src={proxy ? API + encodeURI(proxy.url) : undefined} preload='auto'
              style={{ display: 'none' }} />
            <canvas ref={canvasRef} className='canvas' onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} />
            <div className='controls'>
              <button className='pill main' onClick={togglePlay}>{t('play')}</button>
            </div>
          </section>
          <aside className='card side'>
            {tab === 'layout' && (
              <div className='sec'>
                <h4>{t('canvasSize')}</h4>
                <div className='row'>
                  {CANVASES.map(c => (
                    <button key={c} className={'pill' + (s.canvas === c ? ' on' : '')} onClick={() => patch({ canvas: c })}>{c}</button>
                  ))}
                </div>
                <h4>{t('layoutMode')}</h4>
                <div className='row wrap'>
                  {LAYOUTS.map(l => (
                    <button key={l} className={'pill' + (s.layout === l ? ' on' : '')} onClick={() => patch({ layout: l })}>
                      {t('layout_' + l)}
                    </button>
                  ))}
                </div>
                {s.layout === 'follow' && (
                  <>
                    <label className='check'>
                      <input type='checkbox' checked={s.focus_x !== null}
                        onChange={e => patch({ focus_x: e.target.checked ? 0.5 : null })} /> {t('manualCrop')}
                    </label>
                    {s.focus_x !== null && (
                      <label className='field'>{t('cropHint')}: {Math.round(s.focus_x * 100)}%
                        <input type='range' min='0' max='100' value={Math.round(s.focus_x * 100)}
                          onChange={e => patch({ focus_x: +e.target.value / 100 })} />
                      </label>
                    )}
                  </>
                )}
              </div>
            )}
            {tab === 'caption' && (
              <>
                <div className='sec'>
                  <h4>{t('typography')}</h4>
                  <select value={st.font_family} onChange={e => onFamily(e.target.value)}>
                    <optgroup label={t('installedFonts')}>
                      {families.map(f => <option key={f}>{f}</option>)}
                    </optgroup>
                    <optgroup label={t('googleFonts')}>
                      {catalogOnly.map(f => <option key={f}>{f}</option>)}
                    </optgroup>
                  </select>
                  <div className='row'>
                    <select value={st.font_weight} onChange={e => patchStyle({ font_weight: +e.target.value })}>
                      {weights.map(w => <option key={w} value={w}>{weightName(w)}</option>)}
                    </select>
                    <input type='number' min='20' max='200' value={st.font_size} title={t('fontSize')}
                      onChange={e => patchStyle({ font_size: +e.target.value || 78 })} />
                    <button className={'pill sq' + (st.italic ? ' on' : '')} onClick={() => patchStyle({ italic: !st.italic })}>I</button>
                  </div>
                  <label className='field'>{t('letterSpacing')}
                    <input type='number' step='0.5' value={st.letter_spacing}
                      onChange={e => patchStyle({ letter_spacing: +e.target.value })} />
                  </label>
                  <div className='field'>{t('alignment')}
                    <div className='row'>
                      <div className='seg'>
                        {['left', 'center', 'right'].map(a => (
                          <button key={a} className={st.align === a ? 'on' : ''}
                            onClick={() => patchStyle({ align: a, auto_position: false })}><Icon name={'align_' + a} /></button>
                        ))}
                      </div>
                      <div className='seg'>
                        {['top', 'middle', 'bottom'].map(a => (
                          <button key={a} className={st.v_align === a ? 'on' : ''}
                            onClick={() => patchStyle({ v_align: a, auto_position: false })}><Icon name={'v_' + a} /></button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <button className='pill' onClick={importFont}>{t('importFont')}</button>
                </div>
                <div className='sec'>
                  <h4>{t('fill')}</h4>
                  <div className='row'>
                    <input type='color' className='swatch' value={st.color}
                      onChange={e => patchStyle({ color: e.target.value.toUpperCase() })} />
                    <code>{st.color}</code>
                    <input type='number' min='0' max='100' value={st.opacity} title={t('opacity')}
                      onChange={e => patchStyle({ opacity: clampPct(+e.target.value) })} />
                  </div>
                  <div className='row'>
                    <input type='color' className='swatch' value={st.highlight}
                      onChange={e => patchStyle({ highlight: e.target.value.toUpperCase() })} />
                    <span>{t('activeWord')}</span>
                  </div>
                </div>
                <div className='sec'>
                  <h4>{t('stroke')}</h4>
                  <div className='row'>
                    <input type='color' className='swatch' value={st.stroke_color}
                      onChange={e => patchStyle({ stroke_color: e.target.value.toUpperCase() })} />
                    <input type='number' min='0' max='30' step='0.5' value={st.stroke_width}
                      onChange={e => patchStyle({ stroke_width: Math.max(0, +e.target.value) })} />
                  </div>
                </div>
                <div className='sec'>
                  <h4>{t('position')}</h4>
                  <label className='check'>
                    <input type='checkbox' checked={st.auto_position}
                      onChange={e => patchStyle({ auto_position: e.target.checked })} /> {t('autoPosition')}
                  </label>
                  <div className='row'>
                    <label className='field'>X (%)
                      <input type='number' min='0' max='100' value={Math.round(st.pos_x * 100)}
                        onChange={e => patchStyle({ pos_x: clampPct(+e.target.value) / 100, auto_position: false })} />
                    </label>
                    <label className='field'>Y (%)
                      <input type='number' min='0' max='100' value={Math.round(st.pos_y * 100)}
                        onChange={e => patchStyle({ pos_y: clampPct(+e.target.value) / 100, auto_position: false })} />
                    </label>
                  </div>
                </div>
                <div className='sec'>
                  <h4>{t('textOptions')}</h4>
                  <label className='check'>
                    <input type='checkbox' checked={st.uppercase}
                      onChange={e => patchStyle({ uppercase: e.target.checked })} /> {t('uppercase')}
                  </label>
                  <label className='field'>{t('wordsPerLine')}: {st.words_per_line}
                    <input type='range' min='1' max='8' value={st.words_per_line}
                      onChange={e => patchStyle({ words_per_line: +e.target.value })} />
                  </label>
                </div>
              </>
            )}
            {tab === 'export' && (
              <div className='sec'>
                <h4>{t('outputFolder')}</h4>
                <code className='path'>{config.output_dir}</code>
                <button className='pill' onClick={chooseFolder}>{t('chooseFolder')}</button>
                <button className='pill' onClick={saveSettings}>{t('save')}</button>
                <button className='pill main' onClick={() => exportClip(false)}>{t('exportMp4')}</button>
                <button className='pill' onClick={() => exportClip(true)}>{t('saveAs')}</button>
              </div>
            )}
          </aside>
        </div>
        <section className='card words'>
          <h4>{t('transcript')}</h4>
          {selectedWord && (
            <div className='tools'>
              <span>{t('selectedWord')}: <b>{selectedWord.text}</b></span>
              <button className='pill' onClick={() => setEditing(selectedWord.i)}>{t('editText')}</button>
              <button className='pill' onClick={() => toggleCut(selectedWord.i)}>
                {selectedWord.cut ? t('restoreWord') : t('cutWord')}
              </button>
              <button className='pill' onClick={() => patch({ start: selectedWord.a - 0.05 })}>{t('startHere')}</button>
              <button className='pill' onClick={() => patch({ end: selectedWord.b + 0.1 })}>{t('endHere')}</button>
              <button className='pill' onClick={() => patch({ start: null, end: null })}>{t('resetRange')}</button>
            </div>
          )}
          <div className='chips'>
            {plan && plan.words.map(w => (
              <span key={w.i}
                className={'chip' + (w.cut ? ' cut' : '') + (w.in ? '' : ' out') + (selected === w.i ? ' sel' : '')}
                onClick={() => { setSelected(w.i); seek(w.a) }}
                onDoubleClick={() => setEditing(w.i)}>
                {editing === w.i
                  ? <input autoFocus defaultValue={w.text} size={Math.max(4, w.text.length)}
                      onBlur={e => { setText(w.i, e.target.value, w.text); setEditing(null) }}
                      onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }} />
                  : w.text}
              </span>
            ))}
          </div>
          <p className='hint'>{t('wordHint')}</p>
        </section>
      </main>
      <nav className='rail'>
        {/* <div className='logo'>AC</div>*/}
        <button className='circle accent btn-plus' title={t('addVideo')} onClick={addVideo}><Icon name='plus' /></button>
        {TABS.map(([id, icon]) => (
          <button key={id} className={'circle' + (tab === id ? ' on' : '')} title={t(id)} onClick={() => setTab(id)}>
            <Icon name={icon} />
          </button>
        ))}
        <div className='grow' />
        <button className='lang' title={t('language')} onClick={() => setLang(lang === 'en' ? 'id' : 'en')}>
          {lang === 'en' ? 'EN' : 'ID'}
        </button>
      </nav>
    </div>
  )
}
