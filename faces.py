import json
import subprocess
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np

FPS = 10          # analysis frames per second
WIDTH = 640       # analysis frame width in pixels
MIN_HOLD = 8      # a new speaker must lead for 8 consecutive frames (~0.8s)
CUT = 12.0        # mean frame difference threshold for camera cut
MIN_SCENE = 5     # minimum frames per scene
DETECT_STEP = 2   # run YuNet every 2 frames (~5 Hz)
EMA_ALPHA = 0.22  # smoothing factor for face tracking trajectory
MODEL = Path('models') / 'face_detection_yunet_2023mar.onnx'


@lru_cache(maxsize=16)
def _probe_video_size(video_str: str, mtime_ns: int, size: int) -> tuple[int, int]:
    res = subprocess.run(
        [
            'ffprobe', '-v', 'error', '-select_streams', 'v:0',
            '-show_entries', 'stream=width,height', '-of', 'csv=p=0', video_str,
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    out = (res.stdout or '').strip()
    if res.returncode != 0 or ',' not in out:
        detail = (res.stderr or '').strip() or 'No valid video stream found'
        raise RuntimeError(f'ffprobe gagal membaca "{Path(video_str).name}": {detail}')
    w, h = out.split(',')[:2]
    return int(w), int(h)


def video_size(video: str | Path) -> tuple[int, int]:
    p = Path(video)
    if not p.exists() or not p.is_file():
        raise FileNotFoundError(f'File video tidak ditemukan: {p}')
    st = p.stat()
    if st.st_size <= 0:
        raise RuntimeError(f'File video kosong (0 byte): {p.name}')
    return _probe_video_size(str(p.resolve()), st.st_mtime_ns, st.st_size)


def read_frames(video: str | Path, t0: float, t1: float, sw: int, sh: int) -> np.ndarray:
    cmd = [
        'ffmpeg', '-nostdin', '-v', 'error',
        '-ss', f'{t0:.3f}', '-t', f'{max(0.1, t1 - t0):.3f}',
        '-i', str(video), '-an',
        '-vf', f'fps={FPS},scale={sw}:{sh},format=bgr24',
        '-f', 'rawvideo', '-',
    ]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (sw * sh * 3)
    return np.frombuffer(raw, dtype=np.uint8)[:n * sw * sh * 3].reshape(n, sh, sw, 3)


def detect_faces(detector: cv2.FaceDetectorYN, frame: np.ndarray) -> list[tuple[float, float, float]]:
    _, found = detector.detect(frame)
    if found is None:
        return []
    return [(float(x + w / 2), float(y + h / 2), float(w)) for x, y, w, h in found[:, :4]]


def cluster_faces_with_tracks(
    detections: list[tuple[int, float, float, float]],
    n_frames: int,
    sw: int,
) -> tuple[list[dict[str, float]], list[list[tuple[float, float, float]]]]:
    if not detections:
        return [], []
    detections = sorted(detections, key=lambda d: d[1])
    groups: list[list[tuple[int, float, float, float]]] = []
    current = [detections[0]]
    for d in detections[1:]:
        if d[1] - current[-1][1] > 0.14 * sw:
            groups.append(current)
            current = []
        current.append(d)
    groups.append(current)

    min_unique = max(2, int(0.15 * (n_frames / DETECT_STEP)))
    groups = [g for g in groups if len({d[0] for d in g}) >= min_unique]
    groups.sort(key=len, reverse=True)
    if groups:
        groups = [g for g in groups if len(g) >= 0.4 * len(groups[0])]

    entries: list[dict[str, Any]] = []
    for g in groups[:2]:
        med_cx = float(np.median([d[1] for d in g]))
        med_cy = float(np.median([d[2] for d in g]))
        med_w = float(np.median([d[3] for d in g]))
        if not (med_cx - med_w / 2 > 0.03 * sw and med_cx + med_w / 2 < 0.97 * sw):
            continue

        by_frame: dict[int, tuple[float, float, float]] = {}
        for f_idx, cx, cy, w in g:
            by_frame[int(f_idx)] = (cx, cy, w)

        raw_track: list[tuple[float, float, float]] = []
        last = (med_cx, med_cy, med_w)
        for fi in range(n_frames):
            if fi in by_frame:
                last = by_frame[fi]
            raw_track.append(last)

        smooth_track: list[tuple[float, float, float]] = []
        sx, sy, sw_face = raw_track[0]
        deadzone = 0.025 * sw
        for cx, cy, w in raw_track:
            if abs(cx - sx) > deadzone:
                sx = sx + EMA_ALPHA * (cx - sx)
            if abs(cy - sy) > deadzone:
                sy = sy + EMA_ALPHA * (cy - sy)
            sw_face = sw_face + EMA_ALPHA * (w - sw_face)
            smooth_track.append((sx, sy, sw_face))

        entries.append({
            'person': {'cx': med_cx, 'cy': med_cy, 'w': med_w},
            'track': smooth_track,
        })

    entries.sort(key=lambda e: e['person']['cx'])
    return [e['person'] for e in entries], [e['track'] for e in entries]


def mouth_motion(gray: np.ndarray, people: list[dict[str, float]]) -> np.ndarray:
    n = len(gray)
    motion = np.zeros((len(people), n), dtype=np.float32)
    if n < 2:
        return motion
    for pi, p in enumerate(people):
        x0 = int(max(0, p['cx'] - 0.5 * p['w']))
        x1 = int(min(gray.shape[2], p['cx'] + 0.5 * p['w']))
        y0 = int(max(0, p['cy'] + 0.1 * p['w']))
        y1 = int(min(gray.shape[1], p['cy'] + 0.6 * p['w']))
        if x1 > x0 and y1 > y0:
            sub = gray[1:, y0:y1, x0:x1].astype(np.int16)
            prev = gray[:-1, y0:y1, x0:x1].astype(np.int16)
            motion[pi, 1:] = np.abs(sub - prev).mean(axis=(1, 2))
    return motion


def pick_speaker(motion: np.ndarray) -> list[int]:
    n = motion.shape[1]
    if n == 0:
        return []
    kernel = np.ones(FPS, dtype=np.float32) / FPS
    smooth = np.array([np.convolve(m, kernel, mode='same') for m in motion])
    current = int(np.argmax(smooth[:, :min(10, n)].sum(axis=1)))
    candidate, streak, result = current, 0, []
    for i in range(n):
        best = int(np.argmax(smooth[:, i]))
        if best == current:
            streak = 0
        else:
            streak = streak + 1 if best == candidate else 1
            candidate = best
            if streak >= MIN_HOLD:
                current, streak = best, 0
        result.append(current)
    return result


def analyze(video: str | Path, t0: float, t1: float, cache: str | Path) -> dict[str, Any]:
    cache_path = Path(cache)
    if cache_path.exists():
        data = json.loads(cache_path.read_text(encoding='utf-8'))
        if data.get('version') == 2:
            return data

    W, H = video_size(video)
    sw = WIDTH
    sh = int(sw * H / W) // 2 * 2
    frames = read_frames(video, t0, t1, sw, sh)
    if not MODEL.exists():
        raise FileNotFoundError('Face model not downloaded: ' + str(MODEL))
    detector = cv2.FaceDetectorYN.create(str(MODEL), '', (sw, sh), 0.6, 0.3, 5000)
    n = len(frames)
    if n == 0:
        return {'version': 2, 'scenes': []}

    gray = np.array([cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in frames])
    tiny = np.array([cv2.resize(g, (64, 36), interpolation=cv2.INTER_AREA) for g in gray], dtype=np.int16)
    diffs = np.abs(tiny[1:] - tiny[:-1]).mean(axis=(1, 2)) if n > 1 else np.array([])

    bounds = [0]
    for i in range(1, n):
        if diffs[i - 1] > CUT and i - bounds[-1] >= MIN_SCENE:
            bounds.append(i)
    bounds.append(n)

    k = W / sw
    scenes: list[dict[str, Any]] = []
    for idx, (s0, s1) in enumerate(zip(bounds[:-1], bounds[1:])):
        detections: list[tuple[int, float, float, float]] = []
        for i in range(s0, s1, DETECT_STEP):
            for cx, cy, w in detect_faces(detector, frames[i]):
                detections.append((i - s0, cx, cy, w))
        people, tracks = cluster_faces_with_tracks(detections, s1 - s0, sw)
        if len(people) >= 2:
            speaker = pick_speaker(mouth_motion(gray[s0:s1], people))
        else:
            speaker = [0] * (s1 - s0)
        scenes.append({
            'i': idx,
            'a': t0 + (s0 - 0.5) / FPS if s0 > 0 else t0 - 1000,
            'b': t0 + (s1 - 0.5) / FPS if s1 < n else t1 + 1000,
            't0': t0 + s0 / FPS,
            'fps': FPS,
            'speaker': speaker,
            'people': [{'cx': p['cx'] * k, 'cy': p['cy'] * k, 'w': p['w'] * k} for p in people],
            'tracks': [
                [[round(cx * k, 1), round(cy * k, 1), round(w * k, 1)] for cx, cy, w in tr]
                for tr in tracks
            ],
        })
    result: dict[str, Any] = {'version': 2, 'scenes': scenes}
    cache_path.write_text(json.dumps(result), encoding='utf-8')
    return result
