import argparse
import ctypes
import gc
import importlib
import json
import os
import sys
from pathlib import Path

import ctranslate2
from faster_whisper import WhisperModel


def load_whisper_safe(model_size: str = "medium"):
    attempts = [
        ("cuda", "int8_float16", model_size),
        ("cuda", "int8", model_size),
        ("cuda", "int8_float16", "small"),
        ("cpu", "int8", "small"),
    ]
    last_err = None
    for device, compute_type, size in attempts:
        try:
            print(f'Loading Whisper "{size}" on {device.upper()} ({compute_type})...')
            return WhisperModel(size, device=device, compute_type=compute_type)
        except RuntimeError as err:
            last_err = err
            gc.collect()
            print(f"[WARN] Gagal memuat ({device}/{compute_type}): {err}")
    raise RuntimeError(f"Semua fallback Whisper gagal: {last_err}")


def _preload_cuda_libs() -> None:
    if os.name != 'posix':
        return

    lib_specs = (
        ('nvidia.cublas.lib', 'libcublas.so.12'),
        ('nvidia.cublas.lib', 'libcublasLt.so.12'),
        ('nvidia.cudnn.lib', 'libcudnn.so.9'),
    )
    added_dirs: list[str] = []

    for mod_name, so_name in lib_specs:
        try:
            mod = importlib.import_module(mod_name)
            lib_dir = Path(next(iter(mod.__path__)))
            if str(lib_dir) not in added_dirs:
                added_dirs.append(str(lib_dir))
            so_path = lib_dir / so_name
            if so_path.exists():
                ctypes.CDLL(str(so_path), mode=os.RTLD_GLOBAL)
        except (ImportError, StopIteration, OSError):
            continue

    if added_dirs:
        existing = os.environ.get('LD_LIBRARY_PATH', '')
        os.environ['LD_LIBRARY_PATH'] = os.pathsep.join(
            added_dirs + ([existing] if existing else [])
        )


_preload_cuda_libs()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Transcribe video/audio to word-level JSON')
    parser.add_argument('video', help='Path to source video')
    parser.add_argument('--model', default='medium', help='Whisper model size (default: medium)')
    parser.add_argument('--lang', default='id', help='Language code (default: id)')
    parser.add_argument('--force', action='store_true', help='Force re-transcription even if cached')
    return parser.parse_args()


def _load_whisper(model_size: str) -> WhisperModel:
    try:
        has_cuda = ctranslate2.get_cuda_device_count() > 0
    except RuntimeError:
        has_cuda = False

    if has_cuda:
        try:
            print(f'Loading Whisper "{model_size}" on CUDA (float16)...', flush=True)
            return WhisperModel(model_size, device='cuda', compute_type='float16')
        except (RuntimeError, ValueError, OSError) as err:
            print(f'CUDA unavailable ({err}), falling back to CPU int8...', flush=True)

    print(f'Loading Whisper "{model_size}" on CPU (int8)...', flush=True)
    return WhisperModel(model_size, device='cpu', compute_type='int8')


def main() -> None:
    args = parse_args()
    video = Path(args.video).expanduser().resolve()
    if not video.exists():
        print(f'Source video not found: {video}', file=sys.stderr, flush=True)
        sys.exit(1)

    work = Path('work') / video.stem
    work.mkdir(parents=True, exist_ok=True)
    out_file = work / 'transcript.json'

    if out_file.exists() and not args.force:
        print('[100.0%] Using cached transcript.json', flush=True)
        return

    model = load_whisper_safe("medium")
    lang = None if args.lang in ('', 'auto') else args.lang

    segments_gen, info = model.transcribe(
        str(video),
        language=lang,
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={'min_silence_duration_ms': 400},
    )

    total_dur = max(0.1, float(getattr(info, 'duration', 0.0) or 0.0))
    results: list[dict] = []
    last_pct = -1.0

    for seg in segments_gen:
        words = []
        for w in seg.words or []:
            token = (w.word or '').strip()
            if not token:
                continue
            words.append({
                'w': token,
                'start': round(float(w.start), 3),
                'end': round(float(w.end), 3),
                'prob': round(float(getattr(w, 'probability', 1.0)), 3),
            })

        text = (seg.text or '').strip()
        if text or words:
            results.append({
                'start': round(float(seg.start), 3),
                'end': round(float(seg.end), 3),
                'text': text,
                'words': words,
            })

        pct = min(99.5, round((float(seg.end) / total_dur) * 100.0, 1))
        if pct - last_pct >= 1.0:
            print(f'[{pct:5.1f}%] {text[:70]}', flush=True)
            last_pct = pct

    out_file.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'[100.0%] Transcription complete ({len(results)} segments).', flush=True)


if __name__ == '__main__':
    main()
