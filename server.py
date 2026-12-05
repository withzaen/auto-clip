import argparse
import asyncio
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import uuid
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import engine
import fonts
import youtube_dl
from broll_resolver import (
    CACHE_BROLL_DIR,
    LOCAL_BROLL_DIR,
    resolve_broll_with_status,
)
from director import generate_director_plan
from remotion_exporter import render_clip_with_remotion_async

FOLDERS = ('work', 'output', 'fonts', 'input')
for folder in FOLDERS:
    Path(folder).mkdir(exist_ok=True)

CONFIG_FILE = Path('config.json')
_PCT_RE = re.compile(r'\[\s*(\d+(?:\.\d+)?)%\]')
_MOMENT_RE = re.compile(r'\[(\d+)/(\d+)\]')
UI_DIR = Path(__file__).resolve().parent / 'ui'

_prepare_locks: dict[str, threading.Lock] = {}
_prepare_locks_guard = threading.Lock()


def _get_prepare_lock(key: str) -> threading.Lock:
    with _prepare_locks_guard:
        lock = _prepare_locks.get(key)
        if lock is None:
            lock = threading.Lock()
            _prepare_locks[key] = lock
        return lock


def _normalize_local_url(url: str, port: int = 8000) -> str:
    if not url:
        return url
    if url.startswith('/'):
        return f'http://127.0.0.1:{port}{url}'
    return url.replace('://localhost:', '://127.0.0.1:')


app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r'^(https?://(localhost|127\.0\.0\.1)(:\d+)?|app://.*)$',
    allow_methods=['*'],
    allow_headers=['*'],
)
app.mount('/media', StaticFiles(directory='work'), name='media')
app.mount('/fonts', StaticFiles(directory='fonts'), name='fonts')
app.mount('/input-media', StaticFiles(directory='input'), name='input-media')

status: dict[str, Any] = {
    'running': False,
    'progress': 0.0,
    'stage': 'idle',
    'log': '',
    'code': 0,
}

export_status: dict[str, Any] = {
    'running': False,
    'stem': '',
    'current': 0,
    'total': 0,
    'progress': 0.0,
    'files': [],
    'error': '',
}


class ExportClipRequest(BaseModel):
    output_dir: str
    filename: str
    video_url: str
    plan: dict


class Style(BaseModel):
    font_family: str = 'Liberation Sans'
    font_weight: int = 700
    italic: bool = False
    font_size: int = 78
    letter_spacing: float = 0.0
    align: str = 'center'
    v_align: str = 'bottom'
    auto_position: bool = True
    pos_x: float = 0.5
    pos_y: float = 0.78
    color: str = '#FFFFFF'
    opacity: int = 100
    highlight: str = '#FFFF00'
    stroke_color: str = '#000000'
    stroke_width: float = 7
    uppercase: bool = True
    words_per_line: int = 4
    box_width: float = 0.88
    hook_enabled: bool = True
    hook_text: str = ''
    hook_duration: float = 3.0
    hook_font_size: int = 54
    hook_pos_x: float = 0.5
    hook_pos_y: float = 0.14
    hook_color: str = '#111111'
    hook_bg_color: str = '#FACC15'
    hook_bg_opacity: int = 95
    hook_uppercase: bool = True
    loudnorm: bool = True


class Settings(BaseModel):
    canvas: str = '9:16'
    layout: str = 'blur'
    texts: dict[str, str] = {}
    cut: list[int] = []
    start: float | None = None
    end: float | None = None
    focus_x: float | None = None
    style: Style = Style()


class ExportRequest(BaseModel):
    settings: Settings
    output_path: str | None = None


class BatchExportRequest(BaseModel):
    default_settings: Settings = Settings()


class FontFamily(BaseModel):
    family: str


class FontPath(BaseModel):
    path: str


class YoutubeInfoRequest(BaseModel):
    url: str


class YoutubeDownloadRequest(BaseModel):
    url: str
    height: int = 1080


class RenameInputRequest(BaseModel):
    filename: str
    new_stem: str


class DeleteInputRequest(BaseModel):
    filename: str


class DeleteProjectRequest(BaseModel):
    stem: str


class Weights(BaseModel):
    hook: float = 0.35
    mandiri: float = 0.20
    emosi: float = 0.20
    payoff: float = 0.25


class ProcessRequest(BaseModel):
    video: str | None = None
    stem: str | None = None
    reprocess: bool = False
    min_dur: float = 25
    max_dur: float = 60
    soft_max_dur: float = 95
    stride: float = 20
    min_score: float = 7.0
    override_count: int = 0
    top_n: int = 5
    persona: str = 'podcast'
    weights: Weights = Weights()


class CopyInputRequest(BaseModel):
    source_path: str
    mode: str = 'check'
    new_stem: str | None = None


class ConfigUpdate(BaseModel):
    output_dir: Optional[str] = None
    pixabay_api_key: Optional[str] = None


def read_config() -> dict[str, Any]:
    config: dict[str, Any] = {'output_dir': str(Path('output').resolve())}
    if CONFIG_FILE.exists():
        config.update(json.loads(CONFIG_FILE.read_text(encoding='utf-8')))
    if config.get('pixabay_api_key') and not os.environ.get('PIXABAY_API_KEY'):
        os.environ['PIXABAY_API_KEY'] = str(config['pixabay_api_key']).strip()
    return config


@app.get('/api/config')
def get_config():
    return read_config()


@app.post('/api/config')
async def update_config(body: ConfigUpdate):
    cfg = read_config()
    if body.output_dir is not None:
        folder = Path(body.output_dir).expanduser()
        folder.mkdir(parents=True, exist_ok=True)
        cfg['output_dir'] = str(folder)
    if body.pixabay_api_key is not None:
        cleaned_key = body.pixabay_api_key.strip()
        cfg['pixabay_api_key'] = cleaned_key
        os.environ['PIXABAY_API_KEY'] = cleaned_key
    CONFIG_FILE.write_text(json.dumps(cfg, indent=2), encoding='utf-8')
    return cfg


def find_video(stem: str) -> Path:
    f = Path('work') / stem / 'video.txt'
    if f.exists():
        return Path(f.read_text(encoding='utf-8').strip())
    for p in Path('input').glob(stem + '.*'):
        return p
    raise HTTPException(404, 'Source video not found')


def _find_input_file_by_stem(stem: str) -> Path | None:
    clean = Path(stem).name
    exts = {'.mp4', '.mkv', '.mov', '.webm', '.avi'}
    input_dir = Path('input')
    for p in sorted(input_dir.iterdir()):
        if p.is_file() and p.stem == clean and p.suffix.lower() in exts:
            return p.resolve()
    return None


def _is_valid_mp4(path: Path) -> bool:
    if not path.exists() or path.stat().st_size < 10240:
        return False
    probe = subprocess.run(
        [
            'ffprobe', '-v', 'error',
            '-select_streams', 'v:0',
            '-show_entries', 'stream=codec_type',
            '-of', 'default=noprint_wrappers=1:nokey=1',
            str(path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    return probe.returncode == 0 and 'video' in (probe.stdout or '')


@app.get('/api/projects')
def projects():
    return sorted(p.parent.name for p in Path('work').glob('*/clips.json'))


@app.get('/api/project/{stem}')
def project(stem: str):
    _, clips, _ = engine.load_project(stem)
    return {'clips': clips, 'edits': engine.read_edits(stem)}


@app.delete('/api/project/{stem}/clip/{number}')
def delete_clip(stem: str, number: int):
    clips_path = Path('work') / stem / 'clips.json'
    if not clips_path.exists():
        raise HTTPException(404, 'Project clips not found')

    clips = json.loads(clips_path.read_text(encoding='utf-8'))
    if number < 1 or number > len(clips):
        raise HTTPException(404, 'Clip number out of range')

    clips[number - 1]['deleted'] = True
    clips_path.write_text(json.dumps(clips, ensure_ascii=False, indent=2), encoding='utf-8')

    removed_files: list[str] = []
    work_dir = Path('work') / stem
    for cache_file in (work_dir / f'proxy_{number}.mp4', work_dir / f'faces_{number}.json'):
        if cache_file.exists():
            cache_file.unlink()
            removed_files.append(str(cache_file))

    out_dirs = [Path('output')]
    cfg_out = Path(read_config()['output_dir'])
    if cfg_out.resolve() != Path('output').resolve():
        out_dirs.append(cfg_out)

    for od in out_dirs:
        if od.exists():
            for matched in od.glob(f'{stem}_clip{number}.*'):
                matched.unlink()
                removed_files.append(str(matched))

    return {'ok': True, 'number': number, 'removed': removed_files}


@app.post('/api/prepare/{stem}/{number}')
def prepare(stem: str, number: int):
    video = find_video(stem)
    work, clips, _ = engine.load_project(stem)
    if number < 1 or number > len(clips):
        raise HTTPException(404, f'Clip #{number} tidak ditemukan')
    c = clips[number - 1]
    t0 = max(0.0, float(c['start']) - 15.0)
    duration = max(1.0, float(c['end']) - t0 + 15.0)
    out = work / f'proxy_{number}.mp4'

    lock = _get_prepare_lock(f'{stem}:{number}')
    with lock:
        if not _is_valid_mp4(out):
            out.unlink(missing_ok=True)
            tmp_out = work / f'_tmp_proxy_{number}_{uuid.uuid4().hex[:8]}.mp4'
            try:
                res = subprocess.run(
                    [
                        'ffmpeg', '-nostdin', '-y', '-v', 'error',
                        '-ss', f'{t0:.3f}',
                        '-i', str(video),
                        '-t', f'{duration:.3f}',
                        '-map', '0:v:0',
                        '-map', '0:a:0?',
                        '-vf', 'scale=-2:540,fps=30,format=yuv420p',
                        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26',
                        '-g', '30', '-keyint_min', '30',
                        '-c:a', 'aac', '-b:a', '96k', '-ar', '44100',
                        '-movflags', '+faststart',
                        str(tmp_out),
                    ],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if res.returncode != 0 or not _is_valid_mp4(tmp_out):
                    detail = (res.stderr or '').strip() or 'FFmpeg proxy encoding failed'
                    raise HTTPException(422, detail)
                tmp_out.replace(out)
            finally:
                tmp_out.unlink(missing_ok=True)

    return {'url': f'/media/{stem}/proxy_{number}.mp4?v={int(out.stat().st_mtime_ns)}', 't0': t0}


@app.post('/api/plan/{stem}/{number}')
def plan(stem: str, number: int, settings: Settings):
    try:
        return engine.build_plan(find_video(stem), number, settings.model_dump())
    except (FileNotFoundError, RuntimeError, ValueError, subprocess.CalledProcessError) as err:
        raise HTTPException(422, str(err)) from err


@app.post('/api/save/{stem}/{number}')
def save(stem: str, number: int, settings: Settings):
    engine.save_edits(stem, number, settings.model_dump())
    return {'ok': True}


@app.post('/api/export/{stem}/{number}')
def export(stem: str, number: int, req: ExportRequest):
    settings = req.settings.model_dump()
    engine.save_edits(stem, number, settings)
    if req.output_path:
        out = Path(req.output_path).expanduser()
    else:
        out = Path(read_config()['output_dir']) / f'{stem}_clip{number}.mp4'
    return {'file': engine.render(find_video(stem), number, settings, str(out))}


def _batch_export_worker(stem: str, default_settings: dict[str, Any]) -> None:
    try:
        video = find_video(stem)
        _, clips, _ = engine.load_project(stem, include_deleted=True)
        edits = engine.read_edits(stem)
        out_dir = Path(read_config()['output_dir'])
        out_dir.mkdir(parents=True, exist_ok=True)

        targets = [idx for idx, c in enumerate(clips, 1) if not c.get('deleted')]
        export_status.update(
            running=True,
            stem=stem,
            current=0,
            total=len(targets),
            progress=0.0,
            files=[],
            error='',
        )
        rendered: list[str] = []
        for step, num in enumerate(targets, 1):
            export_status.update(
                current=step,
                progress=round(((step - 1) / max(1, len(targets))) * 100.0, 1),
            )
            merged = {**default_settings, **edits.get(str(num), {})}
            merged['style'] = {
                **(default_settings.get('style') or {}),
                **((edits.get(str(num)) or {}).get('style') or {}),
            }
            out_file = out_dir / f'{stem}_clip{num}.mp4'
            saved = engine.render(video, num, merged, str(out_file))
            rendered.append(saved)
            export_status.update(
                files=list(rendered),
                progress=round((step / max(1, len(targets))) * 100.0, 1),
            )
        export_status.update(running=False, progress=100.0)
    except (OSError, RuntimeError, ValueError, HTTPException) as err:
        export_status.update(running=False, error=str(err))


@app.post('/api/export-batch/{stem}')
def export_batch(stem: str, req: BatchExportRequest):
    if export_status['running']:
        raise HTTPException(409, 'Batch export is already running')
    find_video(stem)
    export_status.update(running=True, stem=stem, current=0, total=0, progress=0.0, files=[], error='')
    threading.Thread(
        target=_batch_export_worker,
        args=(stem, req.default_settings.model_dump()),
        daemon=True,
    ).start()
    return {'ok': True}


@app.get('/api/export-status')
def get_export_status():
    return export_status


@app.get('/api/fonts')
def list_fonts():
    return {'catalog': fonts.CATALOG, 'installed': fonts.list_installed()}


@app.post('/api/fonts/download')
def download_font(req: FontFamily):
    if req.family not in fonts.CATALOG:
        raise HTTPException(404, 'Unknown font family')
    try:
        fonts.download_google_font(req.family)
    except (OSError, ValueError) as e:
        raise HTTPException(502, 'Font download failed: ' + str(e)) from e
    return {'installed': fonts.list_installed()}


@app.post('/api/fonts/import')
def import_font(req: FontPath):
    try:
        info = fonts.import_font(req.path)
    except (OSError, ValueError) as e:
        raise HTTPException(400, str(e)) from e
    return {'family': info['family'], 'installed': fonts.list_installed()}


def _update_progress_from_line(line: str, stage: str) -> None:
    if stage == 'transcribe':
        m = _PCT_RE.search(line)
        if m:
            pct = max(0.0, min(100.0, float(m.group(1))))
            status['progress'] = round(pct * 0.65, 1)
    elif stage == 'moments':
        m = _MOMENT_RE.search(line)
        if m:
            cur = int(m.group(1))
            tot = max(1, int(m.group(2)))
            status['progress'] = round(65.0 + (cur / tot) * 30.0, 1)
        elif 'Selected clips' in line:
            status['progress'] = 98.0


def _stream_cmd(cmd: list[str], stage: str = 'transcribe') -> int:
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    for line in proc.stdout or []:
        status['log'] = (status['log'] + line)[-8000:]
        _update_progress_from_line(line, stage)
    proc.wait()
    return proc.returncode


def run_process(
    video: str,
    reprocess: bool,
    min_dur: float,
    max_dur: float,
    soft_max_dur: float,
    stride: float,
    min_score: float,
    override_count: int,
    top_n: int,
    persona: str,
    weights: dict[str, float],
) -> None:
    status.update(running=True, progress=2.0, stage='transcribe', log='', code=0)
    try:
        transcribe_cmd = [sys.executable, 'transcribe.py', video]
        if reprocess:
            transcribe_cmd.append('--force')
        code = _stream_cmd(transcribe_cmd, stage='transcribe')
        if code == 0:
            status.update(stage='moments', progress=max(float(status.get('progress') or 0), 65.0))
            moments_cmd = [
                sys.executable,
                'find_moments.py',
                video,
                '--min-dur', str(min_dur),
                '--max-dur', str(max_dur),
                '--soft-max-dur', str(soft_max_dur),
                '--stride', str(stride),
                '--min-score', str(min_score),
                '--override-count', str(override_count),
                '--top-n', str(top_n),
                '--persona', persona,
                '--weights', json.dumps(weights),
            ]
            code = _stream_cmd(moments_cmd, stage='moments')
    except (OSError, subprocess.SubprocessError, ValueError) as e:
        status['log'] = (status['log'] + f'\nError: {e}\n')[-8000:]
        code = 1

    final_progress = 100.0 if code == 0 else float(status.get('progress') or 0)
    final_stage = 'done' if code == 0 else 'error'
    status.update(running=False, progress=final_progress, stage=final_stage, code=code)


@app.post('/api/process')
def process(req: ProcessRequest):
    if status['running']:
        raise HTTPException(409, 'A process is already running')

    if req.reprocess:
        target_stem = Path(req.stem or Path(req.video or '').stem).name
        video = _find_input_file_by_stem(target_stem)
        if not video or not video.exists():
            raise HTTPException(404, f'Source video for "{target_stem}" not found in input/')
    else:
        if not req.video:
            raise HTTPException(400, 'Video path is required')
        video = Path(req.video).expanduser().resolve()
        if not video.exists():
            raise HTTPException(404, 'Video file not found')

    work = Path('work') / video.stem
    work.mkdir(parents=True, exist_ok=True)
    edits = work / 'edits.json'
    if edits.exists():
        edits.rename(work / 'edits.old.json')
    for pattern in ('proxy_*.mp4', '_tmp_proxy_*.mp4', 'faces_*.json'):
        for f in work.glob(pattern):
            f.unlink(missing_ok=True)
    (work / 'video.txt').write_text(str(video), encoding='utf-8')

    threading.Thread(
        target=run_process,
        args=(
            str(video),
            req.reprocess,
            req.min_dur,
            req.max_dur,
            req.soft_max_dur,
            req.stride,
            req.min_score,
            req.override_count,
            req.top_n,
            req.persona,
            req.weights.model_dump(),
        ),
        daemon=True,
    ).start()
    return {'ok': True}


@app.get('/api/status')
def get_status():
    return status


@app.post('/api/youtube/info')
def youtube_info(req: YoutubeInfoRequest):
    url = req.url.strip()
    if not url:
        raise HTTPException(400, 'URL is required')
    try:
        return youtube_dl.fetch_video_info(url)
    except (youtube_dl.DownloadError, OSError, RuntimeError, ValueError) as e:
        raise HTTPException(400, f'Failed to fetch video info: {e}') from e


@app.post('/api/youtube/download')
def youtube_download(req: YoutubeDownloadRequest):
    try:
        youtube_dl.start_download(req.url.strip(), req.height)
        return {'ok': True}
    except RuntimeError as e:
        raise HTTPException(409, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@app.get('/api/youtube/status')
def youtube_status():
    return youtube_dl.dl_state


@app.get('/api/inputs')
def list_inputs():
    input_dir = Path('input')
    input_dir.mkdir(exist_ok=True)
    exts = {'.mp4', '.mkv', '.mov', '.webm', '.avi'}
    files = []
    for p in sorted(input_dir.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True):
        if p.is_file() and p.suffix.lower() in exts:
            files.append({
                'name': p.name,
                'stem': p.stem,
                'path': str(p.resolve()),
                'url': f'/input-media/{p.name}',
                'size': p.stat().st_size,
            })
    return files


@app.post('/api/inputs/rename')
def rename_input(req: RenameInputRequest):
    try:
        return youtube_dl.rename_input_file(req.filename, req.new_stem)
    except FileNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except FileExistsError as e:
        raise HTTPException(409, str(e)) from e
    except (OSError, ValueError) as e:
        raise HTTPException(400, str(e)) from e


@app.post('/api/inputs/delete')
def delete_input(req: DeleteInputRequest):
    try:
        return youtube_dl.delete_input_file(req.filename)
    except FileNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except (OSError, ValueError) as e:
        raise HTTPException(400, str(e)) from e


@app.post('/api/projects/delete')
def delete_project(req: DeleteProjectRequest):
    work_root = Path('work').resolve()
    clean_stem = Path(req.stem).name
    target_work = (work_root / clean_stem).resolve()
    if target_work.parent != work_root or not target_work.exists():
        raise HTTPException(404, 'Project not found')

    shutil.rmtree(target_work, ignore_errors=True)

    out_dirs = [Path('output')]
    cfg_out = Path(read_config()['output_dir'])
    if cfg_out.resolve() != Path('output').resolve():
        out_dirs.append(cfg_out)

    for od in out_dirs:
        if od.exists():
            for matched in od.glob(f'{clean_stem}_clip*'):
                if matched.is_file():
                    matched.unlink()

    return {'ok': True, 'deleted': clean_stem}


@app.post('/api/inputs/copy')
def copy_input_file(req: CopyInputRequest):
    src = Path(req.source_path).expanduser().resolve()
    if not src.exists() or not src.is_file():
        raise HTTPException(404, 'Source video file not found')

    input_dir = Path('input').resolve()
    input_dir.mkdir(exist_ok=True)

    base_stem = youtube_dl.sanitize_stem(req.new_stem or src.stem, 'video')
    dest = (input_dir / f'{base_stem}{src.suffix.lower()}').resolve()

    if req.mode == 'check' and dest.exists() and dest != src:
        idx = 1
        while (input_dir / f'{base_stem}_{idx}{src.suffix.lower()}').exists():
            idx += 1
        return {
            'conflict': True,
            'existing_name': dest.name,
            'suggested_stem': f'{base_stem}_{idx}',
        }

    if req.mode == 'rename':
        renamed_stem = youtube_dl.sanitize_stem(req.new_stem or f'{base_stem}_copy', base_stem)
        dest = (input_dir / f'{renamed_stem}{src.suffix.lower()}').resolve()
        if dest.exists():
            raise HTTPException(409, 'Target filename already exists in input/')

    if src != dest:
        shutil.copy2(src, dest)

    return {
        'conflict': False,
        'name': dest.name,
        'stem': dest.stem,
        'path': str(dest),
        'url': f'/input-media/{dest.name}',
        'size': dest.stat().st_size,
    }


@app.get('/api/media/local-broll/{filename}')
async def serve_local_broll(filename: str):
    target = (LOCAL_BROLL_DIR / filename).resolve()
    if not str(target).startswith(str(LOCAL_BROLL_DIR.resolve())) or not target.exists():
        raise HTTPException(404, 'File not found')
    return FileResponse(target, media_type='video/mp4')


@app.get('/api/media/cache-broll/{filename}')
async def serve_cache_broll(filename: str):
    target = (CACHE_BROLL_DIR / filename).resolve()
    if not str(target).startswith(str(CACHE_BROLL_DIR.resolve())) or not target.exists():
        raise HTTPException(404, 'File not found')
    return FileResponse(target, media_type='video/mp4')


@app.post('/api/broll/resolve')
async def api_resolve_broll(payload: dict, request: Request):
    keyword = (payload.get('keyword') or '').strip()
    orientation = payload.get('orientation') or 'portrait'
    port = request.url.port or 8000
    base_url = _normalize_local_url(str(request.base_url).rstrip('/'), port)
    url, detail = await resolve_broll_with_status(
        keyword, orientation=orientation, api_base_url=base_url
    )
    return {
        'keyword': keyword,
        'source_url': url,
        'error': None if url else detail,
    }


@app.post('/api/director/{stem}/{number}')
async def api_build_director(stem: str, number: int, payload: dict, request: Request):
    port = request.url.port or 8000
    base_url = _normalize_local_url(str(request.base_url).rstrip('/'), port)
    plan = await generate_director_plan(
        words=payload.get('words', []),
        clip_start=float(payload.get('start', 0.0)),
        clip_end=float(payload.get('end', 30.0)),
        canvas=payload.get('canvas', '9:16'),
        api_base_url=base_url,
    )
    return plan


@app.post('/api/export-remotion')
async def export_remotion_clip(req: ExportClipRequest, request: Request):
    out_dir = Path(req.output_dir).expanduser()
    safe_name = req.filename if req.filename.endswith('.mp4') else f'{req.filename}.mp4'
    output_mp4 = out_dir / safe_name

    port = request.url.port or 8000
    video_url = _normalize_local_url(req.video_url, port)

    plan = dict(req.plan)
    fixed_brolls = []
    for cue in plan.get('broll_cues', []):
        c = dict(cue)
        if c.get('source_url'):
            c['source_url'] = _normalize_local_url(c['source_url'], port)
        fixed_brolls.append(c)
    plan['broll_cues'] = fixed_brolls

    try:
        await render_clip_with_remotion_async(
            ui_dir=UI_DIR,
            video_url=video_url,
            plan=plan,
            output_mp4=output_mp4,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return {'ok': True, 'output_path': str(output_mp4)}

if __name__ == '__main__':
    import uvicorn

    parser = argparse.ArgumentParser(description='Auto-Clip FastAPI Backend')
    parser.add_argument('--host', default=os.environ.get('AUTOCLIP_HOST', '127.0.0.1'))
    parser.add_argument('--port', type=int, default=int(os.environ.get('AUTOCLIP_PORT', '8000')))
    cli_args = parser.parse_args()
    uvicorn.run(app, host=cli_args.host, port=cli_args.port)
