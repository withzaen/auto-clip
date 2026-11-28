import json
import subprocess
import threading
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import engine
import fonts

for folder in ('work', 'output', 'fonts'):
    Path(folder).mkdir(exist_ok=True)

CONFIG_FILE = Path('config.json')

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])
app.mount('/media', StaticFiles(directory='work'), name='media')
app.mount('/fonts', StaticFiles(directory='fonts'), name='fonts')

status = {'running': False, 'log': '', 'code': 0}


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


class ProcessRequest(BaseModel):
    video: str


class FontFamily(BaseModel):
    family: str


class FontPath(BaseModel):
    path: str


class Config(BaseModel):
    output_dir: str


def read_config():
    config = {'output_dir': str(Path('output').resolve())}
    if CONFIG_FILE.exists():
        config.update(json.loads(CONFIG_FILE.read_text(encoding='utf-8')))
    return config


def find_video(stem):
    f = Path('work') / stem / 'video.txt'
    if f.exists():
        return Path(f.read_text(encoding='utf-8').strip())
    for p in Path('input').glob(stem + '.*'):
        return p
    raise HTTPException(404, 'Source video not found')


@app.get('/api/projects')
def projects():
    return sorted(p.parent.name for p in Path('work').glob('*/clips.json'))


@app.get('/api/project/{stem}')
def project(stem: str):
    work, clips, _ = engine.load_project(stem)
    return {'clips': clips, 'edits': engine.read_edits(stem)}


@app.post('/api/prepare/{stem}/{number}')
def prepare(stem: str, number: int):
    video = find_video(stem)
    work, clips, _ = engine.load_project(stem)
    c = clips[number - 1]
    t0 = max(0.0, c['start'] - 15)
    duration = c['end'] - t0 + 15
    out = work / f'proxy_{number}.mp4'
    if not out.exists():
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', f'{t0:.3f}', '-t', f'{duration:.3f}',
                        '-i', str(video), '-vf', 'scale=-2:540,fps=30',
                        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27',
                        '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', str(out)],
                       check=True)
    return {'url': f'/media/{stem}/proxy_{number}.mp4', 't0': t0}


@app.post('/api/plan/{stem}/{number}')
def plan(stem: str, number: int, settings: Settings):
    return engine.build_plan(find_video(stem), number, settings.model_dump())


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


@app.get('/api/config')
def get_config():
    return read_config()


@app.post('/api/config')
def set_config(c: Config):
    folder = Path(c.output_dir).expanduser()
    folder.mkdir(parents=True, exist_ok=True)
    CONFIG_FILE.write_text(json.dumps({'output_dir': str(folder)}), encoding='utf-8')
    return read_config()


@app.get('/api/fonts')
def list_fonts():
    return {'catalog': fonts.CATALOG, 'installed': fonts.list_installed()}


@app.post('/api/fonts/download')
def download_font(req: FontFamily):
    if req.family not in fonts.CATALOG:
        raise HTTPException(404, 'Unknown font family')
    try:
        fonts.download_google_font(req.family)
    except Exception as e:
        raise HTTPException(502, 'Font download failed: ' + str(e))
    return {'installed': fonts.list_installed()}


@app.post('/api/fonts/import')
def import_font(req: FontPath):
    try:
        info = fonts.import_font(req.path)
    except Exception as e:
        raise HTTPException(400, str(e))
    return {'family': info['family'], 'installed': fonts.list_installed()}


def run_process(video):
    status.update(running=True, log='', code=0)
    proc = subprocess.Popen(['bash', 'process.sh', video], stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True)
    for line in proc.stdout or []:
        status['log'] = (status['log'] + line)[-4000:]
    proc.wait()
    status.update(running=False, code=proc.returncode)


@app.post('/api/process')
def process(req: ProcessRequest):
    video = Path(req.video).expanduser().resolve()
    if not video.exists():
        raise HTTPException(404, 'Video file not found')
    if status['running']:
        raise HTTPException(409, 'A process is already running')
    work = Path('work') / video.stem
    work.mkdir(parents=True, exist_ok=True)
    # The clip list will be rebuilt, so old edits and caches no longer apply
    edits = work / 'edits.json'
    if edits.exists():
        edits.rename(work / 'edits.old.json')
    for pattern in ('proxy_*.mp4', 'faces_*.json'):
        for f in work.glob(pattern):
            f.unlink()
    (work / 'video.txt').write_text(str(video), encoding='utf-8')
    threading.Thread(target=run_process, args=(str(video),), daemon=True).start()
    return {'ok': True}


@app.get('/api/status')
def get_status():
    return status
