import type { PronunciationAssessment } from '../types/enjoy';
import { getScoreBand } from './assessment';

export interface PracticePosterInput {
  title: string;
  sourceLabel: string;
  sentence: string;
  translation?: string;
  coverUrl?: string;
  assessment: PronunciationAssessment;
  dateLabel?: string;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  // Support CJK character wrapping when spaces are scarce
  if (words.length <= 2 && text.length > 18 && /[\u4e00-\u9fff]/.test(text)) {
    for (const ch of text) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

/**
 * Renders an Enjoy Player-style 9:16 vertical practice poster (1080×1920) onto a canvas.
 */
export async function renderPracticePosterCanvas(
  canvas: HTMLCanvasElement,
  input: PracticePosterInput
): Promise<void> {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Deep slate editorial canvas background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#0F1322');
  bgGrad.addColorStop(0.55, '#13182B');
  bgGrad.addColorStop(1, '#0B0D16');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Top Cover Image Frame (16:10 hero crop with scrim)
  const coverH = 720;
  if (input.coverUrl) {
    try {
      const img = await loadImage(input.coverUrl);
      const scale = Math.max(W / img.width, coverH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (W - drawW) / 2;
      const dy = (coverH - drawH) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, coverH);
      ctx.clip();
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
    } catch {
      const fallbackGrad = ctx.createLinearGradient(0, 0, W, coverH);
      fallbackGrad.addColorStop(0, '#312E81');
      fallbackGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = fallbackGrad;
      ctx.fillRect(0, 0, W, coverH);
    }
  } else {
    const fallbackGrad = ctx.createLinearGradient(0, 0, W, coverH);
    fallbackGrad.addColorStop(0, '#312E81');
    fallbackGrad.addColorStop(1, '#1E1B4B');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(0, 0, W, coverH);
  }

  // Scrim blending cover smoothly into dark editorial body
  const scrim = ctx.createLinearGradient(0, 120, 0, coverH);
  scrim.addColorStop(0, 'rgba(11, 13, 22, 0.25)');
  scrim.addColorStop(0.65, 'rgba(15, 19, 34, 0.72)');
  scrim.addColorStop(1, '#13182B');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, coverH);

  // 3. Top Brand Header (Enjoy mark + Date)
  const padX = 88;
  drawRoundedRect(ctx, padX, 76, 56, 56, 14);
  ctx.fillStyle = '#4F46E5';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(padX + 22, 92);
  ctx.lineTo(padX + 41, 104);
  ctx.lineTo(padX + 22, 116);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 38px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText('Enjoy', padX + 74, 117);

  const dateText =
    input.dateLabel ||
    new Date(input.assessment.createdAt || Date.now()).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '500 28px "JetBrains Mono", monospace';
  const dateWidth = ctx.measureText(dateText).width;
  ctx.fillText(dateText, W - padX - dateWidth, 114);

  // 4. Media Source Title above Quote
  ctx.fillStyle = '#A5B4FC';
  ctx.font = '600 28px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText(`${input.sourceLabel} · ${input.title}`.slice(0, 44), padX, 640);

  // 5. Hero Practiced Sentence Quote
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 54px "Lora", Georgia, serif';
  const enLines = wrapCanvasText(ctx, `“${input.sentence}”`, W - padX * 2).slice(0, 5);
  let cursorY = 740;
  for (const line of enLines) {
    ctx.fillText(line, padX, cursorY);
    cursorY += 74;
  }

  // Translation
  if (input.translation) {
    cursorY += 12;
    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 32px "Noto Sans SC", sans-serif';
    const zhLines = wrapCanvasText(ctx, input.translation, W - padX * 2).slice(0, 3);
    for (const line of zhLines) {
      ctx.fillText(line, padX, cursorY);
      cursorY += 48;
    }
  }

  // 6. Score Summary Card
  const cardTop = Math.max(1150, cursorY + 48);
  const cardH = 490;
  drawRoundedRect(ctx, padX, cardTop, W - padX * 2, cardH, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const score = Math.max(0, Math.min(100, Math.round(input.assessment.pronunciationScore)));
  const band = getScoreBand(score);

  // Circular Score Ring
  const cx = padX + 145;
  const cy = cardTop + 165;
  const radius = 92;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * score) / 100);
  ctx.strokeStyle = band.ringColor;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 62px "JetBrains Mono", monospace';
  const scoreStr = String(score);
  const sw = ctx.measureText(scoreStr).width;
  ctx.fillText(scoreStr, cx - sw / 2, cy + 12);

  ctx.fillStyle = band.ringColor;
  ctx.font = '600 24px "Noto Sans SC", sans-serif';
  const lblW = ctx.measureText(band.labelZh).width;
  ctx.fillText(band.labelZh, cx - lblW / 2, cy + 48);

  // 4 Dimension Bars on the right of ring
  const metrics = [
    { label: '准确度 Accuracy', value: input.assessment.accuracyScore },
    { label: '流利度 Fluency', value: input.assessment.fluencyScore },
    { label: '完整度 Completeness', value: input.assessment.completenessScore },
    { label: '韵律 Prosody', value: input.assessment.prosodyScore },
  ];

  const barX = padX + 310;
  const barW = W - padX * 2 - 360;
  let barY = cardTop + 78;

  for (const m of metrics) {
    const val = Math.max(0, Math.min(100, Math.round(m.value)));
    const mBand = getScoreBand(val);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 24px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
    ctx.fillText(m.label, barX, barY);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 24px "JetBrains Mono", monospace';
    const valStr = String(val);
    ctx.fillText(valStr, barX + barW - ctx.measureText(valStr).width, barY);

    drawRoundedRect(ctx, barX, barY + 14, barW, 12, 6);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.fill();

    drawRoundedRect(ctx, barX, barY + 14, Math.max(16, (barW * val) / 100), 12, 6);
    ctx.fillStyle = mBand.ringColor;
    ctx.fill();

    barY += 64;
  }

  // Summary Coaching Note inside card footer
  if (input.assessment.summaryTip) {
    ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
    ctx.font = '400 26px "Noto Sans SC", sans-serif';
    const tipLines = wrapCanvasText(ctx, input.assessment.summaryTip, W - padX * 2 - 80).slice(
      0,
      2
    );
    let tipY = cardTop + 382;
    for (const line of tipLines) {
      ctx.fillText(line, padX + 40, tipY);
      tipY += 38;
    }
  }

  // 7. Editorial Footer Tagline
  ctx.fillStyle = '#64748B';
  ctx.font = '500 26px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText('一次一句，把外语练出来 · Enjoy Web Studio', padX, H - 90);

  const attemptText = `Attempt #${input.assessment.attemptNumber}`;
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(attemptText, W - padX - ctx.measureText(attemptText).width, H - 90);
}
