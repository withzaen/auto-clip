import json
import subprocess
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

FPS = 10          # analysis frames per second (also used to detect camera cuts)
WIDTH = 640       # analysis frame width in pixels
MIN_HOLD = 8      # a new speaker must lead for 8 consecutive frames (about 0.8 s)
CUT = 12.0        # mean frame difference that counts as a camera cut
MIN_SCENE = 5     # scenes shorter than this many frames merge into the previous one
MODEL = Path('models') / 'face_detection_yunet_2023mar.onnx'


@lru_cache(maxsize=16)
def video_size(video):
    out = subprocess.run(
        ['ffprobe', '-v', 'error', '-select_streams', 'v:0',
         '-show_entries', 'stream=width,height', '-of', 'csv=p=0', str(video)],
        capture_output=True, text=True, check=True).stdout.strip()
    w, h = out.split(',')[:2]
    return int(w), int(h)


def read_frames(video, t0, t1, sw, sh):
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-ss', f'{t0:.3f}', '-t', f'{t1 - t0:.3f}',
           '-i', str(video), '-an', '-vf', f'fps={FPS},scale={sw}:{sh},format=bgr24',
           '-f', 'rawvideo', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (sw * sh * 3)
    return np.frombuffer(raw, dtype=np.uint8)[:n * sw * sh * 3].reshape(n, sh, sw, 3)


def detect_faces(detector, frame):
    _, found = detector.detect(frame)
    if found is None:
        return []
    return [(float(x + w / 2), float(y + h / 2), float(w)) for x, y, w, h in found[:, :4]]


def cluster_faces(detections, n_frames, sw):
    # Group detections by horizontal position and keep at most 2 people
    if not detections:
        return []
    detections = sorted(detections, key=lambda d: d[1])
    groups, current = [], [detections[0]]
    for d in detections[1:]:
        if d[1] - current[-1][1] > 0.12 * sw:
            groups.append(current)
            current = []
        current.append(d)
    groups.append(current)
    groups = [g for g in groups if len({d[0] for d in g}) >= max(3, 0.15 * n_frames)]
    groups.sort(key=len, reverse=True)
    if groups:    # drop faces that appear rarely (not a main speaker)
        groups = [g for g in groups if len(g) >= 0.4 * len(groups[0])]
    people = []
    for g in groups[:2]:
        people.append({'cx': float(np.median([d[1] for d in g])),
                       'cy': float(np.median([d[2] for d in g])),
                       'w': float(np.median([d[3] for d in g]))})
    # drop faces cut off by the frame edge (usually someone only half visible)
    people = [p for p in people if p['cx'] - p['w'] / 2 > 0.03 * sw and p['cx'] + p['w'] / 2 < 0.97 * sw]
    people.sort(key=lambda p: p['cx'])
    return people


def mouth_motion(gray, people):
    # Pixel motion in the mouth area of each person, per frame
    n = len(gray)
    motion = np.zeros((len(people), n))
    for pi, p in enumerate(people):
        x0 = int(max(0, p['cx'] - 0.5 * p['w']))
        x1 = int(p['cx'] + 0.5 * p['w'])
        y0 = int(p['cy'] + 0.1 * p['w'])
        y1 = int(p['cy'] + 0.6 * p['w'])
        for i in range(1, n):
            a = gray[i, y0:y1, x0:x1].astype(np.int16)
            b = gray[i - 1, y0:y1, x0:x1].astype(np.int16)
            if a.size:
                motion[pi, i] = np.abs(a - b).mean()
    return motion


def pick_speaker(motion):
    n = motion.shape[1]
    kernel = np.ones(FPS) / FPS
    smooth = np.array([np.convolve(m, kernel, mode='same') for m in motion])
    current = int(np.argmax(smooth[:, :10].sum(axis=1)))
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


def analyze(video, t0, t1, cache):
    cache = Path(cache)
    if cache.exists():
        return json.loads(cache.read_text(encoding='utf-8'))
    W, H = video_size(video)
    sw = WIDTH
    sh = int(sw * H / W) // 2 * 2
    frames = read_frames(video, t0, t1, sw, sh)
    if not MODEL.exists():
        raise FileNotFoundError('Face model not downloaded: ' + str(MODEL))
    detector = cv2.FaceDetectorYN.create(str(MODEL), '', (sw, sh), 0.6, 0.3, 5000)
    n = len(frames)
    gray = np.array([cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in frames])
    tiny = np.array([cv2.resize(g, (64, 36), interpolation=cv2.INTER_AREA) for g in gray]).astype(np.int16)
    bounds = [0]    # first frame of each scene (one scene = one camera angle)
    for i in range(1, n):
        if np.abs(tiny[i] - tiny[i - 1]).mean() > CUT and i - bounds[-1] >= MIN_SCENE:
            bounds.append(i)
    bounds.append(n)
    k = W / sw
    scenes = []
    for idx, (s0, s1) in enumerate(zip(bounds[:-1], bounds[1:])):
        detections = []
        for i in range(s0, s1):
            for cx, cy, w in detect_faces(detector, frames[i]):
                detections.append((i - s0, cx, cy, w))
        people = cluster_faces(detections, s1 - s0, sw)
        if len(people) >= 2:
            speaker = pick_speaker(mouth_motion(gray[s0:s1], people))
        else:
            speaker = [0] * (s1 - s0)
        scenes.append({
            'i': idx,
            'a': t0 + (s0 - 0.5) / FPS if s0 > 0 else t0 - 1000,
            'b': t0 + (s1 - 0.5) / FPS if s1 < n else t1 + 1000,
            't0': t0 + s0 / FPS, 'fps': FPS, 'speaker': speaker,
            'people': [{'cx': p['cx'] * k, 'cy': p['cy'] * k, 'w': p['w'] * k} for p in people],
        })
    result = {'scenes': scenes}
    cache.write_text(json.dumps(result), encoding='utf-8')
    return result
