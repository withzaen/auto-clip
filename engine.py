import functools
import json
import subprocess
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any, cast

import faces

CANVAS = {'9:16': (1080, 1920), '4:5': (1080, 1350), '1:1': (1080, 1080), '16:9': (1920, 1080)}
MAX_GAP = 0.7
PAD = 0.12
FILLERS = {'eee', 'ee', 'eh', 'ehm', 'emm', 'hmm', 'anu'}
FONTS_DIR = 'fonts'
BS = chr(92)
NL = chr(10)

_video_size_fn = cast(Callable[[str | Path], tuple[int, int]], getattr(faces, 'video_size'))
_analyze_faces_fn = cast(
    Callable[[str | Path, float, float, str | Path], dict[str, Any]],
    getattr(faces, 'analyze'),
)

DEFAULT_STYLE: dict[str, Any] = {
    'font_family': 'Liberation Sans',
    'font_weight': 700,
    'italic': False,
    'font_size': 78,
    'letter_spacing': 0.0,
    'align': 'center',
    'v_align': 'bottom',
    'auto_position': True,
    'pos_x': 0.5,
    'pos_y': 0.78,
    'color': '#FFFFFF',
    'opacity': 100,
    'highlight': '#FFFF00',
    'stroke_color': '#000000',
    'stroke_width': 7,
    'uppercase': True,
    'words_per_line': 4,
    'box_width': 0.88,
    'hook_enabled': True,
    'hook_text': '',
    'hook_duration': 3.0,
    'hook_font_size': 54,
    'hook_pos_x': 0.5,
    'hook_pos_y': 0.14,
    'hook_color': '#111111',
    'hook_bg_color': '#FACC15',
    'hook_bg_opacity': 95,
    'hook_uppercase': True,
    'loudnorm': True,
}
LEGACY_CLIP_KEYS = (('judul', 'title'), ('skor', 'score'), ('alasan', 'reason'), ('teks', 'text'))


@functools.lru_cache(maxsize=1)
def detect_encoder() -> str:
    try:
        res = subprocess.run(
            ['ffmpeg', '-hide_banner', '-encoders'],
            capture_output=True,
            text=True,
            check=False,
        )
        if 'h264_nvenc' in (res.stdout or ''):
            probe = subprocess.run(
                [
                    'ffmpeg', '-hide_banner', '-loglevel', 'error',
                    '-f', 'lavfi', '-i', 'color=c=black:s=256x256:d=0.1',
                    '-c:v', 'h264_nvenc', '-f', 'null', '-',
                ],
                capture_output=True,
                check=False,
            )
            if probe.returncode == 0:
                return 'h264_nvenc'
    except OSError:
        pass
    return 'libx264'


def load_project(stem: str, include_deleted: bool = True):
    work = Path('work') / stem
    segments = json.loads((work / 'transcript.json').read_text(encoding='utf-8'))
    clips = json.loads((work / 'clips.json').read_text(encoding='utf-8'))
    for clip in clips:
        for old, new in LEGACY_CLIP_KEYS:
            if old in clip:
                clip[new] = clip.pop(old)
        clip.setdefault('deleted', False)
    if not include_deleted:
        clips = [c for c in clips if not c.get('deleted')]
    words = [w for s in segments for w in s['words']]
    for i, w in enumerate(words):
        w['i'] = i
    return work, clips, words


def migrate_settings(settings: dict[str, Any]) -> dict[str, Any]:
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


def read_edits(stem: str) -> dict[str, Any]:
    f = Path('work') / stem / 'edits.json'
    if not f.exists():
        return {}
    return {k: migrate_settings(v) for k, v in json.loads(f.read_text(encoding='utf-8')).items()}


def save_edits(stem: str, number: int, settings: dict[str, Any]) -> None:
    edits = read_edits(stem)
    edits[str(number)] = settings
    f = Path('work') / stem / 'edits.json'
    f.write_text(json.dumps(edits, ensure_ascii=False, indent=1), encoding='utf-8')


def clean_word(word: str) -> str:
    return ''.join(c for c in word.lower() if c.isalnum())


def plan_cuts(words: list[dict[str, Any]], cut: set[int]):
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


def speaker_at(scene: dict[str, Any], t: float) -> int:
    sp = scene['speaker']
    if not sp:
        return 0
    return sp[max(0, min(len(sp) - 1, int((t - scene['t0']) * scene['fps'])))]


def person_at(scene: dict[str, Any], person_idx: int, t: float) -> dict[str, float]:
    people = scene['people']
    idx = min(person_idx, len(people) - 1)
    tracks = scene.get('tracks') or []
    if idx < len(tracks) and tracks[idx]:
        tr = tracks[idx]
        fi = max(0, min(len(tr) - 1, int((t - scene['t0']) * scene['fps'])))
        cx, cy, w = tr[fi]
        return {'cx': float(cx), 'cy': float(cy), 'w': float(w)}
    return people[idx]


def find_scene(fd: dict[str, Any], t: float) -> dict[str, Any]:
    for scene in fd['scenes']:
        if scene['a'] <= t < scene['b']:
            return scene
    return fd['scenes'][-1]


def split_shots(intervals: list[list[float]], fd: dict[str, Any]) -> list[dict[str, Any]]:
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


def crop_size(sw: int, sh: int, tw: int, th: int) -> tuple[int, int]:
    ch = sh
    cw = int(ch * tw / th)
    if cw > sw:
        cw = sw
        ch = int(cw * th / tw)
    return cw // 2 * 2, ch // 2 * 2


def make_crop(person: dict[str, float], sw: int, sh: int, tile: dict[str, int], zoom: bool = False) -> dict[str, int]:
    cw, ch = crop_size(sw, sh, tile['w'], tile['h'])
    y_ratio = 0.5
    if zoom:
        cw = min(cw, max(int(person['w'] * 3.2), int(sw * 0.3))) // 2 * 2
        ch = min(sh, int(cw * tile['h'] / tile['w'])) // 2 * 2
        y_ratio = 0.4
    x = int(min(max(person['cx'] - cw / 2, 0), sw - cw)) // 2 * 2
    y = int(min(max(person['cy'] - ch * y_ratio, 0), sh - ch)) // 2 * 2
    return {'x': x, 'y': y, 'cw': cw, 'ch': ch}


def build_chunks(kept: list[dict[str, Any]], texts: dict[str, str], uppercase: bool, per_line: int):
    items = []
    for w in kept:
        raw_text = texts.get(str(w['i']), w.get('w')) or ''
        text = str(raw_text).strip(',.;:')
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


def caption_anchor(mode: str, st: dict[str, Any], W: int, H: int) -> tuple[float, float, int]:
    if st['auto_position']:
        if mode == 'split':
            return W * 0.5, H * 0.5, 5
        margin = (0.245 if mode == 'blur' else 0.2) if H > W else 0.08
        return W * 0.5, H * (1 - margin), 2
    row = {'top': 7, 'middle': 4, 'bottom': 1}[st['v_align']]
    col = {'left': 0, 'center': 1, 'right': 2}[st['align']]
    return W * st['pos_x'], H * st['pos_y'], row + col


def build_plan(video: str | Path, number: int, settings: dict[str, Any] | None = None) -> dict[str, Any]:
    video = Path(video)
    work, clips, words = load_project(video.stem)
    clip = clips[number - 1]
    s = migrate_settings(settings or {})
    style = {**DEFAULT_STYLE, **s['style']}
    if not (style.get('hook_text') or '').strip():
        style['hook_text'] = clip.get('title') or ''

    layout = s.get('layout') or 'blur'
    focus_x = s.get('focus_x')
    texts = {str(k): v for k, v in (s.get('texts') or {}).items()}
    cut = {int(x) for x in (s.get('cut') or [])}
    start = clip['start'] if s.get('start') is None else s['start']
    end = clip['end'] if s.get('end') is None else s['end']
    W, H = CANVAS[s.get('canvas') or '9:16']
    SW, SH = _video_size_fn(video)

    inside = [w for w in words if w['start'] >= start - 0.05 and w['end'] <= end + 0.05]
    kept, intervals = plan_cuts(inside, cut)

    fd = None
    if layout in ('follow', 'split') and focus_x is None:
        fd = _analyze_faces_fn(video, clip['start'], clip['end'], work / f'faces_{number}.json')
    if fd and fd.get('scenes'):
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

    for sh in shots:
        mid_t = (sh['a'] + sh['b']) / 2
        if layout == 'blur':
            people = []
        elif focus_x is not None:
            people = [{'cx': focus_x * SW, 'cy': SH / 2, 'w': SH / 3}]
        elif fd and fd.get('scenes'):
            scene = fd['scenes'][sh['sc']]
            people = [person_at(scene, idx, mid_t) for idx in range(len(scene['people']))]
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

    editor = []
    for w in words:
        if clip['start'] - 8 <= w['start'] and w['end'] <= clip['end'] + 8:
            editor.append({
                'i': w['i'],
                'text': texts.get(str(w['i']), w['w']),
                'a': w['start'],
                'b': w['end'],
                'cut': w['i'] in cut,
                'in': start - 0.05 <= w['start'] and w['end'] <= end + 0.05,
            })

    return {
        'canvas': [W, H],
        'src': [SW, SH],
        'layout': layout,
        'start': start,
        'end': end,
        'clip_title': clip.get('title', ''),
        'shots': shots,
        'chunks': build_chunks(kept, texts, style['uppercase'], int(style['words_per_line'])),
        'words': editor,
        'style': style,
        'total': total,
        'offsets': offsets,
        'note': note,
    }


def shot_index(t: float, shots: list[dict[str, Any]]) -> int | None:
    for i, sh in enumerate(shots):
        if sh['a'] - 0.001 <= t <= sh['b'] + 0.001:
            return i
    return None


def map_time(t: float, shots: list[dict[str, Any]], offsets: list[float]) -> float | None:
    for sh, off in zip(shots, offsets):
        if sh['a'] - 0.001 <= t <= sh['b'] + 0.001:
            return off + (t - sh['a'])
    return None


def fmt_time(t: float) -> str:
    h = int(t // 3600)
    m = int(t % 3600 // 60)
    s = t % 60
    return f'{h}:{m:02d}:{s:05.2f}'


def ass_style_color(hex_value: str, opacity: int = 100) -> str:
    h = hex_value.lstrip('#')
    alpha = round((100 - opacity) / 100 * 255)
    return '&H%02X%s' % (alpha, (h[4:6] + h[2:4] + h[0:2]).upper())


def ass_tag_color(hex_value: str) -> str:
    h = hex_value.lstrip('#')
    return '&H' + (h[4:6] + h[2:4] + h[0:2]).upper() + '&'


def _wrap_ass_lines(text: str, max_chars: int = 26) -> str:
    words = text.split()
    if not words:
        return ''
    lines, cur = [], []
    cur_len = 0
    for w in words:
        add_len = len(w) + (1 if cur else 0)
        if cur and cur_len + add_len > max_chars:
            lines.append(' '.join(cur))
            cur = [w]
            cur_len = len(w)
        else:
            cur.append(w)
            cur_len += add_len
    if cur:
        lines.append(' '.join(cur))
    return (BS + 'N').join(lines)


def _est_text_px(text: str, font_px: int, spacing_px: float, uppercase: bool = True) -> float:
    if not text:
        return 0.0
    factor = 0.62 if uppercase else 0.54
    return len(text) * (font_px * factor) + max(0, len(text) - 1) * max(0.0, spacing_px)


def _wrap_chunk_tokens(
    chunk: list[dict[str, Any]],
    max_w: float,
    font_px: int,
    spacing_px: float,
    uppercase: bool = True,
) -> list[list[int]]:
    lines: list[list[int]] = []
    cur_indices: list[int] = []
    cur_words: list[str] = []
    for idx, item in enumerate(chunk):
        cand_words = cur_words + [item['text']]
        cand_w = _est_text_px(' '.join(cand_words), font_px, spacing_px, uppercase)
        if cur_indices and cand_w > max_w:
            lines.append(cur_indices)
            cur_indices = [idx]
            cur_words = [item['text']]
        else:
            cur_indices = cur_indices + [idx]
            cur_words = cand_words
    if cur_indices:
        lines.append(cur_indices)
    return lines


def write_ass(plan: dict[str, Any], path: str | Path) -> None:
    W, H = plan['canvas']
    st = plan['style']
    k = min(W, H) / 1080
    family = st['font_family']
    font_px = int(st['font_size'] * k)
    outline = round(st['stroke_width'] * k, 1)
    spacing = round(st['letter_spacing'] * k, 1)
    box_w_ratio = min(0.94, max(0.4, float(st.get('box_width', 0.88))))
    max_box_w = W * box_w_ratio
    margin = max(24, int(W * (1 - box_w_ratio) / 2))
    weight = int(st['font_weight'])
    bold = -1 if weight == 700 else (0 if weight == 400 else weight)
    italic = -1 if st['italic'] else 0
    base = ass_style_color(st['color'], st['opacity'])
    edge = ass_style_color(st['stroke_color'], 100)

    hook_px = int(float(st.get('hook_font_size', 54)) * k)
    hook_fg = ass_style_color(st.get('hook_color', '#111111'), 100)
    hook_bg = ass_style_color(st.get('hook_bg_color', '#FACC15'), int(st.get('hook_bg_opacity', 95)))
    hook_pad = max(8, int(14 * k))

    header = f'''[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{family},{font_px},{base},{base},{edge},&H00000000,{bold},{italic},0,0,100,100,{spacing},0,1,{outline},0,2,{margin},{margin},0,1
Style: HookBanner,{family},{hook_px},{hook_fg},{hook_fg},{hook_bg},{hook_bg},-1,0,0,0,100,100,0,0,3,{hook_pad},0,5,{margin},{margin},0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'''
    hi = '{' + BS + 'c' + ass_tag_color(st['highlight']) + '}'
    lo = '{' + BS + 'c' + ass_tag_color(st['color']) + '}'
    shots, offsets = plan['shots'], plan['offsets']
    lines = []

    if st.get('hook_enabled', True):
        raw_hook = (st.get('hook_text') or plan.get('clip_title') or '').strip()
        if raw_hook:
            if st.get('hook_uppercase', True):
                raw_hook = raw_hook.upper()
            hook_dur = min(float(plan['total']), max(0.5, float(st.get('hook_duration', 3.0))))
            hx = int(W * float(st.get('hook_pos_x', 0.5)))
            hy = int(H * float(st.get('hook_pos_y', 0.14)))
            max_hook_chars = max(12, int((max_box_w - 48 * k) / max(10.0, hook_px * 0.58)))
            wrapped_hook = _wrap_ass_lines(raw_hook, max_chars=max_hook_chars)
            h_pos = '{' + BS + 'an5' + BS + f'pos({hx},{hy})' + '}'
            lines.append(f'Dialogue: 1,{fmt_time(0.0)},{fmt_time(hook_dur)},HookBanner,,0,0,0,,{h_pos}{wrapped_hook}')

    is_upper = bool(st.get('uppercase', True))
    for chunk in plan['chunks']:
        wrapped_idx_lines = _wrap_chunk_tokens(chunk, max_box_w, font_px, spacing, is_upper)
        for i, w in enumerate(chunk):
            start = map_time(w['a'], shots, offsets)
            ix = shot_index(w['a'], shots)
            if start is None or ix is None:
                continue
            cap = shots[ix]['cap']
            clamped_x = max(margin + 20, min(W - margin - 20, int(cap['x'])))
            pos = '{' + BS + 'an%d' % cap['an'] + BS + 'pos(%d,%d)}' % (clamped_x, int(cap['y']))
            if i + 1 < len(chunk):
                nxt = map_time(chunk[i + 1]['a'], shots, offsets)
                end = nxt if nxt is not None else start + (w['b'] - w['a'])
            else:
                last = map_time(w['b'], shots, offsets)
                end = (last if last is not None else start + 0.3) + 0.1
            if end <= start:
                end = start + 0.1
            rendered_lines = []
            for idx_line in wrapped_idx_lines:
                rendered_lines.append(
                    ' '.join((hi + chunk[j]['text'] + lo) if j == i else chunk[j]['text'] for j in idx_line)
                )
            text = (BS + 'N').join(rendered_lines)
            lines.append(f'Dialogue: 0,{fmt_time(start)},{fmt_time(end)},Default,,0,0,0,,{pos}{text}')
    Path(path).write_text(header + NL.join(lines) + NL, encoding='utf-8')


def crop_filter(c: dict[str, int], tw: int, th: int) -> str:
    return 'crop=%d:%d:%d:%d,scale=%d:%d,setsar=1' % (c['cw'], c['ch'], c['x'], c['y'], tw, th)


def _write_social_metadata(out_path: Path, clip: dict[str, Any], style: dict[str, Any]) -> None:
    title = (style.get('hook_text') or clip.get('title') or '').strip()
    hook_quote = (clip.get('hook_quote') or '').strip()
    social_caption = (clip.get('social_caption') or '').strip()
    hashtags = clip.get('hashtags') or []
    tags_str = ' '.join(hashtags) if isinstance(hashtags, list) else str(hashtags)

    parts = [title]
    if hook_quote:
        parts.append(f'"{hook_quote}"')
    if social_caption:
        parts.append(social_caption)
    if tags_str:
        parts.append(tags_str)

    out_path.with_suffix('.txt').write_text(NL.join(p for p in parts if p) + NL, encoding='utf-8')
    meta_json = {
        'title': title,
        'hook_quote': hook_quote,
        'social_caption': social_caption,
        'hashtags': hashtags,
        'score': clip.get('score'),
        'reason': clip.get('reason', ''),
    }
    out_path.with_suffix('.meta.json').write_text(json.dumps(meta_json, ensure_ascii=False, indent=2), encoding='utf-8')


def render(video: str | Path, number: int, settings: dict[str, Any] | None = None, out_path: str | None = None) -> str:
    video = Path(video)
    plan = build_plan(video, number, settings)
    if not plan['shots']:
        raise ValueError('No words in the range of this clip')
    W, H = plan['canvas']
    style = plan['style']
    fonts_abs = str(Path(FONTS_DIR).resolve())
    Path(fonts_abs).mkdir(parents=True, exist_ok=True)
    work_dir = Path('work') / video.stem
    work_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.NamedTemporaryFile(dir=work_dir, prefix=f'_tmp_{number}_', suffix='.ass', delete=False) as f_ass:
        ass = Path(f_ass.name)
    with tempfile.NamedTemporaryFile(dir=work_dir, prefix=f'_tmp_{number}_', suffix='.fc', delete=False) as f_fc:
        script = Path(f_fc.name)

    try:
        write_ass(plan, ass)

        base = max(0.0, plan['shots'][0]['a'] - 1.0)
        total_span = plan['shots'][-1]['b'] - base + 1.0
        target_fps = 30
        count = len(plan['shots'])
        filters = []
        for n, sh in enumerate(plan['shots']):
            a, b = sh['a'] - base, sh['b'] - base
            d = max(0.05, b - a)
            v = f'[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS,fps={target_fps}'
            if sh['mode'] == 'follow':
                filters.append(v + ',' + crop_filter(sh['crops'][0], W, H) + f',format=yuv420p[v{n}]')
            elif sh['mode'] == 'split':
                if H >= W:
                    tw, th, stack = W, H // 4 * 2, 'vstack'
                else:
                    tw, th, stack = W // 4 * 2, H, 'hstack'
                filters.append(v + f',split=2[s{n}a][s{n}b]')
                filters.append(f'[s{n}a]' + crop_filter(sh['crops'][0], tw, th) + f'[c{n}a]')
                filters.append(f'[s{n}b]' + crop_filter(sh['crops'][1], tw, th) + f'[c{n}b]')
                filters.append(f'[c{n}a][c{n}b]{stack},scale={W}:{H},setsar=1,format=yuv420p[v{n}]')
            else:
                mw, mh = max(2, W // 4), max(2, H // 4)
                filters.append(v + f',split=2[g{n}][h{n}]')
                filters.append(
                    f'[g{n}]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},'
                    f'scale={mw}:{mh},boxblur=4:1,scale={W}:{H}[bg{n}]'
                )
                filters.append(f'[h{n}]scale={W}:{H}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg{n}]')
                filters.append(f'[bg{n}][fg{n}]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v{n}]')
            filters.append(
                f'[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS,'
                f'aresample=async=1:first_pts=0,'
                f'afade=t=in:d=0.02,afade=t=out:st={max(0, d - 0.02):.3f}:d=0.02[a{n}]'
            )

        joined = ''.join(f'[v{n}][a{n}]' for n in range(count))
        filters.append(f'{joined}concat=n={count}:v=1:a=1[vc][ac_raw]')
        if style.get('loudnorm', True):
            filters.append('[ac_raw]loudnorm=I=-14:TP=-1.5:LRA=11[ac]')
        else:
            filters.append('[ac_raw]anull[ac]')
        filters.append(f'[vc]ass={ass}:fontsdir={fonts_abs}[out]')
        script.write_text((';' + NL).join(filters), encoding='utf-8')

        if out_path is None:
            out_path = f'output/{video.stem}_clip{number}.mp4'
        final_out = Path(out_path)
        final_out.parent.mkdir(parents=True, exist_ok=True)

        encoder = detect_encoder()
        coarse_ss = max(0.0, base - 5.0)
        fine_ss = base - coarse_ss
        cmd = [
            'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-stats',
            '-ss', f'{coarse_ss:.3f}',
            '-i', str(video),
            '-ss', f'{fine_ss:.3f}',
            '-t', f'{total_span:.3f}',
            '-/filter_complex', str(script),
            '-map', '[out]', '-map', '[ac]',
            '-fps_mode', 'cfr', '-r', str(target_fps),
            '-c:v', encoder,
        ]
        if encoder == 'h264_nvenc':
            cmd += ['-preset', 'p4', '-tune', 'hq', '-rc', 'vbr', '-cq', '22', '-b:v', '0', '-bf', '2']
        else:
            cmd += ['-preset', 'veryfast', '-crf', '20']
        cmd += ['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-movflags', '+faststart', str(final_out)]
        subprocess.run(cmd, check=True)
    finally:
        ass.unlink(missing_ok=True)
        script.unlink(missing_ok=True)

    _, clips, _ = load_project(video.stem)
    _write_social_metadata(final_out, clips[number - 1], style)
    return str(final_out)
