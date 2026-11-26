import json
import subprocess
import sys
from pathlib import Path

import requests

# ===== Pengaturan =====
MODEL = 'qwen3.5:4b'
MIN_DUR = 25      # durasi klip minimum (detik)
MAX_DUR = 60      # durasi klip maksimum (detik)
STRIDE = 20       # jarak antar titik awal kandidat (detik)
TOP_N = 5         # jumlah klip yang diambil
WEIGHTS = {'hook': 0.35, 'mandiri': 0.20, 'emosi': 0.20, 'payoff': 0.25}

PROMPT = '''Kamu adalah editor video TikTok untuk konten podcast berbahasa Indonesia.
Nilai potongan transkrip di bawah sebagai calon klip pendek. Beri skor bulat 1-10 untuk:
- hook: apakah kalimat pertama langsung menarik perhatian (pertanyaan, klaim berani, cerita menegangkan)
- mandiri: apakah bisa dipahami tanpa konteks sebelumnya
- emosi: ada emosi, konflik, humor, atau opini yang kuat
- payoff: ada kesimpulan, insight, atau punchline yang memuaskan di akhir
Beri juga judul (maksimal 8 kata, bahasa Indonesia, menarik) dan alasan (satu kalimat).
Jawab HANYA dengan JSON seperti ini:
{"hook": 0, "mandiri": 0, "emosi": 0, "payoff": 0, "judul": "", "alasan": ""}

Transkrip:
'''

video = Path(sys.argv[1])
work = Path('work') / video.stem
segs = json.loads((work / 'transcript.json').read_text(encoding='utf-8'))


def buat_kandidat(segs):
    kandidat = []
    terakhir = -9999
    for i, s in enumerate(segs):
        if s['start'] - terakhir < STRIDE:
            continue
        j = i
        while j < len(segs) - 1 and segs[j]['end'] - s['start'] < MIN_DUR:
            j += 1
        durasi = segs[j]['end'] - s['start']
        if durasi < MIN_DUR or durasi > MAX_DUR:
            continue
        teks = ' '.join(x['text'] for x in segs[i:j + 1])
        kandidat.append({'start': s['start'], 'end': segs[j]['end'], 'teks': teks})
        terakhir = s['start']
    return kandidat


def nilai(teks):
    for percobaan in range(3):
        try:
            r = requests.post('http://localhost:11434/api/chat', json={
                'model': MODEL,
                'messages': [{'role': 'user', 'content': PROMPT + teks}],
                'stream': False,
                'think': False,
                'format': 'json',
                'options': {'temperature': 0, 'num_ctx': 4096},
            }, timeout=300)
            data = json.loads(r.json()['message']['content'])
            skor = sum(max(1, min(10, float(data[k]))) * w for k, w in WEIGHTS.items())
            return skor, str(data.get('judul', '')), str(data.get('alasan', ''))
        except Exception as e:
            print('  gagal menilai, coba lagi:', e)
    return None


kandidat = buat_kandidat(segs)
print(f'{len(kandidat)} kandidat, mulai dinilai...')

hasil = []
for n, k in enumerate(kandidat, 1):
    h = nilai(k['teks'])
    if h is None:
        continue
    k['skor'] = round(h[0], 2)
    k['judul'] = h[1]
    k['alasan'] = h[2]
    hasil.append(k)
    print(f'[{n}/{len(kandidat)}] skor {h[0]:.1f} | {h[1]}')

hasil.sort(key=lambda x: x['skor'], reverse=True)
terpilih = []
for k in hasil:
    if all(k['end'] <= t['start'] or k['start'] >= t['end'] for t in terpilih):
        terpilih.append(k)
    if len(terpilih) == TOP_N:
        break
terpilih.sort(key=lambda x: x['start'])

if not terpilih:
    print('Tidak ada klip terpilih. Cek apakah Ollama berjalan.')
    sys.exit(1)

(work / 'clips.json').write_text(json.dumps(terpilih, ensure_ascii=False, indent=1), encoding='utf-8')

print('Klip terpilih:')
for n, k in enumerate(terpilih, 1):
    a, b, sk, jd = k['start'], k['end'], k['skor'], k['judul']
    print(f'  {n}. {int(a // 60)}:{int(a % 60):02d} - {int(b // 60)}:{int(b % 60):02d} | skor {sk} | {jd}')

subprocess.run(['ollama', 'stop', MODEL], check=False)  # bebaskan VRAM
