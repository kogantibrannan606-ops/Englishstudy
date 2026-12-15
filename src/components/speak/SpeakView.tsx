import React, { useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Send,
  Volume2,
} from 'lucide-react';
import type { MediaItem, SpeakMessage, SpeakScenario } from '../../types/enjoy';
import { fetchTtsAudioUrl, requestSpeakReply } from '../../services/api';
import { splitTextIntoSegments } from '../../engine/assessment';

interface SpeakViewProps {
  scenarios: SpeakScenario[];
  onSendToStudio: (media: MediaItem) => void;
}

export const SpeakView: React.FC<SpeakViewProps> = ({
  scenarios,
  onSendToStudio,
}) => {
  const [activeScenario, setActiveScenario] = useState<SpeakScenario>(scenarios[0]);
  const [messages, setMessages] = useState<SpeakMessage[]>([
    {
      id: 'init-1',
      role: 'assistant',
      text: scenarios[0].openingMessage,
      translation: scenarios[0].openingTranslation,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>(
    scenarios[0].suggestedReplies
  );
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectScenario = (sc: SpeakScenario) => {
    setActiveScenario(sc);
    setMessages([
      {
        id: `init-${sc.id}`,
        role: 'assistant',
        text: sc.openingMessage,
        translation: sc.openingTranslation,
        createdAt: new Date().toISOString(),
      },
    ]);
    setSuggestions(sc.suggestedReplies);
    setInputText('');
    setError(null);
  };

  const speakSentence = async (text: string) => {
    try {
      const url = await fetchTtsAudioUrl(text, 'Puck');
      const audio = new Audio(url);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'en-US';
        window.speechSynthesis.speak(utter);
      }
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? inputText).trim();
    if (!content || isSending) return;

    const userMsg: SpeakMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: content,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInputText('');
    setIsSending(true);
    setError(null);

    try {
      const resp = await requestSpeakReply({
        systemPrompt: activeScenario.systemPrompt,
        messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        userMessage: content,
      });

      const updatedUserMsg: SpeakMessage = {
        ...userMsg,
        betterExpression: resp.betterExpression,
        feedback: resp.feedback,
      };
      const aiMsg: SpeakMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: resp.reply,
        translation: resp.translation,
        createdAt: new Date().toISOString(),
      };

      setMessages([...messages, updatedUserMsg, aiMsg]);
      if (resp.suggestedReplies?.length) {
        setSuggestions(resp.suggestedReplies);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '对话请求失败，请重试。');
    } finally {
      setIsSending(false);
    }
  };

  const practiceExpressionInStudio = (english: string) => {
    const segments = splitTextIntoSegments(english, '', `spk-${Date.now()}`);
    onSendToStudio({
      id: `media-speak-${Date.now()}`,
      title: `对话跟读 · ${activeScenario.title}`,
      subtitle: '来自 AI 场景对话的地道表达',
      sourceLabel: 'AI 对话',
      kind: 'craft',
      language: 'EN',
      durationSec: Math.ceil(segments.reduce((acc, s) => Math.max(acc, s.endSec), 4)),
      voiceName: 'Puck',
      lastSegmentIndex: 0,
      lastMode: 'shadowing',
      updatedAt: new Date().toISOString(),
      segments,
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          AI 场景对话练习
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          在真实生活与职场场景里开口用英语，每一句都会收到母语者的自然改写与跟读入口。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Scenario Picker (4 cols) */}
        <div className="lg:col-span-4 space-y-3">
          {scenarios.map((sc) => {
            const active = sc.id === activeScenario.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => selectScenario(sc)}
                className={`w-full text-left p-4 rounded-xl border transition-colors space-y-1 ${
                  active
                    ? 'border-indigo-400 dark:border-indigo-500 bg-indigo-50/50 dark:bg-indigo-500/10'
                    : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {sc.role} · {sc.level}
                </p>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {sc.title}
                </h2>
              </button>
            );
          })}
        </div>

        {/* Conversation Stage (8 cols) */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] flex flex-col min-h-[540px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {activeScenario.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                对话伙伴：{activeScenario.role}
              </p>
            </div>
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                } space-y-1.5`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-1.5 ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-[#1A1F2E] text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.translation && (
                    <p
                      className={`text-xs ${
                        msg.role === 'user'
                          ? 'text-indigo-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {msg.translation}
                    </p>
                  )}
                  {msg.role === 'assistant' && (
                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => speakSentence(msg.text)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        听原音
                      </button>
                      <button
                        type="button"
                        onClick={() => practiceExpressionInStudio(msg.text)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        送去跟读
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Natural Coaching Tip on User's Message */}
                {msg.role === 'user' && msg.betterExpression && (
                  <div className="max-w-[85%] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#171B28] border border-slate-200/80 dark:border-slate-800 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        更地道表达
                      </span>
                      <button
                        type="button"
                        onClick={() => practiceExpressionInStudio(msg.betterExpression!)}
                        className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                      >
                        送入工作室跟读
                      </button>
                    </div>
                    <p className="font-medium text-slate-800 dark:text-slate-100">
                      {msg.betterExpression}
                    </p>
                    {msg.feedback && (
                      <p className="text-slate-500 dark:text-slate-400">{msg.feedback}</p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Suggested Replies + Input Bar */}
          <div className="p-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3 bg-slate-50/60 dark:bg-[#11141E]">
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {suggestions.slice(0, 3).map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendMessage(s)}
                    disabled={isSending}
                    className="text-left text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex items-center gap-2.5"
            >
              <label htmlFor="speak-message-input" className="sr-only">
                输入英文回复
              </label>
              <input
                id="speak-message-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="用英文输入你的回复，或直接点击上方参考句..."
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={isSending || !inputText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                发送
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
