import re
import threading
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

import yt_dlp
from yt_dlp.utils import DownloadError

if TYPE_CHECKING:
    from yt_dlp import _Params
else:
    _Params = dict[str, Any]

INPUT_DIR = Path('input')
INPUT_DIR.mkdir(exist_ok=True)
ALLOWED_EXTS = {'.mp4', '.mkv', '.mov', '.webm', '.avi'}

_lock = threading.Lock()
dl_state: dict[str, Any] = {
    'downloading': False,
    'progress': 0.0,
    'speed': '',
    'eta': '',
    'status': 'idle',
    'file': '',
    'filename': '',
    'error': '',
}


def sanitize_stem(raw: str, fallback: str = 'video') -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', '_', (raw or '').strip())
    cleaned = re.sub(r'\s+', ' ', cleaned).strip('. ')
    return cleaned[:120] if cleaned else fallback


def _resolve_input_target(filename: str) -> Path:
    base = Path(filename).name
    if not base or base != filename:
        raise ValueError('Invalid filename')
    target = (INPUT_DIR / base).resolve()
    if target.parent != INPUT_DIR.resolve():
        raise ValueError('Path traversal detected')
    return target


def fetch_video_info(url: str) -> dict[str, Any]:
    ydl_opts = cast(
        _Params,
        {
            'quiet': True,
            'no_warnings': True,
            'noplaylist': True,
            'skip_download': True,
        },
    )
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False) or {}

    formats = info.get('formats') or []
    best_audio_size = 0
    for f in formats:
        if f.get('vcodec') == 'none' and f.get('acodec') != 'none':
            sz = int(f.get('filesize') or f.get('filesize_approx') or 0)
            best_audio_size = max(best_audio_size, sz)

    by_height: dict[int, dict[str, Any]] = {}
    for f in formats:
        h = f.get('height')
        if not h or f.get('vcodec') == 'none' or int(h) < 360:
            continue
        h_int = int(h)
        v_size = int(f.get('filesize') or f.get('filesize_approx') or 0)
        total_size = (v_size + best_audio_size) if v_size > 0 else 0
        fps = int(f.get('fps') or 30)
        label = f'{h_int}p{fps}' if fps > 30 else f'{h_int}p'
        prev = by_height.get(h_int)
        if prev is None or total_size > prev['filesize']:
            by_height[h_int] = {
                'height': h_int,
                'label': label,
                'filesize': total_size,
            }

    resolutions = sorted(by_height.values(), key=lambda x: x['height'], reverse=True)
    if not resolutions:
        resolutions = [
            {'height': 1080, 'label': '1080p', 'filesize': 0},
            {'height': 720, 'label': '720p', 'filesize': 0},
        ]

    return {
        'id': info.get('id', ''),
        'title': info.get('title', 'Untitled Video'),
        'channel': info.get('uploader') or info.get('channel') or '',
        'duration': float(info.get('duration') or 0),
        'thumbnail': info.get('thumbnail') or '',
        'resolutions': resolutions,
    }


def _format_speed(speed_bps: float | int | None) -> str:
    if not speed_bps:
        return ''
    mb = float(speed_bps) / (1024 * 1024)
    return f'{mb:.1f} MB/s' if mb >= 1 else f'{float(speed_bps) / 1024:.0f} KB/s'


def _format_eta(eta_sec: float | int | None) -> str:
    if eta_sec is None:
        return ''
    sec = max(0, int(eta_sec))
    m, s = divmod(sec, 60)
    return f'{m}:{s:02d}'


def _download_worker(url: str, height: int) -> None:
    INPUT_DIR.mkdir(exist_ok=True)
    final_path: Path | None = None

    def progress_hook(d: dict[str, Any]) -> None:
        st = d.get('status')
        if st == 'downloading':
            total = d.get('total_bytes') or d.get('total_bytes_estimate') or 0
            downloaded = d.get('downloaded_bytes') or 0
            pct = round((downloaded / total) * 100.0, 1) if total > 0 else 0.0
            with _lock:
                dl_state.update(
                    downloading=True,
                    progress=min(99.0, pct),
                    speed=_format_speed(d.get('speed')),
                    eta=_format_eta(d.get('eta')),
                    status='downloading',
                )
        elif st == 'finished':
            with _lock:
                dl_state.update(
                    progress=99.5,
                    status='merging',
                    speed='',
                    eta='',
                )

    def postprocessor_hook(d: dict[str, Any]) -> None:
        nonlocal final_path
        if d.get('status') == 'finished':
            fp = d.get('info_dict', {}).get('filepath')
            if fp:
                final_path = Path(fp).resolve()

    ydl_opts = cast(
        _Params,
        {
            'format': (
                f'bestvideo[height<={height}][ext=mp4]+bestaudio[ext=m4a]/'
                f'bestvideo[height<={height}]+bestaudio/best[height<={height}]/best'
            ),
            'merge_output_format': 'mp4',
            'outtmpl': str(INPUT_DIR / '%(title).100s [%(id)s].%(ext)s'),
            'restrictfilenames': False,
            'windowsfilenames': True,
            'noplaylist': True,
            'quiet': True,
            'no_warnings': True,
            'progress_hooks': [progress_hook],
            'postprocessor_hooks': [postprocessor_hook],
        },
    )

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            if (final_path is None or not final_path.exists()) and info is not None:
                prepared = Path(ydl.prepare_filename(info)).with_suffix('.mp4').resolve()
                if prepared.exists():
                    final_path = prepared

        if final_path is None or not final_path.exists():
            raise RuntimeError('Downloaded file not found after merge')

        with _lock:
            dl_state.update(
                downloading=False,
                progress=100.0,
                speed='',
                eta='',
                status='done',
                file=str(final_path),
                filename=final_path.name,
                error='',
            )
    except (DownloadError, OSError, RuntimeError, ValueError) as err:
        with _lock:
            dl_state.update(
                downloading=False,
                status='error',
                error=str(err),
            )


def start_download(url: str, height: int = 1080) -> None:
    with _lock:
        if dl_state['downloading']:
            raise RuntimeError('Another YouTube download is already in progress')
        dl_state.update(
            downloading=True,
            progress=0.0,
            speed='',
            eta='',
            status='starting',
            file='',
            filename='',
            error='',
        )
    threading.Thread(target=_download_worker, args=(url, height), daemon=True).start()


def rename_input_file(filename: str, new_stem: str) -> dict[str, Any]:
    src = _resolve_input_target(filename)
    if not src.exists() or not src.is_file():
        raise FileNotFoundError(f'File not found: {filename}')

    clean_stem = sanitize_stem(new_stem, src.stem)
    dest = (INPUT_DIR / f'{clean_stem}{src.suffix.lower()}').resolve()
    if dest != src and dest.exists():
        raise FileExistsError(f'Target file already exists: {dest.name}')

    if dest != src:
        src.rename(dest)

    return {
        'name': dest.name,
        'stem': dest.stem,
        'path': str(dest),
        'url': f'/input-media/{dest.name}',
        'size': dest.stat().st_size,
    }


def delete_input_file(filename: str) -> dict[str, Any]:
    target = _resolve_input_target(filename)
    if not target.exists() or not target.is_file():
        raise FileNotFoundError(f'File not found: {filename}')
    target.unlink()
    return {'ok': True, 'deleted': filename}
