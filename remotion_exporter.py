import asyncio
import json
import os
import shutil
import tempfile
from pathlib import Path


async def render_clip_with_remotion_async(
    ui_dir: Path,
    video_url: str,
    plan: dict,
    output_mp4: Path,
) -> Path:
    """
    Merender komposisi RetentionClip secara asinkron lewat Remotion CLI
    tanpa memblokir event loop FastAPI dan tanpa menyalin media ke ui/public.
    """
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    npx_bin = shutil.which("npx") or "npx"

    entry_rel = "src/remotion/index.js"
    if (
        not (ui_dir / entry_rel).exists()
        and (ui_dir / "src/remotion/index.jsx").exists()
    ):
        entry_rel = "src/remotion/index.jsx"

    props_payload = {
        "videoSrc": video_url,
        "plan": plan,
    }

    with tempfile.NamedTemporaryFile(
        mode="w", suffix=".json", delete=False, encoding="utf-8"
    ) as tmp:
        json.dump(props_payload, tmp, ensure_ascii=False)
        props_path = Path(tmp.name)

    try:
        cmd = [
            npx_bin,
            "remotion",
            "render",
            entry_rel,
            "RetentionClip",
            str(output_mp4),
            f"--props={props_path}",
            "--codec=h264",
            "--pixel-format=yuv420p",
            "--crf=18",
            "--timeout=120000",
            "--concurrency=1",
            "--log=error",
        ]

        env = os.environ.copy()
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            cwd=str(ui_dir),
            env=env,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await proc.communicate()

        if proc.returncode != 0:
            err_msg = (stderr or stdout).decode("utf-8", errors="replace").strip()
            raise RuntimeError(
                f"Remotion render gagal (exit {proc.returncode}):\n{err_msg}"
            )
    finally:
        props_path.unlink(missing_ok=True)

    return output_mp4
