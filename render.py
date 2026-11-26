import json
import subprocess
import sys
from pathlib import Path

# ===== Pengaturan =====
MAX_GAP = 0.7         # jeda lebih panjang dari ini (detik) dianggap dead air
PAD = 0.12            # sisa jeda yang dipertahankan di tiap sisi potongan
FILLERS = {'eee', 'ee', 'eh', 'ehm', 'emm', 'hmm', 'anu'}
ENCODER = 'h264_nvenc'    # ganti 'libx264' kalau encode GPU bermasalah
FONT = 'Liberation Sans'
WORDS_PER_LINE = 4
BS = chr(92)              # tanda backslash, dipakai untuk kode warna ASS
NL = chr(10)              # baris baru
HI = '{' + BS + 'c&H00FFFF&}'    # kata aktif: kuning
LO = '{' + BS + 'c&HFFFFFF&}'    # kembali ke putih

ASS_HEADER = f'''[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{FONT},78,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,7,2,2,60,60,470,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'''

video = Path(sys.argv[1])
work = Path('work') / video.stem
out_dir = Path('output')
out_dir.mkdir(exist_ok=True)

segs = json.loads((work / 'transcript.json').read_text(encoding='utf-8'))
clips = json.loads((work / 'clips.json').read_text(encoding='utf-8'))
all_words = [w for s in segs for w in s['words']]


def bersih(kata):
    return ''.join(c for c in kata.lower() if c.isalnum())


def rencana_potong(words):
    # Hasil: kata yang dipertahankan + daftar interval waktu yang dipakai
    kept, intervals = [], []
    mulai, prev, ada_filler = 0.0, None, False
    for w in words:
        if bersih(w['w']) in FILLERS:
            ada_filler = True
            continue
        if prev is None:
            mulai = max(0.0, w['start'] - 0.08)
        else:
            gap = w['start'] - prev['end']
            akhir_a = prev['end'] + PAD
            awal_b = w['start'] - PAD
            if (gap > MAX_GAP or ada_filler) and awal_b > akhir_a:
                intervals.append([mulai, akhir_a])
                mulai = awal_b
        kept.append(w)
        prev = w
        ada_filler = False
    if prev is not None:
        intervals.append([mulai, prev['end'] + 0.15])
    return kept, intervals


def ke_waktu_baru(t, intervals, offsets):
    for (a, b), off in zip(intervals, offsets):
        if a - 0.001 <= t <= b + 0.001:
            return off + (t - a)
    return None


def fmt(t):
    h = int(t // 3600)
    m = int(t % 3600 // 60)
    s = t % 60
    return f'{h}:{m:02d}:{s:05.2f}'


def buat_ass(kept, intervals, offsets, path):
    timed = []
    for w in kept:
        a = ke_waktu_baru(w['start'], intervals, offsets)
        if a is None:
            continue
        teks = w['w'].strip(',.;:').upper()
        if not teks:
            continue
        timed.append({'a': a, 'b': a + max(0.08, w['end'] - w['start']), 'teks': teks})

    chunks, cur = [], []
    for t in timed:
        if cur and (len(cur) >= WORDS_PER_LINE or t['a'] - cur[-1]['b'] > 0.4):
            chunks.append(cur)
            cur = []
        cur.append(t)
    if cur:
        chunks.append(cur)

    lines = []
    for ch in chunks:
        for i, t in enumerate(ch):
            akhir = ch[i + 1]['a'] if i + 1 < len(ch) else t['b'] + 0.1
            bagian = []
            for k, u in enumerate(ch):
                bagian.append(HI + u['teks'] + LO if k == i else u['teks'])
            isi = ' '.join(bagian)
            s, e = fmt(t['a']), fmt(akhir)
            lines.append(f'Dialogue: 0,{s},{e},Default,,0,0,0,,{isi}')
    Path(path).write_text(ASS_HEADER + NL.join(lines) + NL, encoding='utf-8')


def render(nomor, clip):
    words = [w for w in all_words
             if w['start'] >= clip['start'] - 0.05 and w['end'] <= clip['end'] + 0.05]
    kept, intervals = rencana_potong(words)
    if not kept:
        print('  tidak ada kata, dilewati')
        return

    offsets, total = [], 0.0
    for a, b in intervals:
        offsets.append(total)
        total += b - a
    asli = clip['end'] - clip['start']
    print(f'  durasi asli {asli:.0f} detik, setelah dipotong {total:.0f} detik')

    buat_ass(kept, intervals, offsets, 'work/_tmp.ass')

    base = max(0.0, intervals[0][0] - 1.0)
    rel = [[a - base, b - base] for a, b in intervals]

    f = []
    for n, (a, b) in enumerate(rel):
        d = b - a
        f.append(f'[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{n}]')
        f.append(f'[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS,'
                 f'afade=t=in:d=0.02,afade=t=out:st={max(0, d - 0.02):.3f}:d=0.02[a{n}]')
    gabung = ''.join(f'[v{n}][a{n}]' for n in range(len(rel)))
    f.append(f'{gabung}concat=n={len(rel)}:v=1:a=1[vc][ac]')
    f.append('[vc]split=2[bg][fg]')
    f.append('[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,'
             'scale=270:480,boxblur=6:2,scale=1080:1920[bgb]')
    f.append('[fg]scale=1080:-2[fgs]')
    f.append('[bgb][fgs]overlay=(W-w)/2:(H-h)/2[lay]')
    f.append('[lay]ass=work/_tmp.ass[out]')
    Path('work/_tmp.fc').write_text((';' + NL).join(f), encoding='utf-8')

    nama = f'{video.stem}_klip{nomor}'
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-stats',
           '-ss', f'{base:.3f}', '-t', f'{rel[-1][1] + 1:.3f}', '-i', str(video),
           '-/filter_complex', 'work/_tmp.fc',
           '-map', '[out]', '-map', '[ac]', '-c:v', ENCODER]
    if ENCODER == 'h264_nvenc':
        cmd += ['-preset', 'p5', '-rc', 'vbr', '-cq', '23', '-b:v', '0']
    else:
        cmd += ['-preset', 'medium', '-crf', '20']
    cmd += ['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
            '-movflags', '+faststart', str(out_dir / f'{nama}.mp4')]
    subprocess.run(cmd, check=True)
    (out_dir / f'{nama}.txt').write_text(clip['judul'] + NL, encoding='utf-8')


for nomor, clip in enumerate(clips, 1):
    judul = clip['judul']
    print(f'Klip {nomor}: {judul}')
    render(nomor, clip)

print('Selesai. Hasil ada di folder output/')
