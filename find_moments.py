import json
import subprocess
import sys
from pathlib import Path

import requests

# ===== Settings =====
MODEL = 'qwen3.5:4b'
MIN_DUR = 25      # minimum clip length (seconds)
MAX_DUR = 60      # maximum clip length (seconds)
STRIDE = 20       # distance between candidate start points (seconds)
TOP_N = 5         # number of clips to keep
WEIGHTS = {'hook': 0.35, 'standalone': 0.20, 'emotion': 0.20, 'payoff': 0.25}

# The prompt stays in Indonesian because the podcasts are in Indonesian
PROMPT = '''Kamu adalah editor video TikTok untuk konten podcast berbahasa Indonesia.
Nilai potongan transkrip di bawah sebagai calon klip pendek. Beri skor bulat 1-10 untuk:
- hook: apakah kalimat pertama langsung menarik perhatian (pertanyaan, klaim berani, cerita menegangkan)
- standalone: apakah bisa dipahami tanpa konteks sebelumnya
- emotion: ada emosi, konflik, humor, atau opini yang kuat
- payoff: ada kesimpulan, insight, atau punchline yang memuaskan di akhir
Beri juga title (maksimal 8 kata, bahasa Indonesia, menarik) dan reason (satu kalimat).
Jawab HANYA dengan JSON seperti ini:
{"hook": 0, "standalone": 0, "emotion": 0, "payoff": 0, "title": "", "reason": ""}

Transkrip:
'''

video = Path(sys.argv[1])
work = Path('work') / video.stem
segments = json.loads((work / 'transcript.json').read_text(encoding='utf-8'))


def build_candidates(segments):
    candidates = []
    last_start = -9999
    for i, s in enumerate(segments):
        if s['start'] - last_start < STRIDE:
            continue
        j = i
        while j < len(segments) - 1 and segments[j]['end'] - s['start'] < MIN_DUR:
            j += 1
        duration = segments[j]['end'] - s['start']
        if duration < MIN_DUR or duration > MAX_DUR:
            continue
        text = ' '.join(x['text'] for x in segments[i:j + 1])
        candidates.append({'start': s['start'], 'end': segments[j]['end'], 'text': text})
        last_start = s['start']
    return candidates


def score_candidate(text):
    for attempt in range(3):
        try:
            r = requests.post('http://localhost:11434/api/chat', json={
                'model': MODEL,
                'messages': [{'role': 'user', 'content': PROMPT + text}],
                'stream': False,
                'think': False,
                'format': 'json',
                'options': {'temperature': 0, 'num_ctx': 4096},
            }, timeout=300)
            data = json.loads(r.json()['message']['content'])
            score = sum(max(1, min(10, float(data[k]))) * w for k, w in WEIGHTS.items())
            return score, str(data.get('title', '')), str(data.get('reason', ''))
        except Exception as e:
            print('  scoring failed, retrying:', e)
    return None


candidates = build_candidates(segments)
print(f'{len(candidates)} candidates, scoring...')

scored = []
for n, c in enumerate(candidates, 1):
    result = score_candidate(c['text'])
    if result is None:
        continue
    c['score'] = round(result[0], 2)
    c['title'] = result[1]
    c['reason'] = result[2]
    scored.append(c)
    print(f'[{n}/{len(candidates)}] score {result[0]:.1f} | {result[1]}')

scored.sort(key=lambda x: x['score'], reverse=True)
chosen = []
for c in scored:
    if all(c['end'] <= t['start'] or c['start'] >= t['end'] for t in chosen):
        chosen.append(c)
    if len(chosen) == TOP_N:
        break
chosen.sort(key=lambda x: x['start'])

if not chosen:
    print('No clips selected. Check that Ollama is running.')
    sys.exit(1)

(work / 'clips.json').write_text(json.dumps(chosen, ensure_ascii=False, indent=1), encoding='utf-8')

print('Selected clips:')
for n, c in enumerate(chosen, 1):
    a, b = c['start'], c['end']
    print(f'  {n}. {int(a // 60)}:{int(a % 60):02d} - {int(b // 60)}:{int(b % 60):02d} | score {c["score"]} | {c["title"]}')

subprocess.run(['ollama', 'stop', MODEL], check=False)  # free the VRAM
