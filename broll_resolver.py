import asyncio
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

if getattr(sys, "frozen", False):
    BASE_DIR = Path(os.getenv("AUTO_CLIP_RESOURCES", str(Path(sys.executable).parent)))
else:
    BASE_DIR = Path(__file__).resolve().parent

LOCAL_BROLL_DIR = BASE_DIR / "assets" / "broll"
CACHE_BROLL_DIR = BASE_DIR / "work" / "_broll_cache"
CONFIG_FILE = BASE_DIR / "config.json"

ID_TO_EN_VISUAL = {
    "dilatasi": "blood vessel medical",
    "vasodilatasi": "blood flow heart",
    "jantung": "heartbeat medical",
    "darah": "blood cells medical",
    "otot": "muscle workout fitness",
    "kaki": "running legs fitness",
    "tulang": "human skeleton anatomy",
    "keropos": "bone fracture medical",
    "lari": "running outdoor fitness",
    "olahraga": "gym workout exercise",
    "treadmill": "treadmill running gym",
    "otak": "brain neurons science",
    "fokus": "person working focus",
    "tidur": "sleeping bedroom night",
    "stres": "stressed person working",
    "uang": "money finance cash",
    "bisnis": "business meeting office",
    "waktu": "clock time passing",
    "cahaya": "light rays beam",
    "angkasa": "outer space stars",
    "astronot": "astronaut space",
    "pesawat": "spaceship rocket launch",
    "keluarga": "happy family home",
    "anak": "child playing smiling",
    "bayi": "baby sleeping crib",
    "ibu": "mother caring child",
    "teknologi": "technology coding screen",
    "hp": "smartphone scrolling",
    "kamera": "camera filming studio",
    "makan": "healthy food eating",
    "kopi": "pouring coffee morning",
    "air": "drinking water glass",
}


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def _is_playable_video_file(file_path: Path) -> bool:
    if not file_path.exists() or file_path.stat().st_size < 15_000:
        return False
    try:
        res = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=codec_type",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(file_path),
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        return res.returncode == 0 and "video" in (res.stdout or "")
    except (OSError, subprocess.SubprocessError):
        return file_path.stat().st_size >= 50_000


def get_pixabay_api_key() -> str:
    env_key = os.getenv("PIXABAY_API_KEY", "").strip()
    if env_key:
        return env_key
    if CONFIG_FILE.exists():
        try:
            cfg = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            return str(cfg.get("pixabay_api_key") or "").strip()
        except (OSError, json.JSONDecodeError):
            pass
    return ""


def find_local_broll(keyword: str, exclude_names: set[str] | None = None) -> Path | None:
    if not LOCAL_BROLL_DIR.exists():
        return None
    excluded = exclude_names or set()
    tokens = set(_slugify(keyword).split("_"))
    best_match: Path | None = None
    best_score = 0
    for file in sorted(LOCAL_BROLL_DIR.glob("*.mp4")):
        if file.name in excluded or not _is_playable_video_file(file):
            continue
        file_tokens = set(_slugify(file.stem).split("_"))
        score = len(tokens & file_tokens)
        if score > best_score:
            best_score = score
            best_match = file
    return best_match if best_score > 0 else None


def translate_to_english_sync(keyword: str) -> str:
    """Terjemahkan kata kunci Indonesia ke istilah visual bahasa Inggris untuk Pixabay."""
    clean = re.sub(r"[^\w\s-]", "", keyword).strip().lower()
    if not clean:
        return "cinematic motion"

    if clean in ID_TO_EN_VISUAL:
        return ID_TO_EN_VISUAL[clean]

    tokens = clean.split()
    mapped = [ID_TO_EN_VISUAL.get(tok, tok) for tok in tokens]
    if mapped != tokens:
        return " ".join(mapped)

    ollama_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    try:
        tags_req = Request(f"{ollama_url}/api/tags")
        with urlopen(tags_req, timeout=1.5) as r:
            models = json.loads(r.read().decode("utf-8")).get("models", [])
        if models:
            model_name = os.getenv("OLLAMA_MODEL", "").strip() or models[0]["name"]
            payload = json.dumps(
                {
                    "model": model_name,
                    "stream": False,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "Convert the input into a 2-3 word concrete visual stock-video "
                                "search query in English (e.g. 'dilatasi' -> 'blood flow', "
                                "'keropos' -> 'human skeleton', 'keluarga' -> 'happy family'). "
                                "Reply ONLY with the English query words."
                            ),
                        },
                        {"role": "user", "content": clean},
                    ],
                }
            ).encode("utf-8")
            chat_req = Request(
                f"{ollama_url}/api/chat",
                data=payload,
                headers={"Content-Type": "application/json"},
            )
            with urlopen(chat_req, timeout=4.0) as cr:
                ans = json.loads(cr.read().decode("utf-8")).get("message", {}).get("content", "")
                ans_clean = re.sub(r"[^a-zA-Z0-9 ]", "", ans).strip()
                if ans_clean:
                    return ans_clean[:40]
    except (OSError, URLError, json.JSONDecodeError, KeyError):
        pass

    return clean


def _query_pixabay_hits(query_text: str, pixabay_key: str) -> tuple[list[dict], str | None]:
    query = urlencode(
        {
            "key": pixabay_key,
            "q": query_text,
            "video_type": "all",
            "per_page": 12,
            "safesearch": "true",
        }
    )
    req = Request(
        f"https://pixabay.com/api/videos/?{query}",
        headers={"User-Agent": "AutoClip/1.0"},
    )
    try:
        with urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data.get("hits", []), None
    except HTTPError as e:
        if e.code in (400, 401, 403):
            return [], "Pixabay API Key tidak valid atau ditolak (HTTP 400/403)."
        return [], f"Pixabay HTTP Error {e.code}"
    except (OSError, URLError, json.JSONDecodeError) as e:
        return [], f"Koneksi ke Pixabay gagal: {e}"


def _score_hit(hit: dict, query_words: set[str], orientation: str) -> tuple[int, int]:
    """Beri skor relevansi tag + kecocokan orientasi & durasi."""
    score = 0
    tags_str = str(hit.get("tags") or "").lower()
    tag_tokens = set(re.findall(r"[a-z0-9]+", tags_str))
    overlap = len(query_words & tag_tokens)
    score += overlap * 10

    dur = int(hit.get("duration") or 0)
    if dur >= 3:
        score += 4
    elif dur < 2:
        score -= 5

    videos = hit.get("videos", {})
    sample = videos.get("medium") or videos.get("large") or videos.get("small") or {}
    w = int(sample.get("width") or 0)
    h = int(sample.get("height") or 0)

    if orientation == "portrait":
        if h > w:
            score += 8
        elif w > h:
            score -= 3
    elif orientation == "landscape":
        if w >= h:
            score += 8
        else:
            score -= 3

    hit_id = int(hit.get("id") or 0)
    return score, hit_id


def _download_from_pixabay_sync(
    keyword: str,
    pixabay_key: str,
    dest_file: Path,
    orientation: str = "portrait",
    slot_index: int = 0,
    exclude_urls: set[str] | None = None,
) -> tuple[bool, str]:
    en_query = translate_to_english_sync(keyword)
    excluded = exclude_urls or set()

    candidates = [en_query]
    parts = en_query.split()
    if len(parts) > 1:
        candidates.append(" ".join(parts[:2]))
        candidates.append(parts[0])
    candidates.extend([
        "cinematic lifestyle" if orientation == "portrait" else "cinematic landscape",
        "abstract dark motion",
    ])

    hits: list[dict] = []
    seen_q: set[str] = set()
    used_query = en_query
    for q in candidates:
        q_clean = q.strip()
        if not q_clean or q_clean in seen_q:
            continue
        seen_q.add(q_clean)
        found, err = _query_pixabay_hits(q_clean, pixabay_key)
        if err:
            return False, err
        if found:
            hits = found
            used_query = q_clean
            break

    if not hits:
        return False, f"0 hasil di Pixabay untuk '{keyword}' ({en_query})."

    q_words = set(re.findall(r"[a-z0-9]+", used_query.lower()))
    ranked = sorted(
        hits,
        key=lambda h: _score_hit(h, q_words, orientation),
        reverse=True,
    )

    pool = ranked[: min(5, len(ranked))]
    chosen_hit = pool[slot_index % len(pool)]
    for offset in range(len(pool)):
        cand = pool[(slot_index + offset) % len(pool)]
        v_map = cand.get("videos", {})
        c_media = v_map.get("medium") or v_map.get("large") or v_map.get("small") or {}
        if c_media.get("url") and c_media.get("url") not in excluded:
            chosen_hit = cand
            break

    videos = chosen_hit.get("videos", {})
    chosen = (
        videos.get("medium")
        or videos.get("large")
        or videos.get("small")
        or {}
    )
    video_url = chosen.get("url")
    if not video_url:
        return False, "Stream MP4 tidak tersedia pada hasil Pixabay."

    tmp_file = dest_file.with_suffix(".part.mp4")
    try:
        dl_req = Request(video_url, headers={"User-Agent": "AutoClip/1.0"})
        with urlopen(dl_req, timeout=60) as dl_resp:
            tmp_file.write_bytes(dl_resp.read())
        if not _is_playable_video_file(tmp_file):
            tmp_file.unlink(missing_ok=True)
            return False, "File B-roll terunduh tidak valid atau korup."
        tmp_file.replace(dest_file)
        return True, "ok"
    except (OSError, URLError) as e:
        tmp_file.unlink(missing_ok=True)
        return False, f"Gagal mengunduh file B-roll: {e}"


async def resolve_broll_with_status(
    keyword: str,
    orientation: str = "portrait",
    api_base_url: str = "",
    slot_index: int = 0,
    exclude_urls: set[str] | None = None,
) -> tuple[str | None, str]:
    """Mengembalikan (source_url, pesan_status)."""
    excluded = exclude_urls or set()
    local_hit = find_local_broll(keyword)
    if local_hit:
        local_url = f"{api_base_url}/api/media/local-broll/{local_hit.name}"
        if local_url not in excluded:
            return local_url, "local"

    CACHE_BROLL_DIR.mkdir(parents=True, exist_ok=True)
    slug = _slugify(keyword)[:36] or "clip"
    digest = hashlib.md5(f"{keyword.lower()}|{orientation}|{slot_index}".encode("utf-8")).hexdigest()[:6]
    cached_file = CACHE_BROLL_DIR / f"{slug}_{digest}.mp4"
    if _is_playable_video_file(cached_file):
        cached_url = f"{api_base_url}/api/media/cache-broll/{cached_file.name}"
        if cached_url not in excluded:
            return cached_url, "cache"

    pixabay_key = get_pixabay_api_key()
    if not pixabay_key:
        return None, "Pixabay API Key belum tersimpan. Masukkan key di tab Layout lalu klik Save."

    ok, msg = await asyncio.to_thread(
        _download_from_pixabay_sync,
        keyword,
        pixabay_key,
        cached_file,
        orientation,
        slot_index,
        excluded,
    )
    if ok:
        return f"{api_base_url}/api/media/cache-broll/{cached_file.name}", "pixabay"
    return None, msg


async def resolve_broll(
    keyword: str,
    orientation: str = "portrait",
    api_base_url: str = "",
    slot_index: int = 0,
    exclude_urls: set[str] | None = None,
) -> str | None:
    url, _ = await resolve_broll_with_status(
        keyword, orientation, api_base_url, slot_index, exclude_urls
    )
    return url
