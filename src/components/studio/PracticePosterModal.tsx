import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import type { PronunciationAssessment } from '../../types/enjoy';
import { renderPracticePosterCanvas } from '../../engine/poster';

interface PracticePosterModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  sourceLabel: string;
  sentence: string;
  translation?: string;
  coverUrl?: string;
  assessment: PronunciationAssessment | null;
}

export const PracticePosterModal: React.FC<PracticePosterModalProps> = ({
  open,
  onClose,
  title,
  sourceLabel,
  sentence,
  translation,
  coverUrl,
  assessment,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !assessment || !canvasRef.current) return;
    let active = true;
    setRendered(false);
    renderPracticePosterCanvas(canvasRef.current, {
      title,
      sourceLabel,
      sentence,
      translation,
      coverUrl,
      assessment,
    }).then(() => {
      if (active) setRendered(true);
    });
    return () => {
      active = false;
    };
  }, [open, assessment, title, sourceLabel, sentence, translation, coverUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !assessment) return null;

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `enjoy-practice-poster-${assessment.pronunciationScore}pts-${new Date()
      .toISOString()
      .slice(0, 10)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopySummary = async () => {
    const text = `「${sentence}」\nEnjoy 跟读评分 ${assessment.pronunciationScore}/100（准确度 ${assessment.accuracyScore} · 流利度 ${assessment.fluencyScore} · 完整度 ${assessment.completenessScore} · 韵律 ${assessment.prosodyScore}）\n—— 来自 ${title}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="9:16 练习打卡海报预览"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#131620] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              练习打卡海报 · 9:16
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              第 {assessment.attemptNumber} 次跟读 · 综合评分 {assessment.pronunciationScore} 分
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="关闭海报预览"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col md:flex-row items-center md:items-start justify-center gap-6 bg-slate-50/70 dark:bg-[#0D1019]">
          {/* 9:16 Live Canvas Preview */}
          <div className="w-[250px] sm:w-[270px] aspect-[9/16] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-xl bg-[#0F1322] shrink-0">
            <canvas
              ref={canvasRef}
              data-testid="practice-poster-canvas"
              className="w-full h-full block"
              aria-label="Enjoy 9比16练习打卡海报画布"
            />
          </div>

          {/* Right Info & Export Controls */}
          <div className="flex-1 space-y-5 max-w-xs w-full">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                海报内容明细
              </p>
              <p className="font-editorial text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                “{sentence}”
              </p>
              {translation && (
                <p className="text-xs text-slate-500 dark:text-slate-400">{translation}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-slate-200/80 dark:border-slate-800 tabular-nums">
              <div>
                <p className="text-slate-500 dark:text-slate-400">准确度</p>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {assessment.accuracyScore}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">流利度</p>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {assessment.fluencyScore}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">完整度</p>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {assessment.completenessScore}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">韵律</p>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {assessment.prosodyScore}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!rendered}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                保存高清 9:16 海报 (PNG)
              </button>
              <button
                type="button"
                onClick={handleCopySummary}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151925] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? '已复制成绩文案' : '复制打卡成绩文案'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
