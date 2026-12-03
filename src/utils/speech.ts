import { ReadingFeedback, ReadingSituation } from '../types';

export const NORMAL_SPEECH_RATE = 0.9;
export const SLOW_SPEECH_RATE = 0.7;

let currentUtterance: SpeechSynthesisUtterance | null = null;
let currentOnEnd: (() => void) | null = null;

function clearActiveUtterance(invokeEnd: boolean) {
  const cb = currentOnEnd;
  currentUtterance = null;
  currentOnEnd = null;
  if (invokeEnd && cb) {
    cb();
  }
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  clearActiveUtterance(true);
}

export function speakText(
  text: string,
  options?: {
    rate?: number;
    pitch?: number;
    onStart?: () => void;
    onEnd?: () => void;
    onBoundary?: (charIndex: number) => void;
  }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options?.onEnd?.();
    return false;
  }
  stopSpeaking();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = options?.rate ?? NORMAL_SPEECH_RATE;
  utterance.pitch = options?.pitch ?? 1.0;

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith('en-us') &&
        (v.name.includes('Natural') ||
          v.name.includes('Google') ||
          v.name.includes('Samantha') ||
          v.name.includes('Jenny') ||
          v.name.includes('Daniel'))
    ) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ||
    voices.find((v) => v.lang.startsWith('en'));

  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    currentUtterance = null;
    currentOnEnd = null;
    options?.onEnd?.();
  };

  currentOnEnd = finish;
  if (options?.onStart) utterance.onstart = options.onStart;
  utterance.onend = finish;
  utterance.onerror = finish;
  if (options?.onBoundary) {
    utterance.onboundary = (e) => {
      options.onBoundary?.(e.charIndex);
    };
  }

  currentUtterance = utterance;
  window.speechSynthesis.speak(utterance);
  return true;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER|DaumApps|BAND\/|BytedanceWebview|TikTok|Snapchat/i.test(ua);
}

export function isHttpsOrLocalhost(): boolean {
  if (typeof window === 'undefined') return true;
  return (
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}

export interface SpeechRecognitionController {
  stop: () => Promise<string>;
  abort: () => void;
  getTranscript: () => string;
  getError: () => string | null;
  isSupported: () => boolean;
}

export function startSpeechRecognition(callbacks: {
  onInterim: (text: string) => void;
  onFinal: (text: string, error: string | null) => void;
  onError: (error: string) => void;
  onEnd: () => void;
}): SpeechRecognitionController {
  const SpeechRecognition =
    typeof window !== 'undefined'
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;

  if (!SpeechRecognition) {
    callbacks.onError('not_supported');
    callbacks.onEnd();
    return {
      stop: async () => '',
      abort: () => {},
      getTranscript: () => '',
      getError: () => 'not_supported',
      isSupported: () => false,
    };
  }

  const recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = '';
  let latestInterim = '';
  let lastError: string | null = null;
  let hasEnded = false;
  let endResolve: ((value: string) => void) | null = null;

  const getBestTranscript = () => (finalTranscript || latestInterim).trim();

  recognition.onresult = (event: any) => {
    let interim = '';
    let accumulatedFinal = '';
    for (let i = 0; i < event.results.length; i++) {
      const transcript = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) {
        accumulatedFinal += (accumulatedFinal ? ' ' : '') + transcript.trim();
      } else {
        interim += (interim ? ' ' : '') + transcript.trim();
      }
    }
    if (accumulatedFinal) {
      finalTranscript = accumulatedFinal;
    }
    latestInterim = interim;
    callbacks.onInterim((finalTranscript + (interim ? ' ' + interim : '')).trim());
  };

  recognition.onerror = (event: any) => {
    const err = event.error || 'recognition_failed';
    lastError = err;
    callbacks.onError(err);
  };

  recognition.onend = () => {
    if (hasEnded) return;
    hasEnded = true;
    const best = getBestTranscript();
    callbacks.onFinal(best, lastError);
    callbacks.onEnd();
    if (endResolve) {
      endResolve(best);
      endResolve = null;
    }
  };

  try {
    recognition.start();
  } catch {
    lastError = 'start_failed';
    hasEnded = true;
    callbacks.onError('start_failed');
    callbacks.onEnd();
  }

  return {
    getTranscript: getBestTranscript,
    getError: () => lastError,
    isSupported: () => true,
    abort: () => {
      try {
        recognition.abort();
      } catch {}
    },
    stop: () =>
      new Promise<string>((resolve) => {
        if (hasEnded) {
          return resolve(getBestTranscript());
        }
        endResolve = resolve;
        try {
          recognition.stop();
        } catch {
          resolve(getBestTranscript());
        }
        setTimeout(() => {
          if (endResolve) {
            const best = getBestTranscript();
            endResolve(best);
            endResolve = null;
          }
        }, 2000);
      }),
  };
}

export interface AudioRecorderController {
  stop: () => Promise<string | null>;
  abort: () => void;
}

/**
 * Captures an in-memory audio Blob URL for temporary student replay.
 * Fails gracefully so SpeechRecognition is never blocked or interrupted.
 */
export function startAudioRecording(): AudioRecorderController {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    return {
      stop: async () => null,
      abort: () => {},
    };
  }

  let mediaRecorder: MediaRecorder | null = null;
  let mediaStream: MediaStream | null = null;
  const chunks: Blob[] = [];
  let aborted = false;
  let stopRequested = false;
  let finalized = false;

  const cleanupStream = () => {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      mediaStream = null;
    }
  };

  const buildBlobUrl = (): string | null => {
    if (chunks.length === 0) return null;
    try {
      const mimeType = mediaRecorder?.mimeType || chunks[0]?.type || 'audio/webm';
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size === 0) return null;
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  };

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      if (aborted || stopRequested) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
        return;
      }
      mediaStream = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedType = preferredTypes.find((type) => {
        try {
          return MediaRecorder.isTypeSupported(type);
        } catch {
          return false;
        }
      });

      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      mediaRecorder = recorder;
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };
      recorder.start(250);
    })
    .catch(() => {
      cleanupStream();
    });

  return {
    abort: () => {
      aborted = true;
      try {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
      } catch {}
      cleanupStream();
    },
    stop: () =>
      new Promise<string | null>((resolve) => {
        stopRequested = true;
        if (aborted || !mediaRecorder || mediaRecorder.state === 'inactive') {
          cleanupStream();
          return resolve(buildBlobUrl());
        }

        const finish = () => {
          if (finalized) return;
          finalized = true;
          cleanupStream();
          resolve(buildBlobUrl());
        };

        mediaRecorder.onstop = finish;
        mediaRecorder.onerror = finish;
        try {
          mediaRecorder.stop();
        } catch {
          finish();
        }
        setTimeout(finish, 1200);
      }),
  };
}

interface WordToken {
  display: string;
  norm: string;
}

function tokenizeWords(text: string): WordToken[] {
  return (text || '')
    .trim()
    .split(/\s+/)
    .map((raw) => {
      const display = raw.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
      const norm = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
      return { display: display || raw, norm };
    })
    .filter((t) => t.norm.length > 0);
}

export interface WordComparisonResult {
  situation: ReadingSituation;
  diffWord?: string;
  matchedCount: number;
  targetCount: number;
  editDistance: number;
}

/**
 * Compares recognized text with the target sentence word by word
 * (ignoring capitalization and punctuation) using Levenshtein word alignment.
 */
export function compareReadingWords(
  targetSentence: string,
  recognizedText: string
): WordComparisonResult {
  const targetTokens = tokenizeWords(targetSentence);
  const spokenTokens = tokenizeWords(recognizedText);

  if (spokenTokens.length === 0) {
    return {
      situation: 'no_speech',
      matchedCount: 0,
      targetCount: targetTokens.length,
      editDistance: targetTokens.length,
    };
  }

  const n = targetTokens.length;
  const m = spokenTokens.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));

  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (targetTokens[i - 1].norm === spokenTokens[j - 1].norm) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] =
          1 +
          Math.min(
            dp[i - 1][j - 1], // substitution
            dp[i - 1][j], // deletion from target (missing word)
            dp[i][j - 1] // insertion in spoken
          );
      }
    }
  }

  // Backtrack to find exact matches and missing/different target words
  let i = n;
  let j = m;
  let matchedCount = 0;
  let extraCount = 0;
  const diffTargetWords: string[] = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && targetTokens[i - 1].norm === spokenTokens[j - 1].norm) {
      matchedCount++;
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      diffTargetWords.unshift(targetTokens[i - 1].display);
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      diffTargetWords.unshift(targetTokens[i - 1].display);
      i--;
    } else {
      extraCount++;
      j--;
    }
  }

  const editDistance = dp[n][m];
  let situation: ReadingSituation;
  let diffWord: string | undefined;

  if (editDistance === 0 || (diffTargetWords.length === 0 && extraCount <= 1)) {
    situation = 'success';
  } else if (editDistance <= 2 && matchedCount > 0 && diffTargetWords.length > 0) {
    situation = 'almost';
    diffWord = diffTargetWords[0];
  } else if (editDistance <= 2 && matchedCount > 0) {
    situation = 'almost';
    diffWord = targetTokens[0]?.display;
  } else {
    situation = 'many_differ';
  }

  return {
    situation,
    diffWord,
    matchedCount,
    targetCount: n,
    editDistance,
  };
}

export function getTableFeedback(
  situation: ReadingSituation,
  diffWord?: string
): { feedbackMessage: string; koreanTip: string; rating: number } {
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

/**
 * Evaluates student transcript against the target sentence.
 * Calls Gemini via backend following Section 7 feedback rules,
 * falling back to the fixed Section 7 table if AI is unavailable.
 */
export async function evaluateReading(
  targetSentence: string,
  studentTranscript: string,
  keyWords: string[]
): Promise<ReadingFeedback> {
  const comparison = compareReadingWords(targetSentence, studentTranscript);

  const targetTokens = new Set(
    targetSentence
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
  );
  const validKeyWords = keyWords.filter((w) =>
    w
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .every((tok) => targetTokens.has(tok))
  );

  // Immediately return table message if no speech was recognized
  if (comparison.situation === 'no_speech') {
    const table = getTableFeedback('no_speech');
    return {
      situation: 'no_speech',
      practiceWords: validKeyWords.slice(0, 2),
      feedbackMessage: table.feedbackMessage,
      koreanTip: table.koreanTip,
      rating: table.rating,
      allWordsMatched: false,
      studentTranscript: '',
      timestamp: Date.now(),
    };
  }

  const fallback = getTableFeedback(comparison.situation, comparison.diffWord);

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const res = await fetch('/api/evaluate-reading', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        targetSentence,
        studentTranscript,
        situation: comparison.situation,
        diffWord: comparison.diffWord,
        keyWords: validKeyWords,
      }),
    });

    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const rawWords: string[] = Array.isArray(data.practiceWords)
        ? data.practiceWords
        : validKeyWords;
      const sanitized = rawWords.filter((w) =>
        w
          .toLowerCase()
          .trim()
          .split(/\s+/)
          .every((tok) => targetTokens.has(tok))
      );
      const finalPracticeWords =
        validKeyWords.length > 0
          ? validKeyWords.slice(0, 2)
          : sanitized.length > 0
            ? sanitized.slice(0, 2)
            : Array.from(targetTokens)
                .filter(
                  (w) =>
                    !['a', 'an', 'the', 'is', 'in', 'on', 'at', 'to', 'he', 'she', 'it'].includes(w)
                )
                .slice(0, 2);

      return {
        situation: comparison.situation,
        diffWord: comparison.diffWord,
        practiceWords: finalPracticeWords,
        feedbackMessage: data.feedbackMessage || fallback.feedbackMessage,
        koreanTip: data.koreanTip || fallback.koreanTip,
        rating: fallback.rating,
        allWordsMatched: comparison.situation === 'success',
        studentTranscript,
        timestamp: Date.now(),
      };
    }
  } catch {
    // Fallback gracefully to the fixed table without blocking the learner
  }

  return {
    situation: comparison.situation,
    diffWord: comparison.diffWord,
    practiceWords: validKeyWords.slice(0, 2),
    feedbackMessage: fallback.feedbackMessage,
    koreanTip: fallback.koreanTip,
    rating: fallback.rating,
    allWordsMatched: comparison.situation === 'success',
    studentTranscript,
    timestamp: Date.now(),
  };
}
