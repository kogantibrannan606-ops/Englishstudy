import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client required for Gemini 3.8 TTS speechMetadata / speechConfig
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
]);

const ALLOWED_MEDIA_MIMES = new Set([
  ...ALLOWED_AUDIO_MIMES,
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const MAX_AUDIO_BASE64_CHARS = 24 * 1024 * 1024; // ~18MB binary ceiling

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: '尚未配置 GEMINI_API_KEY，请在 Settings > Secrets 中添加后重试。',
    });
    return false;
  }
  return true;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API 密钥无效或权限不足，请在 Settings > Secrets 中检查密钥配置。',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: '当前 AI 请求配额已达上限，请稍后再试或在 Settings > Secrets 中切换付费密钥。',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message: 'AI 模型当前处于短暂高峰期，请几秒后重试。',
    };
  }
  // Avoid leaking raw JSON error envelopes to the UI
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return {
        status: typeof parsed.error.code === 'number' ? parsed.error.code : 500,
        message: parsed.error.message,
      };
    }
  } catch {
    // Plain text message
  }
  return { status: 500, message: raw || 'AI 请求失败，请稍后重试。' };
}

function parseJsonResponse<T>(text: string | undefined, fallbackError: string): T {
  const cleaned = (text ?? '').trim();
  if (!cleaned) {
    throw new Error(fallbackError);
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      return JSON.parse(match[0]) as T;
    }
    throw new Error(fallbackError);
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // 1. Craft: Rewrite native-language intent into Natural / Casual / Formal idiomatic English
  app.post('/api/ai/craft', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const sourceText = String(req.body?.sourceText || '').trim();
    if (!sourceText || sourceText.length > 1000) {
      res.status(400).json({ error: '请输入 1 至 1000 字的表达内容。' });
      return;
    }

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Rewrite the following thought into authentic, idiomatic spoken English (NOT literal word-for-word translation) in three distinct styles: "natural" (自然日常), "casual" (地道口语), and "formal" (职场正式).
Input: "${sourceText}"`,
        config: {
          systemInstruction:
            'You are Enjoy Craft, an expert native English communication coach. Produce natural, speakable English sentences that learners can shadow aloud. Provide concise pronunciation rhythm notes and key idiomatic phrases in Chinese.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              natural: {
                type: Type.OBJECT,
                properties: {
                  english: { type: Type.STRING },
                  pronunciationNotes: { type: Type.STRING },
                  keyPhrases: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        phrase: { type: Type.STRING },
                        meaning: { type: Type.STRING },
                      },
                      required: ['phrase', 'meaning'],
                    },
                  },
                },
                required: ['english', 'pronunciationNotes', 'keyPhrases'],
              },
              casual: {
                type: Type.OBJECT,
                properties: {
                  english: { type: Type.STRING },
                  pronunciationNotes: { type: Type.STRING },
                  keyPhrases: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        phrase: { type: Type.STRING },
                        meaning: { type: Type.STRING },
                      },
                      required: ['phrase', 'meaning'],
                    },
                  },
                },
                required: ['english', 'pronunciationNotes', 'keyPhrases'],
              },
              formal: {
                type: Type.OBJECT,
                properties: {
                  english: { type: Type.STRING },
                  pronunciationNotes: { type: Type.STRING },
                  keyPhrases: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        phrase: { type: Type.STRING },
                        meaning: { type: Type.STRING },
                      },
                      required: ['phrase', 'meaning'],
                    },
                  },
                },
                required: ['english', 'pronunciationNotes', 'keyPhrases'],
              },
            },
            required: ['natural', 'casual', 'formal'],
          },
        },
      }));

      const parsed = parseJsonResponse<Record<string, unknown>>(
        response.text,
        'Craft 改写返回格式异常'
      );
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Pronunciation Assessment: Multimodal audio + referenceText -> 4 dimensions + word/phoneme scores + pitch contours
  app.post('/api/ai/assess', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const referenceText = String(req.body?.referenceText || '').trim();
    const audioBase64 = String(req.body?.audioBase64 || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/webm').split(';')[0].trim();

    if (!referenceText || referenceText.length > 1500 || !audioBase64) {
      res.status(400).json({ error: '缺少参考文本或录音音频数据（文本上限 1500 字符）。' });
      return;
    }
    if (audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
      res.status(413).json({ error: '录音文件过大，请控制在单句或短段落内重试。' });
      return;
    }
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
      res.status(400).json({ error: '不支持的录音音频格式。' });
      return;
    }

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: `Evaluate the learner's English pronunciation in this audio recording against the reference sentence:
Reference sentence: "${referenceText}"

Provide an accurate, honest, phoneme-level pronunciation assessment:
1. Score 0-100 for pronunciationScore, accuracyScore, fluencyScore, completenessScore, prosodyScore.
2. For EVERY word in the reference sentence (in exact order), give its word text, American IPA (e.g. /ˈfɑːloʊ/), accuracy score (0-100), errorType ("None" | "Mispronunciation" | "Omission" | "Insertion" | "Monotone"), a plain-language Chinese coaching tip explaining mouth/tongue/stress adjustment, and phoneme-level scores array.
3. Provide 16 normalized pitch contour values (15 to 88) for nativePitch (expected natural American English intonation) and userPitch (the learner's observed intonation), plus an intonationTip and summaryTip in Chinese.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are Enjoy Pronunciation Coach, a strict yet encouraging phonetics specialist. Listen carefully to the uploaded audio. If the audio is silent or omits words, score completeness and those words low honestly. All coaching tips must be concise, actionable Chinese.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              pronunciationScore: { type: Type.INTEGER },
              accuracyScore: { type: Type.INTEGER },
              fluencyScore: { type: Type.INTEGER },
              completenessScore: { type: Type.INTEGER },
              prosodyScore: { type: Type.INTEGER },
              intonationTip: { type: Type.STRING },
              summaryTip: { type: Type.STRING },
              nativePitch: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
              userPitch: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
              words: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    ipa: { type: Type.STRING },
                    score: { type: Type.INTEGER },
                    errorType: { type: Type.STRING },
                    tip: { type: Type.STRING },
                    phonemes: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          phoneme: { type: Type.STRING },
                          score: { type: Type.INTEGER },
                        },
                        required: ['phoneme', 'score'],
                      },
                    },
                  },
                  required: ['word', 'ipa', 'score', 'errorType', 'tip', 'phonemes'],
                },
              },
            },
            required: [
              'pronunciationScore',
              'accuracyScore',
              'fluencyScore',
              'completenessScore',
              'prosodyScore',
              'intonationTip',
              'summaryTip',
              'nativePitch',
              'userPitch',
              'words',
            ],
          },
        },
      }));

      const parsed = parseJsonResponse<Record<string, unknown>>(
        response.text,
        '发音评估解析失败'
      );
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. AI Sentence Breakdown & Phrasing Explanation
  app.post('/api/ai/explain', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const sentence = String(req.body?.sentence || '').trim();
    const context = String(req.body?.context || '').trim();
    if (!sentence || sentence.length > 1500) {
      res.status(400).json({ error: '请提供 1 至 1500 字符以内需要讲解的句子。' });
      return;
    }
    const safeContext = context.slice(0, 300);

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this English sentence for a Chinese learner practicing shadowing:
Sentence: "${sentence}"
${safeContext ? `Context: "${safeContext}"` : ''}
Return natural Chinese translation, thought-group phrasing with "/" slashes for pausing/shadowing, 2-3 clear grammar/structure points, 2-4 key expressions with IPA and usage, and a brief cultural/tone note.`,
        config: {
          systemInstruction:
            'You are Enjoy AI Tutor. Explain real spoken English clearly in Chinese without dry textbook jargon. Focus on clause structure, rhythm/chunking, and practical reuse.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sentence: { type: Type.STRING },
              translation: { type: Type.STRING },
              phrasing: { type: Type.STRING },
              grammarPoints: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['label', 'explanation'],
                },
              },
              keyExpressions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    phrase: { type: Type.STRING },
                    ipa: { type: Type.STRING },
                    meaning: { type: Type.STRING },
                    usage: { type: Type.STRING },
                  },
                  required: ['phrase', 'meaning', 'usage'],
                },
              },
              culturalNote: { type: Type.STRING },
            },
            required: ['sentence', 'translation', 'phrasing', 'grammarPoints', 'keyExpressions'],
          },
        },
      }));

      const parsed = parseJsonResponse<Record<string, unknown>>(
        response.text,
        'AI 句法讲解解析失败'
      );
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Contextual Word / Phrase Lookup (supports multiple explanation languages)
  app.post('/api/ai/lookup', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const word = String(req.body?.word || '').trim();
    const contextSentence = String(req.body?.contextSentence || '').trim();
    const targetLang = String(req.body?.targetLang || 'zh-CN').slice(0, 16);
    if (!word || word.length > 120) {
      res.status(400).json({ error: '请提供 120 字符以内要查询的单词或短语。' });
      return;
    }
    const safeContextSentence = contextSentence.slice(0, 1500);
    const langLabels: Record<string, string> = {
      'zh-CN': 'Simplified Chinese (简体中文)',
      en: 'clear learner English',
      ja: 'Japanese (日本語)',
      ko: 'Korean (한국어)',
      es: 'Spanish (Español)',
      fr: 'French (Français)',
    };
    const targetLangName = langLabels[targetLang] || langLabels['zh-CN'];

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Look up the English word/phrase "${word}" specifically in the context of:
"${safeContextSentence || word}"
Provide American IPA, part of speech, exact contextual meaning in ${targetLangName} (put this in "meaningZh"), concise English learner definition ("meaningEn"), a short note in ${targetLangName} on how it works in this sentence ("contextualNote"), 3 common collocations, and 2 practical spoken example sentences with translations in ${targetLangName} ("zh").`,
        config: {
          systemInstruction:
            `You are Enjoy Contextual Dictionary. Always prioritize the meaning used in the given context sentence, and write learner explanations in ${targetLangName}.`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              word: { type: Type.STRING },
              ipa: { type: Type.STRING },
              partOfSpeech: { type: Type.STRING },
              meaningZh: { type: Type.STRING },
              meaningEn: { type: Type.STRING },
              contextualNote: { type: Type.STRING },
              collocations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              examples: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    en: { type: Type.STRING },
                    zh: { type: Type.STRING },
                  },
                  required: ['en', 'zh'],
                },
              },
            },
            required: [
              'word',
              'ipa',
              'partOfSpeech',
              'meaningZh',
              'meaningEn',
              'contextualNote',
              'collocations',
              'examples',
            ],
          },
        },
      }));

      const parsed = parseJsonResponse<Record<string, unknown>>(
        response.text,
        '词典查询解析失败'
      );
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4b. Fast Speech-to-Text for Dictation Voice Retell & Craft Voice Input
  app.post('/api/ai/speech-to-text', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const audioBase64 = String(req.body?.audioBase64 || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/webm').split(';')[0].trim();
    const languageHint = String(req.body?.languageHint || 'en').slice(0, 16);

    if (!audioBase64) {
      res.status(400).json({ error: '缺少语音录音数据。' });
      return;
    }
    if (audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
      res.status(413).json({ error: '语音片段过长，请控制在 60 秒以内。' });
      return;
    }
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
      res.status(400).json({ error: '不支持的录音音频格式。' });
      return;
    }

    const promptText =
      languageHint === 'zh'
        ? 'Transcribe the spoken Chinese (or mixed Chinese and English) accurately with natural punctuation. Output ONLY the transcript text.'
        : 'Transcribe the spoken English accurately with punctuation. Do not add commentary; output ONLY the transcript text.';

    try {
      const resp = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              { text: promptText },
            ],
          },
        })
      );

      const text = (resp.text || '').trim();
      if (!text) {
        res.status(422).json({ error: '未识别出清晰的语音内容，请靠近麦克风重试。' });
        return;
      }
      res.json({ text });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. AI Audio Transcription & Sentence Alignment (for local imported audio/video)
  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const audioBase64 = String(req.body?.audioBase64 || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/mp3').split(';')[0].trim();
    const rawDuration = Number(req.body?.durationSec);
    const durationSec = Number.isFinite(rawDuration)
      ? Math.min(7200, Math.max(0.5, rawDuration))
      : 30;

    if (!audioBase64) {
      res.status(400).json({ error: '缺少待转写的音频数据。' });
      return;
    }
    if (audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
      res.status(413).json({ error: '音视频文件过大，请上传 18MB 以内的片段。' });
      return;
    }
    if (!ALLOWED_MEDIA_MIMES.has(mimeType)) {
      res.status(400).json({ error: '不支持的音视频格式，请上传 MP3/WAV/M4A/WEBM/MP4 文件。' });
      return;
    }

    try {
      // Step 1: High-accuracy transcription with gemini-3.5-transcribe
      const transcribeResp = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              { text: 'Transcribe this English audio accurately with punctuation.' },
            ],
          },
        })
      );

      const rawTranscript = (transcribeResp.text || '').trim();
      if (!rawTranscript) {
        res.status(422).json({ error: '未能从音频中识别出清晰语音内容。' });
        return;
      }

      // Step 2: Segment into shadowable timed sentences + natural Chinese translations
      const alignResp = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Split the following transcript (total audio duration: ${durationSec.toFixed(1)} seconds) into short, shadowable single sentences with proportional startSec and endSec timestamps and natural Chinese translations:
"${rawTranscript}"`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                segments: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      startSec: { type: Type.NUMBER },
                      endSec: { type: Type.NUMBER },
                      text: { type: Type.STRING },
                      translation: { type: Type.STRING },
                    },
                    required: ['startSec', 'endSec', 'text', 'translation'],
                  },
                },
              },
              required: ['segments'],
            },
          },
        })
      );

      const parsed = parseJsonResponse<{
        segments: { startSec: number; endSec: number; text: string; translation: string }[];
      }>(alignResp.text, '字幕对齐解析失败');

      res.json({
        transcript: rawTranscript,
        segments: parsed.segments.map((seg, idx) => ({
          id: `tr-${Date.now()}-${idx + 1}`,
          index: idx,
          startSec: Number(Math.max(0, seg.startSec).toFixed(2)),
          endSec: Number(Math.max(seg.startSec + 0.6, seg.endSec).toFixed(2)),
          text: seg.text,
          translation: seg.translation,
        })),
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 6. Natural Text-to-Speech via Gemini 3.8 Flash Lite TTS (returns WAV data URL)
  app.post('/api/ai/tts', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const text = String(req.body?.text || '').trim();
    const requestedVoice = String(req.body?.voiceName || 'Kore');
    const style = String(req.body?.style || 'Natural, clear American English speaker').slice(0, 200);
    const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
    const voiceName = allowedVoices.has(requestedVoice) ? requestedVoice : 'Kore';

    if (!text || text.length > 1200) {
      res.status(400).json({ error: '朗读文本不能为空且不超过 1200 字符。' });
      return;
    }

    try {
      const response = await withRetry(() =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: { style },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        })
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: '语音合成未返回音频流。' });
        return;
      }

      // Unary Gemini 3.8 TTS returns a complete RIFF WAV file (24kHz mono 16-bit)
      res.json({
        audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
        voiceName,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 7. AI Scenario Conversation Partner
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    const systemPrompt = String(
      req.body?.systemPrompt || 'You are a friendly English conversation partner.'
    ).slice(0, 1200);
    const messages: unknown[] = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const userMessage = String(req.body?.userMessage || '').trim();

    if (!userMessage || userMessage.length > 1000) {
      res.status(400).json({ error: '请输入 1 至 1000 字符以内你想说的英语句子。' });
      return;
    }

    try {
      const historyText = messages
        .slice(-8)
        .filter(
          (m: unknown): m is { role: unknown; text: unknown } =>
            Boolean(m && typeof m === 'object' && 'role' in m && 'text' in m)
        )
        .map((m: { role: unknown; text: unknown }) => {
          const speaker = m.role === 'user' ? 'Learner' : 'Partner';
          const safeText = String(m.text || '').slice(0, 500);
          return `${speaker}: ${safeText}`;
        })
        .join('\n');

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${historyText ? `Recent conversation:\n${historyText}\n\n` : ''}Learner's latest message: "${userMessage}"

Respond naturally in character (1-3 sentences) to keep the conversation flowing. Also provide a Chinese translation of your reply, an optional more idiomatic way the learner could have phrased their message ("betterExpression"), and a brief encouraging Chinese coaching tip ("feedback").`,
          config: {
            systemInstruction: `${systemPrompt} Always keep replies concise, natural, and conversational.`,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                translation: { type: Type.STRING },
                betterExpression: { type: Type.STRING },
                feedback: { type: Type.STRING },
                suggestedReplies: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['reply', 'translation', 'betterExpression', 'feedback', 'suggestedReplies'],
            },
          },
        })
      );

      const parsed = parseJsonResponse<Record<string, unknown>>(
        response.text,
        'AI 对话解析失败'
      );
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Mount Vite middleware in development or serve built dist/ in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Enjoy Web Studio server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Enjoy server:', err);
  process.exit(1);
});
