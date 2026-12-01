export function anchorToAlign(an) {
  const align = ["right", "left", "center"][an % 3];
  const v_align = ["", "bottom", "middle", "top"][Math.ceil(an / 3)];
  return { align, v_align };
}

function measureSpacedText(ctx, text, spacingPx = 0) {
  if (!text) return 0;
  const baseW = ctx.measureText(text).width;
  return baseW + Math.max(0, text.length - 1) * spacingPx;
}

function drawSpacedText(
  ctx,
  text,
  x,
  y,
  spacingPx,
  strokePx,
  strokeColor,
  fillColor,
) {
  if (!spacingPx) {
    if (strokePx > 0) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokePx;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = fillColor;
    ctx.fillText(text, x, y);
    return;
  }
  let curX = x;
  for (const ch of text) {
    if (strokePx > 0) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokePx;
      ctx.strokeText(ch, curX, y);
    }
    ctx.fillStyle = fillColor;
    ctx.fillText(ch, curX, y);
    curX += ctx.measureText(ch).width + spacingPx;
  }
}

function wrapText(ctx, text, maxWidth) {
  const words = (text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function wrapWordTokens(ctx, wordTokens, maxWidth, spacingPx = 0) {
  const lines = [];
  let current = [];
  for (const w of wordTokens) {
    const candidate = [...current, w];
    const candidateText = candidate.map((item) => item.text).join(" ");
    const candidateW = measureSpacedText(ctx, candidateText, spacingPx);
    if (current.length > 0 && candidateW > maxWidth) {
      lines.push(current);
      current = [w];
    } else {
      current = candidate;
    }
  }
  if (current.length) lines.push(current);
  return lines;
}

function hexToRgba(hex, opacityPct = 100) {
  const clean = (hex || "#000000").replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0");
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const a = Math.min(1, Math.max(0, (opacityPct ?? 100) / 100));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawFrame(video, canvas, plan, proxy, style) {
  const [W, H] = plan.canvas;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext("2d");
  const absT = (proxy.t0 || 0) + (video.currentTime || 0);

  let shotIdx = 0;
  for (let i = 0; i < plan.shots.length; i++) {
    const sh = plan.shots[i];
    if (absT >= sh.a - 0.02 && absT <= sh.b + 0.02) {
      shotIdx = i;
      break;
    }
    if (absT > sh.b) shotIdx = i;
  }
  const sh = plan.shots[shotIdx] || plan.shots[0];
  if (!sh) return null;

  const clipElapsed = (plan.offsets[shotIdx] || 0) + Math.max(0, absT - sh.a);

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  if (sh.mode === "follow" && sh.crops?.[0]) {
    const c = sh.crops[0];
    ctx.drawImage(video, c.x, c.y, c.cw, c.ch, 0, 0, W, H);
  } else if (sh.mode === "split" && sh.crops?.length >= 2) {
    for (let i = 0; i < 2; i++) {
      const c = sh.crops[i];
      const t = sh.tiles[i];
      ctx.drawImage(video, c.x, c.y, c.cw, c.ch, t.x, t.y, t.w, t.h);
    }
  } else {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const coverScale = Math.max(W / vw, H / vh);
    const bw = vw * coverScale;
    const bh = vh * coverScale;
    ctx.save();
    ctx.filter = "blur(24px) brightness(0.65)";
    ctx.drawImage(video, (W - bw) / 2, (H - bh) / 2, bw, bh);
    ctx.restore();

    const fitScale = Math.min(W / vw, H / vh);
    const fw = vw * fitScale;
    const fh = vh * fitScale;
    ctx.drawImage(video, (W - fw) / 2, (H - fh) / 2, fw, fh);
  }

  const k = Math.min(W, H) / 1080;
  let hookInfo = null;

  // Render Hook Title Overlay (3 detik pertama)
  if (style.hook_enabled !== false) {
    const rawHook = (style.hook_text || plan.clip_title || "").trim();
    const hookDur = Math.max(0.5, Number(style.hook_duration ?? 3.0));
    if (rawHook && clipElapsed <= hookDur) {
      const hookStr =
        style.hook_uppercase !== false ? rawHook.toUpperCase() : rawHook;
      const hookPx = Math.round((Number(style.hook_font_size) || 54) * k);
      const maxBoxW = W * (style.box_width || 0.88);
      ctx.save();
      ctx.font = `800 ${hookPx}px "${style.font_family}", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = wrapText(ctx, hookStr, maxBoxW - 36 * k);
      const lineH = hookPx * 1.24;
      const padX = 24 * k;
      const padY = 14 * k;
      const textMaxW = Math.max(
        ...lines.map((l) => ctx.measureText(l).width),
        60,
      );
      const boxW = Math.min(maxBoxW, textMaxW + padX * 2);
      const boxH = lines.length * lineH + padY * 2;
      const hx = W * (style.hook_pos_x ?? 0.5);
      const hy = H * (style.hook_pos_y ?? 0.14);
      const bx = hx - boxW / 2;
      const by = hy - boxH / 2;

      ctx.fillStyle = hexToRgba(
        style.hook_bg_color || "#FACC15",
        style.hook_bg_opacity ?? 95,
      );
      drawRoundedRect(ctx, bx, by, boxW, boxH, 16 * k);
      ctx.fill();

      ctx.fillStyle = style.hook_color || "#111111";
      lines.forEach((line, idx) => {
        const ly = by + padY + lineH * (idx + 0.5);
        ctx.fillText(line, hx, ly);
      });
      ctx.restore();

      hookInfo = {
        anchor: { x: hx, y: hy },
        bbox: { x: bx, y: by, w: boxW, h: boxH },
      };
    }
  }

  // Render Active Caption Chunk
  let activeChunk = null;
  for (const ch of plan.chunks) {
    if (!ch.length) continue;
    const cStart = ch[0].a;
    const cEnd = ch[ch.length - 1].b + 0.12;
    if (absT >= cStart - 0.02 && absT <= cEnd) {
      activeChunk = ch;
      break;
    }
  }

  if (!activeChunk) {
    return hookInfo ? { hook: hookInfo } : null;
  }

  const maxBoxW =
    W * Math.min(0.94, Math.max(0.4, Number(style.box_width) || 0.88));
  let fontPx = Math.round((style.font_size || 78) * k);
  let spacingPx = (Number(style.letter_spacing) || 0) * k;
  const fontStyle = style.italic ? "italic" : "normal";
  const fontWeight = style.font_weight || 700;

  ctx.save();
  ctx.font = `${fontStyle} ${fontWeight} ${fontPx}px "${style.font_family}", sans-serif`;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.textAlign = "left";

  const wrappedLines = wrapWordTokens(ctx, activeChunk, maxBoxW, spacingPx);

  // Auto-scale font jika ada baris (mis. satu kata sangat panjang) yang tetap melampaui maxBoxW
  let widestLine = 0;
  for (const lineWords of wrappedLines) {
    const lineText = lineWords.map((w) => w.text).join(" ");
    const lw = measureSpacedText(ctx, lineText, spacingPx);
    if (lw > widestLine) widestLine = lw;
  }
  if (widestLine > maxBoxW && widestLine > 0) {
    const ratio = maxBoxW / widestLine;
    fontPx = Math.max(16, Math.floor(fontPx * ratio));
    spacingPx = spacingPx * ratio;
    ctx.font = `${fontStyle} ${fontWeight} ${fontPx}px "${style.font_family}", sans-serif`;
  }

  const strokePx = Math.round(
    (style.stroke_width || 7) *
      k *
      2 *
      (fontPx / Math.max(1, Math.round((style.font_size || 78) * k))),
  );
  const lineH = fontPx * 1.22;
  const totalBlockH = wrappedLines.length * lineH;

  const cap = sh.cap;
  const { align: hAlign, v_align: vAlign } = anchorToAlign(cap.an);

  // Hitung Y awal berdasarkan vertical alignment agar multi-baris tidak keluar atas/bawah frame
  let startY = cap.y;
  if (vAlign === "bottom") {
    startY = cap.y - totalBlockH + lineH * 0.5;
  } else if (vAlign === "middle") {
    startY = cap.y - totalBlockH * 0.5 + lineH * 0.5;
  } else {
    startY = cap.y + lineH * 0.5;
  }

  const marginEdge = (W - maxBoxW) / 2;
  let minLeft = Infinity;
  let maxRight = -Infinity;

  wrappedLines.forEach((lineWords, lineIdx) => {
    const spaceW = ctx.measureText(" ").width + spacingPx;
    const wordMetrics = lineWords.map((w) => ({
      ...w,
      width: measureSpacedText(ctx, w.text, spacingPx),
    }));
    const lineW =
      wordMetrics.reduce((acc, w) => acc + w.width, 0) +
      spaceW * Math.max(0, wordMetrics.length - 1);

    let drawX = cap.x;
    if (hAlign === "center") drawX = cap.x - lineW / 2;
    else if (hAlign === "right") drawX = cap.x - lineW;

    // Jepit posisi X ke dalam margin aman kiri-kanan kanvas
    drawX = Math.max(marginEdge, Math.min(W - marginEdge - lineW, drawX));
    minLeft = Math.min(minLeft, drawX);
    maxRight = Math.max(maxRight, drawX + lineW);

    const lineY = startY + lineIdx * lineH;
    for (let i = 0; i < wordMetrics.length; i++) {
      const wm = wordMetrics[i];
      const isCurrent = absT >= wm.a - 0.02 && absT <= wm.b + 0.08;
      const fillCol = isCurrent
        ? style.highlight || "#FFFF00"
        : hexToRgba(style.color || "#FFFFFF", style.opacity ?? 100);
      drawSpacedText(
        ctx,
        wm.text,
        drawX,
        lineY,
        spacingPx,
        strokePx,
        style.stroke_color || "#000000",
        fillCol,
      );
      drawX += wm.width + spaceW;
    }
  });

  ctx.restore();

  const blockW = Number.isFinite(minLeft)
    ? Math.max(40, maxRight - minLeft)
    : maxBoxW;
  const blockLeft = Number.isFinite(minLeft) ? minLeft : marginEdge;

  return {
    anchor: { x: cap.x, y: cap.y, an: cap.an },
    bbox: {
      x: blockLeft,
      y: startY - lineH * 0.5,
      w: blockW,
      h: totalBlockH,
    },
    hook: hookInfo,
  };
}
