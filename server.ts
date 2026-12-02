import express from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProd = process.env.NODE_ENV === 'production';
const PORT = parseInt(process.env.PORT || '3000', 10);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Initialize Gemini AI SDK (server-side only)
  let ai: GoogleGenAI | null = null;
  if (process.env.GEMINI_API_KEY) {
    try {
      ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    } catch (e) {
      console.warn('Gemini AI initialization skipped:', e);
    }
  }

  // Helper: exact fixed feedback sentences from Section 7 table
  function getSection7Fallback(
    situation: 'success' | 'almost' | 'many_differ' | 'no_speech',
    diffWord?: string
  ) {
    switch (situation) {
      case 'success':
        return {
          feedbackMessage: 'Perfect! I understood you clearly.',
          koreanTip: '정확하게 알아들었어요!',
          rating: 5,
        };
      case 'almost':
        return {
          feedbackMessage: diffWord
            ? `Good job! Try saying "${diffWord}" again.`
            : 'Good job! Try saying that word again.',
          koreanTip: diffWord
            ? `"${diffWord}"를 한 번 더 말해봐요.`
            : '빠진 단어를 한 번 더 말해봐요.',
          rating: 4,
        };
      case 'many_differ':
        return {
          feedbackMessage: 'Nice try! Listen and read again.',
          koreanTip: '잘했어요! 듣고 다시 읽어봐요.',
          rating: 3,
        };
      case 'no_speech':
      default:
        return {
          feedbackMessage: "I couldn't hear you clearly! Tap the mic and try again.",
          koreanTip: '목소리를 듣지 못했어요! 마이크를 누르고 다시 말해봐요.',
          rating: 0,
        };
    }
  }

  // API endpoint: Evaluate Student's Read Aloud
  app.post('/api/evaluate-reading', async (req, res) => {
    try {
      const {
        targetSentence,
        studentTranscript = '',
        situation: clientSituation,
        diffWord,
        keyWords = [],
      } = req.body;

      if (!targetSentence) {
        return res.status(400).json({ error: 'targetSentence is required' });
      }

      // Target sentence tokens
      const targetTokens = new Set<string>(
        targetSentence
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean)
      );
      const validKeyWords = (keyWords || []).filter((w: string) =>
        w
          .toLowerCase()
          .split(/\s+/)
          .every((tok) => targetTokens.has(tok))
      );

      const situation: 'success' | 'almost' | 'many_differ' | 'no_speech' =
        clientSituation && ['success', 'almost', 'many_differ', 'no_speech'].includes(clientSituation)
          ? clientSituation
          : (studentTranscript || '').trim()
            ? 'many_differ'
            : 'no_speech';

      const fallback = getSection7Fallback(situation, diffWord);

      if (situation === 'no_speech') {
        return res.json({
          practiceWords: validKeyWords.slice(0, 2),
          feedbackMessage: fallback.feedbackMessage,
          koreanTip: fallback.koreanTip,
          rating: fallback.rating,
          allWordsMatched: false,
          source: 'table',
        });
      }

      // If Gemini AI client is available, generate Section 7 feedback
      if (ai) {
        try {
          const situationGuidance =
            situation === 'success'
              ? `Situation: "Success (all words match)". Example from table: English: "Perfect! I understood you clearly." / Korean: "정확하게 알아들었어요!"`
              : situation === 'almost'
                ? `Situation: "Almost (1-2 words missing or different)". The missing/different word is "${diffWord || ''}". Example from table: English: "Good job! Try saying \\"${diffWord || 'that word'}\\" again." / Korean: "\\"${diffWord || '그 단어'}\\"를 한 번 더 말해봐요." You MUST include the exact word "${diffWord || ''}" in both feedbackMessage and koreanTip.`
                : `Situation: "Many words differ". Example from table: English: "Nice try! Listen and read again." / Korean: "잘했어요! 듣고 다시 읽어봐요."`;

          const prompt = `You are a warm, encouraging English reading coach for a 5th-6th grade elementary school student in South Korea (CEFR A1 level).
Target sentence: "${targetSentence}"
Student's recognized speech: "${studentTranscript}"
${situationGuidance}

Generate one short, friendly English feedback sentence ("feedbackMessage") and its matching short Korean sentence ("koreanTip") closely following the Section 7 example above (keep it simple, encouraging, and concise).
Respond ONLY with valid JSON: {"feedbackMessage": "...", "koreanTip": "..."}.`;

          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
            },
          });

          if (response.text) {
            const parsed = JSON.parse(response.text.trim());
            const feedbackMessage =
              typeof parsed.feedbackMessage === 'string' && parsed.feedbackMessage.trim()
                ? parsed.feedbackMessage.trim()
                : fallback.feedbackMessage;
            const koreanTip =
              typeof parsed.koreanTip === 'string' && parsed.koreanTip.trim()
                ? parsed.koreanTip.trim()
                : fallback.koreanTip;

            // Ensure 'almost' keeps the target diffWord visible
            const hasDiffWord =
              situation !== 'almost' ||
              !diffWord ||
              feedbackMessage.toLowerCase().includes(diffWord.toLowerCase());

            return res.json({
              practiceWords: validKeyWords.slice(0, 2),
              feedbackMessage: hasDiffWord ? feedbackMessage : fallback.feedbackMessage,
              koreanTip: hasDiffWord ? koreanTip : fallback.koreanTip,
              rating: fallback.rating,
              allWordsMatched: situation === 'success',
              source: 'gemini',
            });
          }
        } catch {
          // Graceful fallback to Section 7 fixed table if Gemini does not respond
        }
      }

      return res.json({
        practiceWords: validKeyWords.slice(0, 2),
        feedbackMessage: fallback.feedbackMessage,
        koreanTip: fallback.koreanTip,
        rating: fallback.rating,
        allWordsMatched: situation === 'success',
        source: 'fallback_table',
      });
    } catch (err: any) {
      console.error('Reading evaluation error:', err);
      res.status(500).json({ error: 'Failed to evaluate reading' });
    }
  });

  // Mount Vite or serve static assets
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Readively server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
