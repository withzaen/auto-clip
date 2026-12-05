import argparse
import json
import re
import sys
from pathlib import Path

import requests

MODEL = 'qwen3.5:4b'
OLLAMA_CHAT_URL = 'http://localhost:11434/api/chat'
DEFAULT_MIN_DUR = 25.0
DEFAULT_MAX_DUR = 60.0
DEFAULT_SOFT_MAX_DUR = 95.0
DEFAULT_STRIDE = 20.0
DEFAULT_MIN_SCORE = 7.0
DEFAULT_TOP_N = 5
DEFAULT_PERSONA = 'podcast'
DEFAULT_WEIGHTS = {
    'hook': 0.35,
    'mandiri': 0.20,
    'emosi': 0.20,
    'payoff': 0.25,
}

PERSONA_GUIDANCE = {
    'podcast': (
        'Konteks konten: Podcast/obrolan 2 orang berbahasa Indonesia. '
        'Prioritaskan pembuka tajam, dinamika antar-pembicara, insight tak terduga, dan punchline kuat.'
    ),
    'edukasi': (
        'Konteks konten: Edukasi, tutorial, dan tips praktis. '
        'Prioritaskan masalah spesifik di awal, langkah/solusi yang jelas, mudah dipraktikkan, dan kesimpulan padat.'
    ),
    'cerita': (
        'Konteks konten: Storytelling, pengalaman pribadi, atau kisah dramatis/lucu. '
        'Prioritaskan ketegangan konflik di awal, alur cerita yang mengalir utuh, dan klimaks/plot twist di akhir.'
    ),
    'debat': (
        'Konteks konten: Diskusi panas, perbedaan pendapat, atau opini kontroversial. '
        'Prioritaskan pernyataan menantang/kontradiktif di kalimat pertama, argumen tajam, dan ketegangan emosional.'
    ),
    'affiliate': (
        'Konteks konten: Review produk, rekomendasi keluarga/ibu muda, atau solusi masalah sehari-hari. '
        'Prioritaskan pain-point nyata di 3 detik pertama, demonstrasi manfaat produk, bukti/pengalaman jujur, dan alasan kuat untuk membeli.'
    ),
}

PROMPT_TEMPLATE = '''Kamu adalah editor senior klip pendek TikTok/Reels/Shorts berbahasa Indonesia.
{persona_instruction}

Evaluasi bagian [TRANSKRIP UTAMA] secara ketat dan objektif. Gunakan [KONTEKS SEBELUM] hanya untuk menilai apakah kalimat pembuka [TRANSKRIP UTAMA] masih menggantung pada kalimat sebelumnya atau sudah cukup kuat berdiri sendiri.

Kriteria penilaian (skala 1-10):
1. hook (1-10): Apakah 1-2 kalimat pertama [TRANSKRIP UTAMA] langsung memancing perhatian (pertanyaan tajam, bantahan, pain-point, atau fakta mengejutkan)? Pembuka datar/basa-basi beri skor <= 5.
2. standalone (1-10): Apakah [TRANSKRIP UTAMA] utuh dipahami penonton baru tanpa harus menonton [KONTEKS SEBELUM]?
3. emotion (1-10): Apakah ada emosi, humor, empati, konflik, atau energi penyampaian yang kuat?
4. payoff (1-10): Apakah ada kesimpulan, solusi, insight, atau punchline yang memuaskan di akhir?

Berikan juga metadata siap posting:
- title: judul hook singkat & menarik dalam bahasa Indonesia (maksimal 8 kata)
- reason: alasan singkat (1 kalimat) kelayakan klip ini
- hook_quote: salin frasa/kalimat pembuka terkuat dari [TRANSKRIP UTAMA]
- social_caption: caption pendek yang memancing komentar/interaksi untuk TikTok/Reels (1-2 kalimat)
- hashtags: 5 hashtag relevan berbahasa Indonesia (format array string, misal ["#podcastindo", "#tips"])

Jawab HANYA dengan JSON valid:
{{"hook": 0, "standalone": 0, "emotion": 0, "payoff": 0, "title": "", "reason": "", "hook_quote": "", "social_caption": "", "hashtags": []}}

[KONTEKS SEBELUM]:
{prev_context}

[TRANSKRIP UTAMA]:
{main_text}
'''

EDL_PROMPT_TEMPLATE = '''Kamu adalah Motion-Graphic & Retention Video Editor profesional untuk video pendek (TikTok/Reels/Shorts).
Ubah daftar segmen transkrip berikut menjadi JSON Edit Decision List (EDL) bergaya high-retention kinetic typography (kombinasi font Sans-Serif putih + Serif Italic gradien emas, lower-third mention, filter sinematik, dan B-roll cutaway Pexels).

Aturan wajib:
1. Timestamp setiap cue pada "cues" HARUS relatif terhadap awal klip (mulai dari 0.0 detik, hasil pengurangan terhadap clip_start = {clip_start}).
2. Pecah kalimat menjadi frasa pendek (3-6 kata per cue) agar dinamis di layar vertikal.
3. Pada setiap cue, isi array "words":
   - Tandai 1-2 kata kunci/angka/istilah paling berdampak dengan "style": "gold_serif" (atau "gold_serif_caps" jika penekanan sangat kuat).
   - Kata penghubung biasa gunakan "style": "normal".
4. Tentukan "filter" pada tiap cue:
   - "warm_cinematic" untuk mayoritas segmen talking-head hangat.
   - "halftone_bw" khusus untuk momen fakta mengejutkan, statistik, peringatan, atau penekanan dramatis.
5. Tentukan "broll_query" (2-4 kata spesifik dalam BAHASA INGGRIS untuk pencarian video stok Pexels, misal "tired mother holding baby", "person scrolling smartphone night") hanya pada 25-40% cue yang sangat terbantu ilustrasi visual. Isi null jika talking-head lebih kuat.
6. Tentukan "broll_frame": "full" untuk cutaway layar penuh, atau "polaroid" untuk sisipan bingkai foto/video bergaya polaroid.
7. Jika dalam transkrip ada penyebutan/perkenalan nama tokoh, pakar, atau brand tertentu, isi array "mentions" dengan timestamp relatif klip (durasi tampil ~2.0 detik). Jika tidak ada, isi array kosong [].

Jawab HANYA dengan JSON valid sesuai skema persis berikut:
{{
  "cues": [
    {{
      "start": 0.0,
      "end": 2.4,
      "filter": "warm_cinematic",
      "broll_query": null,
      "broll_frame": "full",
      "words": [
        {{"text": "Contoh kata", "style": "normal"}},
        {{"text": "KUNCI", "style": "gold_serif"}}
      ]
    }}
  ],
  "mentions": [
    {{
      "start": 1.0,
      "end": 3.0,
      "name": "Nama Tokoh",
      "role": "Peran atau Kredensial Singkat"
    }}
  ]
}}

[JUDUL & KONTEKS KLIP]:
{clip_title} - {clip_reason}

[SEGMEN TRANSKRIP KLIP]:
{clip_segments_json}
'''


def parse_args():
    parser = argparse.ArgumentParser(description='Find highlight moments and generate motion EDL from transcript')
    parser.add_argument('video', help='Path to source video')
    parser.add_argument('--min-dur', type=float, default=DEFAULT_MIN_DUR)
    parser.add_argument('--max-dur', type=float, default=DEFAULT_MAX_DUR)
    parser.add_argument('--soft-max-dur', type=float, default=DEFAULT_SOFT_MAX_DUR)
    parser.add_argument('--stride', type=float, default=DEFAULT_STRIDE)
    parser.add_argument('--min-score', type=float, default=DEFAULT_MIN_SCORE)
    parser.add_argument('--override-count', type=int, default=0)
    parser.add_argument('--top-n', type=int, default=DEFAULT_TOP_N)
    parser.add_argument('--persona', type=str, default=DEFAULT_PERSONA)
    parser.add_argument('--weights', type=str, default='')
    parser.add_argument('--skip-edl', action='store_true', help='Skip generating motion-graphic EDL JSON')
    return parser.parse_args()


def normalize_weights(raw):
    merged = {**DEFAULT_WEIGHTS, **(raw or {})}
    cleaned = {
        k: max(0.0, float(merged.get(k, 0.0)))
        for k in ('hook', 'mandiri', 'emosi', 'payoff')
    }
    total = sum(cleaned.values())
    if total <= 0:
        return dict(DEFAULT_WEIGHTS)
    return {k: v / total for k, v in cleaned.items()}


def effective_stride(segments, base_stride: float) -> float:
    if not segments:
        return base_stride
    duration = max(0.0, float(segments[-1].get('end', 0.0)) - float(segments[0].get('start', 0.0)))
    if duration >= 3600:
        return max(base_stride, 35.0)
    if duration >= 1800:
        return max(base_stride, 25.0)
    return base_stride


def _ends_sentence(text: str) -> bool:
    t = (text or '').strip()
    return bool(t) and t[-1] in '.!?'


def build_candidates(segments, min_dur, max_dur, soft_max_dur, stride):
    if not segments:
        return []
    candidates = []
    last_start = -9999.0
    n_seg = len(segments)

    for i, s in enumerate(segments):
        s_start = float(s['start'])
        if s_start - last_start < stride:
            continue

        j = i
        best_j = None
        while j < n_seg:
            dur = float(segments[j]['end']) - s_start
            if dur > soft_max_dur:
                break
            if dur >= min_dur:
                if best_j is None:
                    best_j = j
                if _ends_sentence(segments[j].get('text', '')) and dur <= max_dur:
                    best_j = j
                    break
                if dur > max_dur and _ends_sentence(segments[j].get('text', '')):
                    best_j = j
                    break
            j += 1

        if best_j is None:
            continue

        s_end = float(segments[best_j]['end'])
        dur = s_end - s_start
        if dur < min_dur or dur > soft_max_dur:
            continue

        text = ' '.join(x['text'].strip() for x in segments[i:best_j + 1] if x.get('text', '').strip())
        if not text:
            continue

        prev_start_idx = max(0, i - 2)
        prev_context = ' '.join(
            x['text'].strip() for x in segments[prev_start_idx:i] if x.get('text', '').strip()
        ) or '(Awal video)'

        candidates.append({
            'start': round(s_start, 3),
            'end': round(s_end, 3),
            'duration': round(dur, 1),
            'text': text,
            'prev_context': prev_context,
        })
        last_start = s_start

    return candidates


def _extract_json_object(raw_text: str) -> dict:
    cleaned = (raw_text or '').strip()
    if cleaned.startswith('```'):
        cleaned = re.sub(r'^```(?:json)?\s*|\s*```$', '', cleaned, flags=re.IGNORECASE | re.DOTALL).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r'\{.*\}', cleaned, flags=re.DOTALL)
        if not m:
            raise
        return json.loads(m.group(0))


def score_candidate(session: requests.Session, candidate: dict, weights: dict[str, float], persona: str):
    key_map = {
        'hook': 'hook',
        'mandiri': 'standalone',
        'emosi': 'emotion',
        'payoff': 'payoff',
    }
    persona_instruction = PERSONA_GUIDANCE.get(persona, PERSONA_GUIDANCE[DEFAULT_PERSONA])
    prompt_text = PROMPT_TEMPLATE.format(
        persona_instruction=persona_instruction,
        prev_context=candidate.get('prev_context', '(Awal video)')[:500],
        main_text=candidate['text'][:3000],
    )
    payload = {
        'model': MODEL,
        'messages': [{'role': 'user', 'content': prompt_text}],
        'stream': False,
        'think': False,
        'format': 'json',
        'keep_alive': '10m',
        'options': {'temperature': 0, 'num_ctx': 2560},
    }
    for _ in range(3):
        try:
            r = session.post(OLLAMA_CHAT_URL, json=payload, timeout=180)
            r.raise_for_status()
            data = _extract_json_object(r.json()['message']['content'])
            scores = {
                llm_key: max(1.0, min(10.0, float(data.get(llm_key, 1))))
                for llm_key in key_map.values()
            }
            weighted_score = sum(
                scores[llm_key] * weights[w_key]
                for w_key, llm_key in key_map.items()
            )
            raw_tags = data.get('hashtags') or []
            if isinstance(raw_tags, str):
                raw_tags = [t.strip() for t in raw_tags.split() if t.strip()]
            hashtags = [t if t.startswith('#') else f'#{t}' for t in raw_tags if str(t).strip()][:8]

            return {
                'score': weighted_score,
                'title': str(data.get('title', '')).strip(),
                'reason': str(data.get('reason', '')).strip(),
                'hook_quote': str(data.get('hook_quote', '')).strip(),
                'social_caption': str(data.get('social_caption', '')).strip(),
                'hashtags': hashtags,
                'breakdown': scores,
            }
        except Exception as e:
            print('  scoring failed, retrying:', e, flush=True)
    return None


def _slice_clip_segments(segments: list[dict], clip_start: float, clip_end: float) -> list[dict]:
    sliced = []
    for seg in segments:
        s0 = float(seg.get('start', 0.0))
        s1 = float(seg.get('end', 0.0))
        if s1 <= clip_start or s0 >= clip_end:
            continue

        rel_start = round(max(0.0, s0 - clip_start), 3)
        rel_end = round(max(rel_start + 0.1, min(clip_end, s1) - clip_start), 3)
        item = {
            'start': rel_start,
            'end': rel_end,
            'text': str(seg.get('text', '')).strip(),
        }
        if isinstance(seg.get('words'), list):
            rel_words = []
            for w in seg['words']:
                ws = float(w.get('start', s0))
                we = float(w.get('end', s1))
                if we <= clip_start or ws >= clip_end:
                    continue
                rel_words.append({
                    'word': str(w.get('word', '')).strip(),
                    'start': round(max(0.0, ws - clip_start), 3),
                    'end': round(max(0.0, min(clip_end, we) - clip_start), 3),
                })
            if rel_words:
                item['words'] = rel_words
        sliced.append(item)
    return sliced


def _build_fallback_edl(clip_segments: list[dict]) -> dict:
    cues = []
    for seg in clip_segments:
        raw_words = [w for w in seg['text'].split() if w]
        if not raw_words:
            continue
        longest_idx = max(range(len(raw_words)), key=lambda idx: len(re.sub(r'\W+', '', raw_words[idx])))
        words = [
            {
                'text': w,
                'style': 'gold_serif' if idx == longest_idx and len(w) >= 4 else 'normal',
            }
            for idx, w in enumerate(raw_words)
        ]
        cues.append({
            'start': seg['start'],
            'end': seg['end'],
            'filter': 'warm_cinematic',
            'broll_query': None,
            'broll_frame': 'full',
            'words': words,
        })
    return {'cues': cues, 'mentions': []}


def _sanitize_edl(raw_edl: dict, clip_duration: float, fallback_segments: list[dict]) -> dict:
    valid_styles = {'normal', 'gold_serif', 'gold_serif_caps'}
    valid_filters = {'warm_cinematic', 'halftone_bw'}
    valid_frames = {'full', 'polaroid'}

    cues_out = []
    for cue in raw_edl.get('cues') or []:
        if not isinstance(cue, dict):
            continue
        c_start = max(0.0, min(clip_duration, float(cue.get('start', 0.0))))
        c_end = max(c_start + 0.2, min(clip_duration, float(cue.get('end', c_start + 1.5))))
        if c_start >= clip_duration:
            continue

        words_out = []
        for w in cue.get('words') or []:
            if not isinstance(w, dict):
                continue
            txt = str(w.get('text', '')).strip()
            if not txt:
                continue
            style = str(w.get('style', 'normal')).strip()
            if style not in valid_styles:
                style = 'normal'
            words_out.append({'text': txt, 'style': style})

        if not words_out:
            continue

        filt = str(cue.get('filter', 'warm_cinematic')).strip()
        if filt not in valid_filters:
            filt = 'warm_cinematic'

        broll_q = cue.get('broll_query')
        broll_q = str(broll_q).strip() if broll_q not in (None, '', 'null', 'None') else None

        broll_frame = str(cue.get('broll_frame', 'full')).strip()
        if broll_frame not in valid_frames:
            broll_frame = 'full'

        cues_out.append({
            'start': round(c_start, 3),
            'end': round(c_end, 3),
            'filter': filt,
            'broll_query': broll_q,
            'broll_frame': broll_frame,
            'words': words_out,
        })

    if not cues_out:
        return _build_fallback_edl(fallback_segments)

    mentions_out = []
    for m in raw_edl.get('mentions') or []:
        if not isinstance(m, dict):
            continue
        name = str(m.get('name', '')).strip()
        role = str(m.get('role', '')).strip()
        if not name:
            continue
        m_start = max(0.0, min(clip_duration, float(m.get('start', 0.0))))
        m_end = max(m_start + 1.2, min(clip_duration, float(m.get('end', m_start + 2.2))))
        mentions_out.append({
            'start': round(m_start, 3),
            'end': round(m_end, 3),
            'name': name,
            'role': role,
        })

    return {
        'cues': cues_out,
        'mentions': mentions_out,
    }


def generate_motion_edl(session: requests.Session, clip: dict, all_segments: list[dict]) -> dict:
    clip_start = float(clip['start'])
    clip_end = float(clip['end'])
    clip_duration = max(1.0, clip_end - clip_start)
    clip_segments = _slice_clip_segments(all_segments, clip_start, clip_end)

    if not clip_segments:
        return {'cues': [], 'mentions': []}

    # Ringkas payload segmen agar muat nyaman di context window 4096
    compact_segments = [
        {'start': s['start'], 'end': s['end'], 'text': s['text']}
        for s in clip_segments
    ]

    prompt_text = EDL_PROMPT_TEMPLATE.format(
        clip_start=round(clip_start, 3),
        clip_title=clip.get('title', ''),
        clip_reason=clip.get('reason', ''),
        clip_segments_json=json.dumps(compact_segments, ensure_ascii=False),
    )

    payload = {
        'model': MODEL,
        'messages': [{'role': 'user', 'content': prompt_text}],
        'stream': False,
        'think': False,
        'format': 'json',
        'keep_alive': '10m',
        'options': {'temperature': 0.2, 'num_ctx': 4096},
    }

    for attempt in range(2):
        try:
            r = session.post(OLLAMA_CHAT_URL, json=payload, timeout=180)
            r.raise_for_status()
            parsed = _extract_json_object(r.json()['message']['content'])
            return _sanitize_edl(parsed, clip_duration, clip_segments)
        except Exception as e:
            print(f'  EDL generation attempt {attempt + 1} failed: {e}', flush=True)

    return _build_fallback_edl(clip_segments)


def select_clips(scored, min_score: float, override_count: int):
    ranked = sorted(scored, key=lambda x: x['score'], reverse=True)
    non_overlap = []
    for c in ranked:
        if all(c['end'] <= t['start'] or c['start'] >= t['end'] for t in non_overlap):
            non_overlap.append(c)

    if override_count and override_count > 0:
        qualified = [c for c in non_overlap if c['score'] >= min_score]
        chosen = list(qualified[:override_count])
        if len(chosen) < override_count:
            selected_ids = {id(x) for x in chosen}
            for c in non_overlap:
                if id(c) not in selected_ids:
                    chosen.append(c)
                    selected_ids.add(id(c))
                    if len(chosen) >= override_count:
                        break
    else:
        qualified = [c for c in non_overlap if c['score'] >= min_score]
        chosen = qualified if qualified else non_overlap[:max(1, min(3, len(non_overlap)))]

    chosen.sort(key=lambda x: x['start'])
    return chosen


def main():
    args = parse_args()
    if args.min_dur <= 0 or args.max_dur < args.min_dur:
        raise ValueError('Invalid min_dur / max_dur range')
    if args.soft_max_dur < args.max_dur:
        raise ValueError('soft_max_dur must be >= max_dur')
    if args.stride <= 0 or args.top_n < 1:
        raise ValueError('Invalid stride or top_n')

    parsed_weights = json.loads(args.weights) if args.weights else {}
    weights = normalize_weights(parsed_weights)

    video = Path(args.video)
    work = Path('work') / video.stem
    segments = json.loads((work / 'transcript.json').read_text(encoding='utf-8'))

    stride = effective_stride(segments, args.stride)
    candidates = build_candidates(
        segments,
        args.min_dur,
        args.max_dur,
        args.soft_max_dur,
        stride,
    )
    print(
        f'{len(candidates)} candidates (stride={stride:.0f}s, min_score={args.min_score}, persona={args.persona}), scoring...',
        flush=True,
    )

    scored = []
    with requests.Session() as session:
        for n, c in enumerate(candidates, 1):
            res = score_candidate(session, c, weights, args.persona)
            if res is None:
                continue
            item = {
                'start': c['start'],
                'end': c['end'],
                'duration': c['duration'],
                'text': c['text'],
                'score': round(res['score'], 2),
                'title': res['title'] or f'Momen #{n}',
                'reason': res['reason'],
                'hook_quote': res['hook_quote'],
                'social_caption': res['social_caption'],
                'hashtags': res['hashtags'],
                'breakdown': res['breakdown'],
            }
            scored.append(item)
            print(
                f'[{n}/{len(candidates)}] score {item["score"]:.2f} (hook {res["breakdown"]["hook"]:.0f}) | {item["title"]}',
                flush=True,
            )

        target_override = args.override_count if args.override_count > 0 else 0
        chosen = select_clips(
            scored,
            min_score=args.min_score,
            override_count=target_override,
        )

        if not chosen:
            print('No clips selected. Check that Ollama is running.', flush=True)
            sys.exit(1)

        if not args.skip_edl:
            print(f'Generating motion EDL for {len(chosen)} selected clips...', flush=True)
            for idx, clip in enumerate(chosen, 1):
                print(f'  EDL [{idx}/{len(chosen)}] {clip["title"]}...', flush=True)
                clip['edl'] = generate_motion_edl(session, clip, segments)

    (work / 'clips.json').write_text(json.dumps(chosen, ensure_ascii=False, indent=1), encoding='utf-8')

    print(f'Selected clips ({len(chosen)}):', flush=True)
    for n, c in enumerate(chosen, 1):
        a, b = c['start'], c['end']
        cue_count = len((c.get('edl') or {}).get('cues') or [])
        print(
            f'  {n}. {int(a // 60)}:{int(a % 60):02d} - {int(b // 60)}:{int(b % 60):02d} | score {c["score"]} | cues {cue_count} | {c["title"]}',
            flush=True,
        )


if __name__ == '__main__':
    main()
