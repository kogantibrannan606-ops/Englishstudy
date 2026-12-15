import React, { useEffect, useState } from 'react';
import { Volume2 } from 'lucide-react';
import type { PronunciationAssessment } from '../../types/enjoy';
import { computeAttemptDelta, getScoreBand } from '../../engine/assessment';

interface PronunciationPanelProps {
  assessments: PronunciationAssessment[];
  selectedAttemptIndex: number;
  onSelectAttempt: (index: number) => void;
  onPlayWord?: (word: string) => void;
}

function buildCurvePath(values: number[], width: number, height: number): string {
  const safeValues = values.length >= 2 ? values : [50, 50];
  const stepX = width / (safeValues.length - 1);
  const points = safeValues.map((v, idx) => {
    const clamped = Math.max(8, Math.min(92, v));
    const x = idx * stepX;
    const y = height - (clamped / 100) * height;
    return { x, y };
  });

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` C ${midX} ${prev.y.toFixed(1)}, ${midX} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

export const PronunciationPanel: React.FC<PronunciationPanelProps> = ({
  assessments,
  selectedAttemptIndex,
  onSelectAttempt,
  onPlayWord,
}) => {
  const active = assessments[selectedAttemptIndex] || assessments[assessments.length - 1];
  const [selectedWordIdx, setSelectedWordIdx] = useState<number>(0);

  // Default focus on the lowest-scoring word so the learner immediately sees actionable coaching
  useEffect(() => {
    if (!active?.words?.length) {
      setSelectedWordIdx(0);
      return;
    }
    let lowestIdx = 0;
    let lowestScore = 101;
    active.words.forEach((w, idx) => {
      if (w.score < lowestScore) {
        lowestScore = w.score;
        lowestIdx = idx;
      }
    });
    setSelectedWordIdx(lowestIdx);
  }, [active?.id]);

  if (!active) {
    return (
      <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
          尚未录制当前句子的跟读音频
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          点击下方「开始跟读录音」，完成后立即获得准确度、流利度、完整度、韵律及音素级发音诊断。
        </p>
      </div>
    );
  }

  const band = getScoreBand(active.pronunciationScore);
  const delta = computeAttemptDelta(assessments, selectedAttemptIndex);
  const selectedWord = active.words[selectedWordIdx] || active.words[0];

  const metrics = [
    { label: '准确度', value: active.accuracyScore },
    { label: '流利度', value: active.fluencyScore },
    { label: '完整度', value: active.completenessScore },
    { label: '韵律', value: active.prosodyScore },
  ];

  const ringRadius = 28;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - Math.max(0, Math.min(100, active.pronunciationScore)) / 100);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            第 {active.attemptNumber} 次录音 · 发音评估
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {active.durationSec ? `${active.durationSec.toFixed(1)} 秒 · ` : ''}
            总分 {active.pronunciationScore} ({band.labelZh})
            {delta !== null ? ` · 比第 ${active.attemptNumber - 1} 次 ${delta >= 0 ? `+${delta}` : delta}` : ''}
          </p>
        </div>

        {/* Attempt History Selector */}
        {assessments.length > 1 && (
          <div className="flex items-center gap-1" role="group" aria-label="历次录音切换">
            {assessments.map((item, idx) => {
              const isCurrent = idx === selectedAttemptIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectAttempt(idx)}
                  aria-pressed={isCurrent}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono-tabular transition-colors whitespace-nowrap shrink-0 ${
                    isCurrent
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  #{item.attemptNumber} · {item.pronunciationScore}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Overall Ring + 4 Dimensions */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
        <div className="sm:col-span-4 flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0">
            <svg className="h-20 w-20 -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
              <circle
                cx="34"
                cy="34"
                r={ringRadius}
                fill="none"
                strokeWidth="5.5"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="34"
                cy="34"
                r={ringRadius}
                fill="none"
                strokeWidth="5.5"
                strokeLinecap="round"
                stroke={band.ringColor}
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-slate-50">
                {active.pronunciationScore}
              </span>
              <span className={`text-[10px] font-semibold ${band.textClass}`}>
                {band.labelZh}
              </span>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {active.summaryTip}
          </p>
        </div>

        <div className="sm:col-span-8 grid grid-cols-2 gap-x-5 gap-y-3">
          {metrics.map((m) => {
            const mBand = getScoreBand(m.value);
            return (
              <div key={m.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">{m.label}</span>
                  <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                    {m.value}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, Math.min(100, m.value))}%`,
                      backgroundColor: mBand.ringColor,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Clickable Word-by-Word Assessment */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            逐词评分 · 点击单词查看音素诊断
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            优秀 ≥85 · 良好 70–84 · 一般 55–69 · 待加强 &lt;55
          </span>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="逐词发音评分列表">
          {active.words.map((w, idx) => {
            const wBand = getScoreBand(w.score);
            const isSelected = idx === selectedWordIdx;
            return (
              <button
                key={`${w.word}-${idx}`}
                type="button"
                onClick={() => setSelectedWordIdx(idx)}
                aria-pressed={isSelected}
                aria-label={`${w.word}, ${w.score} 分, ${wBand.labelZh}`}
                className={`px-2.5 py-1.5 rounded-lg border text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-500/20 text-indigo-950 dark:text-indigo-100 ring-1 ring-indigo-600/30'
                    : `${wBand.bgClass} text-slate-900 dark:text-slate-100 hover:opacity-90`
                }`}
              >
                <span>{w.word}</span>
                <span className={`ml-1.5 font-mono-tabular text-[11px] font-semibold ${wBand.textClass}`}>
                  {w.score}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Word Phoneme Drilldown */}
        {selectedWord && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#171B28] border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-base font-bold text-slate-900 dark:text-slate-50">
                  {selectedWord.word}
                </span>
                <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                  {selectedWord.ipa}
                </span>
                <span
                  className={`font-mono-tabular text-xs font-semibold ${
                    getScoreBand(selectedWord.score).textClass
                  }`}
                >
                  {selectedWord.score} · {getScoreBand(selectedWord.score).labelZh}
                </span>
              </div>
              {onPlayWord && (
                <button
                  type="button"
                  onClick={() => onPlayWord(selectedWord.word.replace(/[^a-zA-Z'-]/g, ''))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  aria-label={`朗读单词 ${selectedWord.word}`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  听原音
                </button>
              )}
            </div>

            {selectedWord.tip && (
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {selectedWord.tip}
              </p>
            )}

            {selectedWord.phonemes?.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {selectedWord.phonemes.map((ph, pIdx) => {
                  const pBand = getScoreBand(ph.score);
                  return (
                    <div
                      key={`${ph.phoneme}-${pIdx}`}
                      className="min-w-[46px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#11141E] border border-slate-200/80 dark:border-slate-800 text-center"
                    >
                      <div className="font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100">
                        /{ph.phoneme}/
                      </div>
                      <div className={`font-mono-tabular text-[11px] font-medium ${pBand.textClass}`}>
                        {ph.score}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Intonation Pitch Contour Comparison */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            语调曲线对比
          </span>
          <div className="flex items-center gap-4 text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
              原声语调
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 bg-indigo-600 dark:bg-indigo-400" aria-hidden="true" />
              第 {active.attemptNumber} 次跟读
            </span>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 dark:bg-[#171B28] border border-slate-200/70 dark:border-slate-800 px-3 py-2">
          <svg
            viewBox="0 0 420 76"
            className="w-full h-[76px] overflow-visible"
            role="img"
            aria-label="原声与你的语调曲线对比图"
          >
            <line
              x1="0"
              y1="38"
              x2="420"
              y2="38"
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeDasharray="3 4"
            />
            <path
              d={buildCurvePath(active.nativePitch, 420, 72)}
              fill="none"
              strokeWidth="2"
              strokeDasharray="5 4"
              className="stroke-slate-400 dark:stroke-slate-500"
            />
            <path
              d={buildCurvePath(active.userPitch, 420, 72)}
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              className="stroke-indigo-600 dark:stroke-indigo-400"
            />
          </svg>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {active.intonationTip}
        </p>
      </div>
    </div>
  );
};
