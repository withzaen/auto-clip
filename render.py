# render.py
import sys
from pathlib import Path

import engine

video = Path(sys.argv[1])
layout = sys.argv[2] if len(sys.argv) > 2 else 'blur'
canvas = sys.argv[3] if len(sys.argv) > 3 else '9:16'

work, clips, _ = engine.load_project(video.stem)
edits = engine.read_edits(video.stem)

for number, clip in enumerate(clips, 1):
    settings = dict(edits.get(str(number), {}))
    settings.setdefault('layout', layout)
    settings.setdefault('canvas', canvas)
    title = clip['title']
    print(f'Clip {number}: {title} ({settings["layout"]}, {settings["canvas"]})')
    engine.render(video, number, settings)

print('Done. Results are in the output/ folder')
