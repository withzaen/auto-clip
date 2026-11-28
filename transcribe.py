import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel


def read_audio(path):
    # Extract mono 16 kHz audio with ffmpeg (the video itself does not need to be decoded)
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-i', str(path),
           '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


video = Path(sys.argv[1])
work = Path('work') / video.stem
work.mkdir(parents=True, exist_ok=True)
out_file = work / 'transcript.json'

if out_file.exists():
    print('transcript.json already exists, skipping. Delete it to transcribe again.')
    sys.exit(0)

print('Extracting audio...')
audio = read_audio(video)
print('Loading Whisper model...')
model = WhisperModel('large-v3-turbo', device='cuda', compute_type='int8_float16')

segments, info = model.transcribe(
    audio,
    language='id',
    word_timestamps=True,
    vad_filter=True,
    vad_parameters={'min_silence_duration_ms': 500},
    condition_on_previous_text=False,
)

result = []
for seg in segments:
    words = [
        {'w': w.word.strip(), 'start': round(w.start, 3), 'end': round(w.end, 3)}
        for w in (seg.words or [])
    ]
    result.append({
        'start': round(seg.start, 3),
        'end': round(seg.end, 3),
        'text': seg.text.strip(),
        'words': words,
    })
    percent = seg.end / info.duration * 100
    print(f'[{percent:5.1f}%] {seg.text.strip()}')

out_file.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding='utf-8')
print('Done:', out_file)
