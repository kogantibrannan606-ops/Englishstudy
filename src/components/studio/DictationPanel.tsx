import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Keyboard,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import {
  computeDictationProgress,
  diffVoiceRetell,
  evaluateDictationInput,
  revealNextHint,
  tokenizeSentence,
  type DictationToken,
  type VoiceRetellEvaluation,
} from '../../engine/dictation';
import { blobToBase64, requestSpeechToText } from '../../services/api';
import { saveBlobRecord } from '../../services/blobDb';

interface DictationPanelProps {
  sentence: string;
  onComplete?: () => void;
}

interface RetellAttemptRecord {
  id: string;
  transcript: string;
  evaluation: VoiceRetellEvaluation;
  audioUrl?: string;
}

export const DictationPanel: React.FC<DictationPanelProps> = ({
  sentence,
  onComplete,
}) => {
  const [answerMode, setAnswerMode] = useState<'type' | 'voice'>('type');

  // Typing Dictation state
  const [tokens, setTokens] = useState<DictationToken[]>(() => tokenizeSentence(sentence));
  const [inputValue, setInputValue] = useState('');
  const [wrongShake, setWrongShake] = useState(false);
  const [peekingIdx, setPeekingIdx] = useState<number | null>(null);
  const [peekingAll, setPeekingAll] = useState(false);
  const completedNotifiedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Voice Retell state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [retellAttempts, setRetellAttempts] = useState<RetellAttemptRecord[]>([]);
  const [manualRetellInput, setManualRetellInput] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setTokens(tokenizeSentence(sentence));
    setInputValue('');
    setWrongShake(false);
    setPeekingIdx(null);
    setPeekingAll(false);
    setRetellAttempts([]);
    setVoiceError(null);
    setManualRetellInput('');
    completedNotifiedRef.current = false;
  }, [sentence]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const progress = computeDictationProgress(tokens);
  const activeIndex = tokens.findIndex((t) => !t.revealed);

  useEffect(() => {
    if (progress.isComplete && !completedNotifiedRef.current) {
      completedNotifiedRef.current = true;
      onComplete?.();
    }
  }, [progress.isComplete, onComplete]);

  const handleInputChange = (value: string) => {
    setWrongShake(false);
    const trimmed = value.trim();
    if (value.endsWith(' ') && trimmed.length > 0) {
      const result = evaluateDictationInput(tokens, trimmed);
      if (result.matched) {
        setTokens(result.tokens);
        setInputValue('');
      } else {
        setWrongShake(true);
        setInputValue(trimmed);
      }
      return;
    }

    const result = evaluateDictationInput(tokens, value);
    if (result.matched) {
      setTokens(result.tokens);
      setInputValue('');
    } else {
      setInputValue(value);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      setTokens((prev) => revealNextHint(prev));
      setInputValue('');
      setWrongShake(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!inputValue.trim()) return;
      const result = evaluateDictationInput(tokens, inputValue);
      if (result.matched) {
        setTokens(result.tokens);
        setInputValue('');
      } else {
        setWrongShake(true);
      }
    }
  };

  const handleReset = () => {
    setTokens(tokenizeSentence(sentence));
    setInputValue('');
    setWrongShake(false);
    completedNotifiedRef.current = false;
    inputRef.current?.focus();
  };

  const evaluateRetellTranscript = (transcript: string, audioUrl?: string) => {
    const evaluation = diffVoiceRetell(sentence, transcript);
    const record: RetellAttemptRecord = {
      id: `retell-${Date.now()}`,
      transcript,
      evaluation,
      audioUrl,
    };
    setRetellAttempts((prev) => [record, ...prev]);
    if (evaluation.accuracyPercent >= 80 && !completedNotifiedRef.current) {
      completedNotifiedRef.current = true;
      onComplete?.();
    }
  };

  const startVoiceRetell = async () => {
    setVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('当前浏览器不支持麦克风录音，可使用下方文本复述校验。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType.split(';')[0] });
        const objectUrl = URL.createObjectURL(blob);
        const blobKey = `retell-audio-${Date.now()}`;
        void saveBlobRecord(blobKey, blob);

        setIsTranscribing(true);
        try {
          const base64 = await blobToBase64(blob);
          const { text } = await requestSpeechToText(base64, blob.type || 'audio/webm', 'en');
          evaluateRetellTranscript(text, objectUrl);
        } catch (err) {
          setVoiceError(
            err instanceof Error ? err.message : '语音识别失败，请稍后重试。'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => Number((s + 0.1).toFixed(1)));
      }, 100);
    } catch {
      setVoiceError('未能获取麦克风权限，请在浏览器地址栏允许访问麦克风。');
    }
  };

  const stopVoiceRetell = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const latestRetell = retellAttempts[0] || null;

  return (
    <div className="space-y-5">
      {/* Header + Sub-Mode Switcher (打字听写 | 语音复述) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            听写与复述 · 逼你用耳朵抓出每个词
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {answerMode === 'type'
              ? `已解开 ${progress.revealedCount} / ${progress.total} 词 · 独立正确率 ${progress.accuracyPercent}% · 悬停遮罩块可偷看`
              : latestRetell
              ? `最新语音复述匹配度 ${latestRetell.evaluation.accuracyPercent}% · 已命中 ${latestRetell.evaluation.matchedCount}/${latestRetell.evaluation.totalReference} 词`
              : '盲听原声后开口复述整句，AI 自动转写并逐词高亮漏词与多词'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/90"
            role="tablist"
            aria-label="听写方式切换"
          >
            <button
              type="button"
              role="tab"
              aria-selected={answerMode === 'type'}
              onClick={() => setAnswerMode('type')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                answerMode === 'type'
                  ? 'bg-white dark:bg-[#1A1F2E] text-indigo-600 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              打字听写
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={answerMode === 'voice'}
              onClick={() => setAnswerMode('voice')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                answerMode === 'voice'
                  ? 'bg-white dark:bg-[#1A1F2E] text-indigo-600 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              语音复述
            </button>
          </div>
        </div>
      </div>

      {/* Masked Shape Bars Stage (Shared by Type & Voice Retell — hover or press-and-hold to peek!) */}
      <div className="space-y-2">
        <div
          className="p-5 rounded-xl bg-slate-50 dark:bg-[#171B28] border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-2 min-h-[92px]"
          data-testid="dictation-blocks"
        >
          {tokens.map((token) => {
            const isCurrent = answerMode === 'type' && token.index === activeIndex;
            const isPeeking = peekingAll || peekingIdx === token.index;

            if (answerMode === 'type' && token.revealed) {
              return (
                <span
                  key={token.index}
                  className={`px-2 py-1 rounded-md text-base font-medium ${
                    token.hinted
                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  {token.raw}
                </span>
              );
            }

            const widthPx = Math.max(44, Math.min(132, token.clean.length * 11 + 20));
            return (
              <button
                key={token.index}
                type="button"
                style={{ minWidth: `${widthPx}px` }}
                onMouseEnter={() => setPeekingIdx(token.index)}
                onMouseLeave={() => setPeekingIdx(null)}
                onPointerDown={() => setPeekingIdx(token.index)}
                onPointerUp={() => setPeekingIdx(null)}
                onBlur={() => setPeekingIdx(null)}
                className={`inline-flex items-center justify-center px-2 h-8 rounded-md text-xs font-mono-tabular transition-colors cursor-help ${
                  isPeeking
                    ? 'bg-amber-500/15 border border-amber-400/70 text-amber-900 dark:text-amber-200 font-sans text-sm font-medium'
                    : isCurrent
                    ? 'bg-indigo-100 dark:bg-indigo-500/25 border border-indigo-400 dark:border-indigo-400 text-indigo-700 dark:text-indigo-200'
                    : 'bg-slate-200/90 dark:bg-slate-800 text-slate-400/50 dark:text-slate-600 select-none'
                }`}
                aria-label={`第 ${token.index + 1} 个待听写单词，共 ${token.clean.length} 个字母，悬停或按住可偷看`}
              >
                {isPeeking ? token.raw : isCurrent ? `${token.clean.length} 字母` : '•••'}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onPointerDown={() => setPeekingAll(true)}
            onPointerUp={() => setPeekingAll(false)}
            onPointerLeave={() => setPeekingAll(false)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 select-none"
          >
            <Eye className="h-3.5 w-3.5" />
            按住偷看整句原词
          </button>

          {answerMode === 'type' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTokens((prev) => revealNextHint(prev));
                  inputRef.current?.focus();
                }}
                disabled={progress.isComplete}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Eye className="h-3.5 w-3.5" />
                提示下词 (Tab)
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                aria-label="重置当前句子听写"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mode 1: Keyboard Typing Input */}
      {answerMode === 'type' ? (
        progress.isComplete ? (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>本句听写完成！独立正确率 {progress.accuracyPercent}%</span>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap shrink-0"
            >
              再听写一次
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="dictation-word-input" className="sr-only">
              输入当前听到的单词
            </label>
            <input
              ref={inputRef}
              id="dictation-word-input"
              type="text"
              value={inputValue}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="输入你听到的当前单词（拼对自动解锁，按 Tab 显示提示）..."
              autoComplete="off"
              spellCheck={false}
              className={`w-full px-4 py-3 rounded-xl border text-base bg-white dark:bg-[#11141E] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                wrongShake
                  ? 'border-rose-400 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:border-indigo-500 focus:ring-indigo-500/25'
              }`}
            />
            {wrongShake && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                拼写还不完全匹配，再听一遍原声或按 Tab 查看当前词。
              </p>
            )}
          </div>
        )
      ) : (
        /* Mode 2: Voice Retell (ASR + Word-Level LCS Diff) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50/70 dark:bg-[#171B28] border border-slate-200/80 dark:border-slate-800">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                盲听后语音复述整句
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                说完后由 Gemini 自动转写并与原句逐词比对
              </p>
            </div>

            {isRecording ? (
              <button
                type="button"
                onClick={stopVoiceRetell}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                停止复述 ({recordSec.toFixed(1)}s)
              </button>
            ) : (
              <button
                type="button"
                onClick={startVoiceRetell}
                disabled={isTranscribing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isTranscribing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mic className="h-3.5 w-3.5" />
                )}
                {isTranscribing ? '正在转写并逐词校验...' : '开始语音复述'}
              </button>
            )}
          </div>

          {/* Also allow typing/pasting a full-sentence retell check for quiet environments */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualRetellInput.trim()) return;
              evaluateRetellTranscript(manualRetellInput.trim());
              setManualRetellInput('');
            }}
            className="flex items-center gap-2"
          >
            <label htmlFor="retell-full-input" className="sr-only">
              整句默写校验
            </label>
            <input
              id="retell-full-input"
              type="text"
              value={manualRetellInput}
              onChange={(e) => setManualRetellInput(e.target.value)}
              placeholder="不方便开口时，也可以整句默写后回车直接做逐词 Diff 校验..."
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11141E] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!manualRetellInput.trim()}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              逐词校验
            </button>
          </form>

          {voiceError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{voiceError}</p>
          )}

          {/* Latest Voice Retell Diff Result */}
          {latestRetell && (
            <div
              className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] space-y-3"
              data-testid="retell-diff-result"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    逐词比对结果 · 匹配度 {latestRetell.evaluation.accuracyPercent}%
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-emerald-700 dark:text-emerald-300">
                    命中 {latestRetell.evaluation.matchedCount}
                  </span>
                  <span className="text-rose-700 dark:text-rose-300">
                    漏词 {latestRetell.evaluation.missingCount}
                  </span>
                  {latestRetell.evaluation.extraCount > 0 && (
                    <span className="text-amber-700 dark:text-amber-300">
                      多词 {latestRetell.evaluation.extraCount}
                    </span>
                  )}
                </div>

                {latestRetell.audioUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const clip = new Audio(latestRetell.audioUrl);
                      clip.play().catch(() => {});
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    回放复述录音
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 leading-relaxed">
                {latestRetell.evaluation.items.map((item, idx) => (
                  <span
                    key={`${item.word}-${idx}`}
                    className={`px-2 py-0.5 rounded-md text-sm font-medium ${
                      item.status === 'match'
                        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                        : item.status === 'missing'
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 underline decoration-dashed underline-offset-4'
                        : 'bg-amber-500/15 text-amber-800 dark:text-amber-200 line-through'
                    }`}
                  >
                    {item.word}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
