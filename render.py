import sys
from pathlib import Path

import engine


def main() -> None:
    if len(sys.argv) < 2:
        print('Usage: python render.py <video_path> [layout] [canvas]', file=sys.stderr)
        sys.exit(1)

    video = Path(sys.argv[1])
    layout = sys.argv[2] if len(sys.argv) > 2 else 'blur'
    canvas = sys.argv[3] if len(sys.argv) > 3 else '9:16'

    _, clips, _ = engine.load_project(video.stem, include_deleted=True)
    edits = engine.read_edits(video.stem)

    for number, clip in enumerate(clips, 1):
        if clip.get('deleted'):
            continue
        settings = dict(edits.get(str(number), {}))
        settings.setdefault('layout', layout)
        settings.setdefault('canvas', canvas)
        title = clip['title']
        print(f'Clip {number}: {title} ({settings["layout"]}, {settings["canvas"]})', flush=True)
        engine.render(video, number, settings)

    print('Done. Results are in the output/ folder', flush=True)


if __name__ == '__main__':
    main()
