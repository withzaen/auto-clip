import json
import subprocess
from pathlib import Path

import faces

# ===== Settings =====
CANVAS = {'9:16': (1080, 1920), '4:5': (1080, 1350), '1:1': (1080, 1080), '16:9': (1920, 1080)}
MAX_GAP = 0.7         # a pause longer than this (seconds) counts as dead air
PAD = 0.12            # pause kept on each side of a cut
FILLERS = {'eee', 'ee', 'eh', 'ehm', 'emm', 'hmm', 'anu'}
ENCODER = 'h264_nvenc'    # use 'libx264' if GPU encoding fails
FONTS_DIR = 'fonts'
BS = chr(92)          # backslash, used for ASS override tags
NL = chr(10)          # newline

DEFAULT_STYLE = {
    'font_family': 'Liberation Sans', 'font_weight': 700, 'italic': False,
    'font_size': 78, 'letter_spacing': 0.0,
    'align': 'center', 'v_align': 'bottom',
    'auto_position': True, 'pos_x': 0.5, 'pos_y': 0.78,
    'color': '#FFFFFF', 'opacity': 100, 'highlight': '#FFFF00',
    'stroke_color': '#000000', 'stroke_width': 7,
    'uppercase': True, 'words_per_line': 4, 'box_width': 0.88,
}
LEGACY_CLIP_KEYS = (('judul', 'title'), ('skor', 'score'), ('alasan', 'reason'), ('teks', 'text'))


def load_project(stem):
    work = Path('work') / stem
    segments = json.loads((work / 'transcript.json').read_text(encoding='utf-8'))
    clips = json.loads((work / 'clips.json').read_text(encoding='utf-8'))
    for clip in clips:    # support files written by older versions
        for old, new in LEGACY_CLIP_KEYS:
            if old in clip:
                clip[new] = clip.pop(old)
    words = [w for s in segments for w in s['words']]
    for i, w in enumerate(words):
        w['i'] = i
    return work, clips, words


def migrate_settings(settings):
    # Convert settings saved by older versions to the current shape
    s = dict(settings)
    if 'fokus_x' in s:
        s['focus_x'] = s.pop('fokus_x')
    style = dict(s.get('style') or {})
    for key in ('font_size', 'highlight', 'uppercase'):
        if key in s:
            style[key] = s.pop(key)
    s.pop('margin_pct', None)
    s['style'] = style
    return s


def read_edits(stem):
    f = Path('work') / stem / 'edits.json'
    if not f.exists():
        return {}
    return {k: migrate_settings(v) for k, v in json.loads(f.read_text(encoding='utf-8')).items()}


def save_edits(stem, number, settings):
    edits = read_edits(stem)
    edits[str(number)] = settings
    f = Path('work') / stem / 'edits.json'
    f.write_text(json.dumps(edits, ensure_ascii=False, indent=1), encoding='utf-8')


def clean_word(word):
    return ''.join(c for c in word.lower() if c.isalnum())


def plan_cuts(words, cut):
    # Returns the words that stay in the video and the time intervals (original video time)
    kept, intervals = [], []
    start, prev, removed = 0.0, None, False
    for w in words:
        if clean_word(w['w']) in FILLERS or w['i'] in cut:
            removed = True
            continue
        if prev is None:
            start = max(0.0, w['start'] - 0.08)
        else:
            gap = w['start'] - prev['end']
            end_a = prev['end'] + PAD
            start_b = w['start'] - PAD
            if (gap > MAX_GAP or removed) and start_b > end_a:
                intervals.append([start, end_a])
                start = start_b
        kept.append(w)
        prev = w
        removed = False
    if prev is not None:
        intervals.append([start, prev['end'] + 0.15])
    return kept, intervals


def speaker_at(scene, t):
    sp = scene['speaker']
    if not sp:
        return 0
    return sp[max(0, min(len(sp) - 1, int((t - scene['t0']) * scene['fps'])))]


def find_scene(fd, t):
    for scene in fd['scenes']:
        if scene['a'] <= t < scene['b']:
            return scene
    return fd['scenes'][-1]


def split_shots(intervals, fd):
    # Split intervals at camera cuts and at speaker changes (at least 0.8 s per shot)
    shots = []
    for a, b in intervals:
        points = [a] + [s['a'] for s in fd['scenes'] if a < s['a'] < b] + [b]
        for u, v in zip(points[:-1], points[1:]):
            scene = find_scene(fd, (u + v) / 2)
            start, p = u, speaker_at(scene, u)
            if len(scene['people']) >= 2:
                t = u + 0.2
                while t < v:
                    q = speaker_at(scene, t)
                    if q != p and t - start >= 0.8 and v - t >= 0.8:
                        shots.append({'a': start, 'b': t, 'p': p, 'sc': scene['i']})
                        start, p = t, q
                    t += 0.2
            shots.append({'a': start, 'b': v, 'p': p, 'sc': scene['i']})
    return shots


def crop_size(sw, sh, tw, th):
    ch = sh
    cw = int(ch * tw / th)
    if cw > sw:
        cw = sw
        ch = int(cw * th / tw)
    return cw // 2 * 2, ch // 2 * 2


def make_crop(person, sw, sh, tile, zoom=False):
    cw, ch = crop_size(sw, sh, tile['w'], tile['h'])
    y_ratio = 0.5
    if zoom:    # zoom in: crop width is about 3.2 times the face width
        cw = min(cw, max(int(person['w'] * 3.2), int(sw * 0.3))) // 2 * 2
        ch = min(sh, int(cw * tile['h'] / tile['w'])) // 2 * 2
        y_ratio = 0.4    # face slightly above the middle
    x = int(min(max(person['cx'] - cw / 2, 0), sw - cw)) // 2 * 2
    y = int(min(max(person['cy'] - ch * y_ratio, 0), sh - ch)) // 2 * 2
    return {'x': x, 'y': y, 'cw': cw, 'ch': ch}


def build_chunks(kept, texts, uppercase, per_line):
    items = []
    for w in kept:
        text = texts.get(str(w['i']), w['w']).strip(',.;:')
        if uppercase:
            text = text.upper()
        if text:
            items.append({'i': w['i'], 'text': text, 'a': w['start'], 'b': w['end']})
    chunks, current = [], []
    for item in items:
        if current and (len(current) >= per_line or item['a'] - current[-1]['b'] > 0.4):
            chunks.append(current)
            current = []
        current.append(item)
    if current:
        chunks.append(current)
    return chunks


def caption_anchor(mode, st, W, H):
    # Returns (x, y, numpad alignment) of the caption anchor point, in canvas pixels
    if st['auto_position']:
        if mode == 'split':
            return W * 0.5, H * 0.5, 5
        margin = (0.245 if mode == 'blur' else 0.2) if H > W else 0.08
        return W * 0.5, H * (1 - margin), 2
    row = {'top': 7, 'middle': 4, 'bottom': 1}[st['v_align']]
    col = {'left': 0, 'center': 1, 'right': 2}[st['align']]
    return W * st['pos_x'], H * st['pos_y'], row + col


def build_plan(video, number, settings=None):
    video = Path(video)
    work, clips, words = load_project(video.stem)
    clip = clips[number - 1]
    s = migrate_settings(settings or {})
    style = {**DEFAULT_STYLE, **s['style']}
    layout = s.get('layout') or 'blur'
    focus_x = s.get('focus_x')
    texts = {str(k): v for k, v in (s.get('texts') or {}).items()}
    cut = {int(x) for x in (s.get('cut') or [])}
    start = clip['start'] if s.get('start') is None else s['start']
    end = clip['end'] if s.get('end') is None else s['end']
    W, H = CANVAS[s.get('canvas') or '9:16']
    SW, SH = faces.video_size(video)

    inside = [w for w in words if w['start'] >= start - 0.05 and w['end'] <= end + 0.05]
    kept, intervals = plan_cuts(inside, cut)

    fd = None
    if layout in ('follow', 'split') and focus_x is None:
        fd = faces.analyze(video, clip['start'], clip['end'], work / f'faces_{number}.json')
    if fd:
        shots = split_shots(intervals, fd)
    else:
        shots = [{'a': a, 'b': b, 'p': 0, 'sc': 0} for a, b in intervals]

    if H >= W:
        tiles2 = [{'x': 0, 'y': 0, 'w': W, 'h': H // 2},
                  {'x': 0, 'y': H // 2, 'w': W, 'h': H - H // 2}]
    else:
        tiles2 = [{'x': 0, 'y': 0, 'w': W // 2, 'h': H},
                  {'x': W // 2, 'y': 0, 'w': W - W // 2, 'h': H}]
    tile1 = {'x': 0, 'y': 0, 'w': W, 'h': H}
    no_face = 0
    for sh in shots:    # every shot has its own mode: follow, split, or blur
        if layout == 'blur':
            people = []
        elif focus_x is not None:
            people = [{'cx': focus_x * SW, 'cy': SH / 2, 'w': SH / 3}]
        elif fd:
            people = fd['scenes'][sh['sc']]['people']
        else:
            people = []
        if not people:
            sh['mode'], sh['tiles'], sh['crops'] = 'blur', [], []
            if layout != 'blur':
                no_face += 1
        elif layout == 'split' and len(people) >= 2:
            sh['mode'], sh['tiles'] = 'split', tiles2
            sh['crops'] = [make_crop(p, SW, SH, t, zoom=True) for p, t in zip(people[:2], tiles2)]
        else:
            sh['mode'], sh['tiles'] = 'follow', [tile1]
            sh['crops'] = [make_crop(people[min(sh['p'], len(people) - 1)], SW, SH, tile1)]
        x, y, an = caption_anchor(sh['mode'], style, W, H)
        sh['cap'] = {'x': x, 'y': y, 'an': an}
    note = ''
    if no_face:
        note = 'Some parts have no detected face and use Blur. Use manual crop position to choose yourself.'

    offsets, total = [], 0.0
    for sh in shots:
        offsets.append(total)
        total += sh['b'] - sh['a']

    editor = []    # all words around the clip (8 s margin) for the transcript editor
    for w in words:
        if clip['start'] - 8 <= w['start'] and w['end'] <= clip['end'] + 8:
            editor.append({'i': w['i'], 'text': texts.get(str(w['i']), w['w']),
                           'a': w['start'], 'b': w['end'], 'cut': w['i'] in cut,
                           'in': start - 0.05 <= w['start'] and w['end'] <= end + 0.05})

    return {'canvas': [W, H], 'src': [SW, SH], 'layout': layout, 'start': start, 'end': end,
            'shots': shots, 'chunks': build_chunks(kept, texts, style['uppercase'], int(style['words_per_line'])),
            'words': editor, 'style': style, 'total': total, 'offsets': offsets, 'note': note}


def shot_index(t, shots):
    for i, sh in enumerate(shots):
        if sh['a'] - 0.001 <= t <= sh['b'] + 0.001:
            return i
    return None


def map_time(t, shots, offsets):
    # Convert a time in the original video to a time in the trimmed output
    for sh, off in zip(shots, offsets):
        if sh['a'] - 0.001 <= t <= sh['b'] + 0.001:
            return off + (t - sh['a'])
    return None


def fmt_time(t):
    h = int(t // 3600)
    m = int(t % 3600 // 60)
    s = t % 60
    return f'{h}:{m:02d}:{s:05.2f}'


def ass_style_color(hex_value, opacity=100):
    h = hex_value.lstrip('#')
    alpha = round((100 - opacity) / 100 * 255)
    return '&H%02X%s' % (alpha, (h[4:6] + h[2:4] + h[0:2]).upper())


def ass_tag_color(hex_value):
    h = hex_value.lstrip('#')
    return '&H' + (h[4:6] + h[2:4] + h[0:2]).upper() + '&'


def write_ass(plan, path):
    W, H = plan['canvas']
    st = plan['style']
    k = min(W, H) / 1080
    family = st['font_family']
    font_px = int(st['font_size'] * k)
    outline = round(st['stroke_width'] * k, 1)
    spacing = round(st['letter_spacing'] * k, 1)
    margin = int(W * (1 - st['box_width']) / 2)
    weight = int(st['font_weight'])
    bold = -1 if weight == 700 else (0 if weight == 400 else weight)
    italic = -1 if st['italic'] else 0
    base = ass_style_color(st['color'], st['opacity'])
    edge = ass_style_color(st['stroke_color'], 100)
    header = f'''[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{family},{font_px},{base},{base},{edge},&H00000000,{bold},{italic},0,0,100,100,{spacing},0,1,{outline},0,2,{margin},{margin},0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'''
    hi = '{' + BS + 'c' + ass_tag_color(st['highlight']) + '}'
    lo = '{' + BS + 'c' + ass_tag_color(st['color']) + '}'
    shots, offsets = plan['shots'], plan['offsets']
    lines = []
    for chunk in plan['chunks']:
        for i, w in enumerate(chunk):
            start = map_time(w['a'], shots, offsets)
            ix = shot_index(w['a'], shots)
            if start is None or ix is None:
                continue
            cap = shots[ix]['cap']
            pos = '{' + BS + 'an%d' % cap['an'] + BS + 'pos(%d,%d)}' % (cap['x'], cap['y'])
            if i + 1 < len(chunk):
                nxt = map_time(chunk[i + 1]['a'], shots, offsets)
                end = nxt if nxt is not None else start + (w['b'] - w['a'])
            else:
                last = map_time(w['b'], shots, offsets)
                end = (last if last is not None else start + 0.3) + 0.1
            if end <= start:
                end = start + 0.1
            text = ' '.join((hi + x['text'] + lo) if j == i else x['text'] for j, x in enumerate(chunk))
            lines.append(f'Dialogue: 0,{fmt_time(start)},{fmt_time(end)},Default,,0,0,0,,{pos}{text}')
    Path(path).write_text(header + NL.join(lines) + NL, encoding='utf-8')


def crop_filter(c, tw, th):
    return 'crop=%d:%d:%d:%d,scale=%d:%d,setsar=1' % (c['cw'], c['ch'], c['x'], c['y'], tw, th)


def render(video, number, settings=None, out_path=None):
    video = Path(video)
    plan = build_plan(video, number, settings)
    if not plan['shots']:
        raise ValueError('No words in the range of this clip')
    W, H = plan['canvas']
    ass = f'work/_tmp_{number}.ass'
    script = f'work/_tmp_{number}.fc'
    Path(FONTS_DIR).mkdir(exist_ok=True)
    write_ass(plan, ass)

    base = max(0.0, plan['shots'][0]['a'] - 1.0)
    count = len(plan['shots'])
    f = []
    for n, sh in enumerate(plan['shots']):
        a, b = sh['a'] - base, sh['b'] - base
        d = b - a
        v = f'[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS'
        if sh['mode'] == 'follow':
            f.append(v + ',' + crop_filter(sh['crops'][0], W, H) + f',format=yuv420p[v{n}]')
        elif sh['mode'] == 'split':
            if H >= W:
                tw, th, stack = W, H // 4 * 2, 'vstack'
            else:
                tw, th, stack = W // 4 * 2, H, 'hstack'
            f.append(v + f',split=2[s{n}a][s{n}b]')
            f.append(f'[s{n}a]' + crop_filter(sh['crops'][0], tw, th) + f'[c{n}a]')
            f.append(f'[s{n}b]' + crop_filter(sh['crops'][1], tw, th) + f'[c{n}b]')
            f.append(f'[c{n}a][c{n}b]{stack},scale={W}:{H},setsar=1,format=yuv420p[v{n}]')
        else:
            mw, mh = max(2, W // 4), max(2, H // 4)
            f.append(v + f',split=2[g{n}][h{n}]')
            f.append(f'[g{n}]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},'
                     f'scale={mw}:{mh},boxblur=6:2,scale={W}:{H}[bg{n}]')
            f.append(f'[h{n}]scale={W}:{H}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg{n}]')
            f.append(f'[bg{n}][fg{n}]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v{n}]')
        f.append(f'[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS,'
                 f'afade=t=in:d=0.02,afade=t=out:st={max(0, d - 0.02):.3f}:d=0.02[a{n}]')
    joined = ''.join(f'[v{n}][a{n}]' for n in range(count))
    f.append(f'{joined}concat=n={count}:v=1:a=1[vc][ac]')
    f.append(f'[vc]ass={ass}:fontsdir={FONTS_DIR}[out]')
    Path(script).write_text((';' + NL).join(f), encoding='utf-8')

    if out_path is None:
        out_path = f'output/{video.stem}_clip{number}.mp4'
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-stats',
           '-ss', f'{base:.3f}', '-t', f'{plan["shots"][-1]["b"] - base + 1:.3f}', '-i', str(video),
           '-/filter_complex', script, '-map', '[out]', '-map', '[ac]', '-c:v', ENCODER]
    if ENCODER == 'h264_nvenc':
        cmd += ['-preset', 'p5', '-rc', 'vbr', '-cq', '23', '-b:v', '0']
    else:
        cmd += ['-preset', 'medium', '-crf', '20']
    cmd += ['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', str(out_path)]
    subprocess.run(cmd, check=True)
    _, clips, _ = load_project(video.stem)
    Path(out_path).with_suffix('.txt').write_text(clips[number - 1]['title'] + NL, encoding='utf-8')
    return str(out_path)
