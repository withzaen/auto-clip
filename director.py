import json
import os
import re

import httpx

from broll_resolver import resolve_broll, translate_to_english_sync

DEFAULT_OLLAMA_MODEL = "qwen3:8b"

DIRECTOR_SYSTEM_PROMPT = """
Anda adalah Editorial Podcast Kinetic Director untuk video vertikal 1080x1920 (30fps) berbahasa Indonesia.
Diberikan daftar kata ber-timestamp dari sebuah klip video, hasilkan JSON dengan aturan ketat:
1. "words": Klasifikasikan setiap item ke tier:
   - "connector": kata pengantar / penghubung (yang, dan, di, ke, itu, ini, untuk, dengan, adalah, pada, jadi, kalau, tapi, karena, kita, saya, dll).
   - "hero": kata kunci utama / istilah penting.
   - "bold_caps": angka penting atau kata penegas singkat.
   - Set "accent": true HANYA pada 1-2 kata paling krusial per frasa (maksimal setiap 3-4 kata), jangan berlebihan.
2. "broll_cues": Sisipkan B-roll FULLSCREEN mengikuti pergantian gagasan (jeda antar segmen 2.5 - 3.6 detik / 75 - 110 frames, durasi B-roll 2.2 - 3.0 detik).
   - Gunakan "keyword" bahasa Inggris 2-3 kata yang relevan dengan konteks kalimat.
   - Pilih "effect" dari tiga variasi:
     * "dark_cinematic": adegan atmosferik/tenang
     * "halftone_mono": hook atau penekanan masalah kontras tinggi
     * "warm_duotone": ilustrasi konsep/solusi bernuansa hangat
   - Selalu gunakan "layout": "fullscreen".
3. "white_frame_cutaways": Tandai 1-2 momen refleksi atau kesimpulan penting (durasi TEPAT 1.2 detik / 36 frames, tidak tumpang tindih dengan B-roll).
4. "camera_zooms": Tandai 2-3 momen penekanan kalimat (durasi 1.8 - 2.4 detik) dengan "scale": 1.06.
5. Jangan buat lower_thirds ("lower_thirds": []).
Kembalikan HANYA valid JSON tanpa blok markdown.
"""

DEFAULT_GLOBAL_STYLE = {
    "warm_grading": True,
    "warm_intensity": 0.12,
    "vignette": True,
    "vignette_strength": 0.34,
    "serif_font": "Playfair Display",
    "sans_font": "Plus Jakarta Sans",
    "canvas_bg": "#F7F7F5",
    "accent_color": "#F29F38",
}

STOPWORDS = {
    "yang", "dan", "di", "ke", "dari", "ini", "itu", "untuk", "dengan",
    "adalah", "pada", "juga", "saya", "aku", "kamu", "kita", "mereka",
    "nya", "kan", "ya", "jadi", "kalau", "tapi", "atau", "aja", "sih",
    "loh", "kok", "bisa", "mau", "akan", "bikin", "pakai", "punya",
    "butuh", "arti", "artinya", "dalam", "oleh", "sebagai", "bagi",
}

BROLL_EFFECT_CYCLE = ["halftone_mono", "dark_cinematic", "warm_duotone"]

PHRASE_TOPICS = [
    (("dilatasi", "waktu"), "time dilation clock"),
    (("kecepatan", "cahaya"), "light speed beam"),
    (("luar", "angkasa"), "outer space stars"),
    (("astronot",), "astronaut spacewalk"),
    (("cahaya",), "light rays beam"),
    (("waktu",), "hourglass time"),
    (("otak",), "brain neurons"),
    (("tidur",), "sleeping bedroom night"),
    (("uang",), "money finance"),
    (("bisnis",), "business strategy"),
    (("kerja",), "office workspace"),
    (("keluarga",), "happy family home"),
    (("anak",), "child playing"),
]


async def _detect_ollama_model(client: httpx.AsyncClient, base_url: str) -> str:
    env_model = os.getenv("OLLAMA_MODEL", "").strip()
    if env_model:
        return env_model
    try:
        resp = await client.get(f"{base_url}/api/tags", timeout=3.0)
        if resp.status_code == 200:
            models = resp.json().get("models", [])
            names = [m.get("name", "") for m in models if m.get("name")]
            for target in (DEFAULT_OLLAMA_MODEL, "qwen3:8b-instruct", "qwen3:8b-q4_K_M"):
                if target in names:
                    return target
            for name in names:
                if name.startswith("qwen3:8b"):
                    return name
    except httpx.HTTPError:
        pass
    return DEFAULT_OLLAMA_MODEL


def _strip_think_and_fences(raw_text: str) -> str:
    cleaned = re.sub(r"<think>.*?</think>", "", raw_text or "", flags=re.DOTALL).strip()
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()
    return cleaned


def _repair_truncated_json(text: str) -> str:
    """Menambal trailing comma, kutip menggantung, dan kurung yang terpotong di akhir JSON."""
    s = text.strip()
    if not s:
        return s

    # Potong bagian string/elemen terakhir yang terputus di tengah jika json.loads gagal
    s = re.sub(r",\s*([}\]])", r"\1", s)

    # Jika ada tanda kutip ganda yang tidak berpasangan, tutup string terakhir
    in_string = False
    escape = False
    for ch in s:
        if escape:
            escape = False
            continue
        if ch == "\\":
            escape = True
            continue
        if ch == '"':
            in_string = not in_string
    if in_string:
        s += '"'

    s = re.sub(r",\s*$", "", s)

    # Tutup array/objek yang masih terbuka sesuai urutan stack
    stack: list[str] = []
    in_string = False
    escape = False
    for ch in s:
        if escape:
            escape = False
            continue
        if ch == "\\":
            escape = True
            continue
        if ch == '"':
            in_string = not in_string
            continue
        if in_string:
            continue
        if ch == "{":
            stack.append("}")
        elif ch == "[":
            stack.append("]")
        elif ch in ("}", "]") and stack and stack[-1] == ch:
            stack.pop()

    if stack:
        s += "".join(reversed(stack))

    s = re.sub(r",\s*([}\]])", r"\1", s)
    return s


def _safe_parse_edl_json(raw_text: str) -> dict | None:
    cleaned = _strip_think_and_fences(raw_text)
    start = cleaned.find("{")
    if start == -1:
        return None
    end = cleaned.rfind("}")
    candidate = cleaned[start : end + 1] if (end != -1 and end > start) else cleaned[start:]

    for attempt_str in (candidate, _repair_truncated_json(candidate)):
        try:
            data = json.loads(attempt_str)
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            continue
    return None


def _clean_token(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9\s-]", "", text or "").strip()


def _is_pure_number(token: str) -> bool:
    return bool(re.fullmatch(r"\d+(?:[.,]\d+)?%?", token))


def _extract_contextual_query(
    rel_words: list[dict], center_idx: int, used_queries: set[str]
) -> str:
    start_i = max(0, center_idx - 7)
    end_i = min(len(rel_words), center_idx + 8)
    window_text = " ".join(w["text"] for w in rel_words[start_i:end_i]).lower()
    tokens = set(re.findall(r"[a-z0-9]+", window_text))

    for req_words, query in PHRASE_TOPICS:
        if all(w in tokens for w in req_words) and query.lower() not in used_queries:
            return query

    content_tokens: list[str] = []
    for w in rel_words[start_i:end_i]:
        cleaned = _clean_token(w["text"]).lower()
        if cleaned and not _is_pure_number(cleaned) and len(cleaned) >= 4 and cleaned not in STOPWORDS:
            content_tokens.append(cleaned)

    seed = " ".join(content_tokens[:2]).strip()
    if not seed:
        return "cinematic atmosphere"

    translated = re.sub(r"[^a-zA-Z0-9\s]", "", translate_to_english_sync(seed)).strip()
    parts = [p for p in translated.split() if len(p) >= 2 and not _is_pure_number(p)]
    query = " ".join(parts[:2]) if parts else "cinematic atmosphere"

    if query.lower() in used_queries:
        for sfx in ("scene", "detail", "motion", "view"):
            candidate = f"{parts[0] if parts else 'scene'} {sfx}".strip()
            if candidate.lower() not in used_queries:
                return candidate
    return query


def _build_heuristic_director(rel_words: list[dict], duration: float) -> dict:
    hero_candidates: list[tuple[int, dict]] = []
    for idx, w in enumerate(rel_words):
        clean = _clean_token(w["text"])
        lower = clean.lower()
        is_number = _is_pure_number(clean) or any(ch.isdigit() for ch in clean)
        is_emphatic = clean.isupper() and len(clean) >= 3
        is_keyword = len(clean) >= 5 and lower not in STOPWORDS

        if is_number or is_emphatic:
            w["tier"] = "bold_caps"
            hero_candidates.append((idx, w))
        elif is_keyword:
            w["tier"] = "hero"
            hero_candidates.append((idx, w))
        else:
            w["tier"] = "connector"
        w["accent"] = False

    chunk_size = 3
    for start in range(0, len(rel_words), chunk_size):
        chunk = rel_words[start : start + chunk_size]
        priority = [w for w in chunk if w["tier"] in ("bold_caps", "hero")]
        if priority:
            priority[0]["accent"] = True
            if len(priority) >= 3:
                priority[-1]["accent"] = True

    broll_cues: list[dict] = []
    used_queries: set[str] = set()
    next_broll_t = 2.8

    for idx, hw in hero_candidates:
        start_t = float(hw["a"])
        if start_t >= next_broll_t and start_t + 2.2 <= duration:
            cue_idx = len(broll_cues)
            cue_dur = round(min(2.8, max(2.2, duration - start_t)), 2)
            kw = _extract_contextual_query(rel_words, idx, used_queries)
            used_queries.add(kw.lower())
            broll_cues.append(
                {
                    "id": f"br_auto_{cue_idx + 1}",
                    "start": round(start_t, 2),
                    "end": round(min(duration, start_t + cue_dur), 2),
                    "keyword": kw,
                    "layout": "fullscreen",
                    "effect": BROLL_EFFECT_CYCLE[cue_idx % len(BROLL_EFFECT_CYCLE)],
                    "motion_dir": "out" if cue_idx % 2 == 1 else "in",
                }
            )
            next_broll_t = start_t + cue_dur + (2.7 + (cue_idx % 3) * 0.4)

    white_frame_cutaways: list[dict] = []
    if duration >= 10.0:
        candidate_times = [round(duration * 0.42, 2)]
        if duration >= 22.0:
            candidate_times.append(round(duration * 0.80, 2))

        for idx, ct in enumerate(candidate_times):
            end_ct = round(ct + 1.2, 2)
            if end_ct > duration - 0.5:
                continue
            overlaps_broll = any(
                not (end_ct + 0.3 <= c["start"] or ct - 0.3 >= c["end"])
                for c in broll_cues
            )
            if not overlaps_broll:
                white_frame_cutaways.append(
                    {
                        "id": f"wf_{idx + 1}",
                        "start": ct,
                        "end": end_ct,
                    }
                )

    camera_zooms: list[dict] = []
    next_zoom_t = 1.2
    for _, hw in hero_candidates:
        if len(camera_zooms) >= 3:
            break
        start_t = float(hw["a"])
        end_t = round(min(duration, start_t + 2.2), 2)
        overlaps_broll = any(
            not (end_t <= c["start"] or start_t >= c["end"]) for c in broll_cues
        )
        overlaps_wf = any(
            not (end_t <= wf["start"] or start_t >= wf["end"])
            for wf in white_frame_cutaways
        )
        if hw.get("accent") and not overlaps_broll and not overlaps_wf and start_t >= next_zoom_t:
            camera_zooms.append(
                {
                    "id": f"zm_auto_{len(camera_zooms) + 1}",
                    "start": round(start_t, 2),
                    "end": end_t,
                    "scale": 1.06,
                }
            )
            next_zoom_t = end_t + 2.8

    return {
        "words": rel_words,
        "lower_thirds": [],
        "broll_cues": broll_cues,
        "white_frame_cutaways": white_frame_cutaways,
        "camera_zooms": camera_zooms,
        "frame_effects": [],
    }


def _normalize_parsed_director(parsed: dict, duration: float) -> dict | None:
    if not isinstance(parsed.get("words"), list) or not parsed["words"]:
        return None

    clean_brolls = []
    seen_kw: set[str] = set()
    for idx, c in enumerate(parsed.get("broll_cues", [])):
        kw = _clean_token(str(c.get("keyword", "")))
        if not kw or kw.lower() in seen_kw:
            continue
        seen_kw.add(kw.lower())
        eff = c.get("effect")
        if eff not in BROLL_EFFECT_CYCLE:
            eff = BROLL_EFFECT_CYCLE[idx % len(BROLL_EFFECT_CYCLE)]
        c["keyword"] = kw
        c["layout"] = "fullscreen"
        c["effect"] = eff
        c.setdefault("motion_dir", "out" if idx % 2 == 1 else "in")
        clean_brolls.append(c)

    clean_wf = []
    for idx, wf in enumerate(parsed.get("white_frame_cutaways", [])[:2]):
        st = float(wf.get("start", 0))
        if 2.0 <= st <= duration - 1.5:
            clean_wf.append(
                {
                    "id": wf.get("id", f"wf_{idx + 1}"),
                    "start": round(st, 2),
                    "end": round(st + 1.2, 2),
                }
            )

    return {
        "words": parsed["words"],
        "lower_thirds": [],
        "broll_cues": clean_brolls,
        "white_frame_cutaways": clean_wf,
        "camera_zooms": parsed.get("camera_zooms", []),
        "frame_effects": [],
    }


async def _request_edl_chunk(
    client: httpx.AsyncClient,
    ollama_url: str,
    model_name: str,
    chunk_words: list[dict],
    duration: float,
    no_thinking: bool,
) -> dict | None:
    max_attempts = 2
    for attempt in range(1, max_attempts + 1):
        try:
            extra_rule = (
                "\nPENTING: Pastikan semua koma (,) dan tanda kurung ({, }, [, ]) valid dan tidak terpotong."
                if attempt == 1
                else "\nPERBAIKAN STRICT JSON: Output HARUS valid JSON murni dengan sintaks koma dan tanda kutip yang tepat."
            )
            payload = {
                "model": model_name,
                "format": "json",
                "stream": False,
                "think": not no_thinking,
                "options": {
                    "temperature": 0.1,
                    "num_predict": 8192,
                },
                "messages": [
                    {
                        "role": "system",
                        "content": DIRECTOR_SYSTEM_PROMPT + extra_rule,
                    },
                    {
                        "role": "user",
                        "content": json.dumps(
                            {"duration": duration, "words": chunk_words},
                            ensure_ascii=False,
                        ),
                    },
                ],
            }
            resp = await client.post(f"{ollama_url}/api/chat", json=payload)
            if resp.status_code != 200:
                raise ValueError(f"Ollama HTTP {resp.status_code}")

            raw_content = resp.json().get("message", {}).get("content", "")
            parsed = _safe_parse_edl_json(raw_content)
            if not parsed:
                raise json.JSONDecodeError(
                    "Invalid EDL JSON structure", raw_content or "", 0
                )

            normalized = _normalize_parsed_director(parsed, duration)
            if not normalized:
                raise ValueError("Missing or empty 'words' in EDL JSON")

            return normalized
        except (httpx.HTTPError, json.JSONDecodeError, KeyError, ValueError) as exc:
            print(
                f"[EDL] Generation attempt {attempt}/{max_attempts} failed: {exc}"
            )
    return None


async def generate_director_plan(
    words: list[dict],
    clip_start: float,
    clip_end: float,
    canvas: str = "9:16",
    api_base_url: str = "",
) -> dict:
    duration = max(1.0, round(clip_end - clip_start, 2))
    rel_words = [
        {
            "i": w.get("i", idx),
            "text": w["text"],
            "a": round(max(0.0, float(w["a"]) - clip_start), 3),
            "b": round(max(0.0, float(w["b"]) - clip_start), 3),
            "tier": "connector",
            "accent": False,
        }
        for idx, w in enumerate(words)
        if not w.get("cut")
    ]

    ollama_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    no_thinking = os.getenv("OLLAMA_NO_THINKING", "true").lower() in ("1", "true", "yes")
    chunk_size = int(os.getenv("EDL_WORD_CHUNK_SIZE", "90"))
    director_data: dict | None = None

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            model_name = await _detect_ollama_model(client, ollama_url)

            if len(rel_words) <= chunk_size:
                director_data = await _request_edl_chunk(
                    client, ollama_url, model_name, rel_words, duration, no_thinking
                )
            else:
                merged_words: list[dict] = []
                merged_brolls: list[dict] = []
                merged_wf: list[dict] = []
                merged_zooms: list[dict] = []
                seen_kw: set[str] = set()
                chunk_ok = 0

                for start_i in range(0, len(rel_words), chunk_size):
                    sub_words = rel_words[start_i : start_i + chunk_size]
                    part = await _request_edl_chunk(
                        client, ollama_url, model_name, sub_words, duration, no_thinking
                    )
                    if part:
                        chunk_ok += 1
                        merged_words.extend(part.get("words", []))
                        for c in part.get("broll_cues", []):
                            kw = str(c.get("keyword", "")).strip()
                            if kw and kw.lower() not in seen_kw:
                                seen_kw.add(kw.lower())
                                merged_brolls.append(c)
                        for wf in part.get("white_frame_cutaways", []):
                            if len(merged_wf) < 2:
                                merged_wf.append(wf)
                        for zm in part.get("camera_zooms", []):
                            if len(merged_zooms) < 3:
                                merged_zooms.append(zm)
                    else:
                        fallback_part = _build_heuristic_director(sub_words, duration)
                        merged_words.extend(fallback_part["words"])

                if chunk_ok > 0 and merged_words:
                    director_data = {
                        "words": merged_words,
                        "lower_thirds": [],
                        "broll_cues": merged_brolls,
                        "white_frame_cutaways": merged_wf,
                        "camera_zooms": merged_zooms,
                        "frame_effects": [],
                    }
    except httpx.HTTPError as exc:
        print(f"[EDL] Ollama client error: {exc}")
        director_data = None

    if not director_data:
        director_data = _build_heuristic_director(rel_words, duration)

    orientation = "landscape" if canvas == "16:9" else "portrait"
    used_urls: set[str] = set()

    for idx, cue in enumerate(director_data["broll_cues"]):
        cue.setdefault("id", f"br_{idx + 1}")
        cue["layout"] = "fullscreen"
        cue.setdefault("effect", BROLL_EFFECT_CYCLE[idx % len(BROLL_EFFECT_CYCLE)])
        cue.setdefault("motion_dir", "out" if idx % 2 == 1 else "in")
        kw = cue.get("keyword", "").strip()
        if kw and not cue.get("source_url"):
            resolved = await resolve_broll(
                kw,
                orientation=orientation,
                api_base_url=api_base_url,
                slot_index=idx,
                exclude_urls=used_urls,
            )
            if resolved:
                used_urls.add(resolved)
            cue["source_url"] = resolved

    dimensions = {
        "9:16": (1080, 1920),
        "4:5": (1080, 1350),
        "1:1": (1080, 1080),
        "16:9": (1920, 1080),
    }
    width, height = dimensions.get(canvas, (1080, 1920))

    return {
        "fps": 30,
        "width": width,
        "height": height,
        "total": duration,
        "global_style": DEFAULT_GLOBAL_STYLE.copy(),
        **director_data,
    }
