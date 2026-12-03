import React, { useState, useEffect, useRef } from 'react';
import { StoryPage, WordDefinition, ReadingFeedback, StorySentence } from '../types';
import { Mic, MicOff, Volume2, ArrowLeft, ArrowRight, Star, RotateCcw, CheckCircle2, AlertCircle, Gauge, Play, Square } from 'lucide-react';
import {
  NORMAL_SPEECH_RATE,
  SLOW_SPEECH_RATE,
  speakText,
  stopSpeaking,
  startSpeechRecognition,
  startAudioRecording,
  evaluateReading,
  isSpeechRecognitionSupported,
  isInAppBrowser,
  isHttpsOrLocalhost,
  SpeechRecognitionController,
  AudioRecorderController,
} from '../utils/speech';
import { sounds } from '../utils/soundEffects';
import { StoryIllustration } from './StoryIllustration';

interface StoryPageScreenProps {
  page: StoryPage;
  totalPages: number;
  readSentenceIds: Set<string>;
  sentenceFeedbacks: Record<string, ReadingFeedback>;
  savedWordMap: Set<string>;
  soundEnabled: boolean;
  onSentenceRead: (sentenceId: string, feedback: ReadingFeedback, markAsRead?: boolean) => void;
  onSelectWord: (word: WordDefinition) => void;
  onNextPage: () => void;
  onPrevPage: () => void;
}

export const StoryPageScreen: React.FC<StoryPageScreenProps> = ({
  page,
  readSentenceIds,
  sentenceFeedbacks,
  savedWordMap,
  onSentenceRead,
  onSelectWord,
  onNextPage,
  onPrevPage,
}) => {
  // Active sentence being read/focused
  const [activeSentenceIndex, setActiveSentenceIndex] = useState<number>(0);
  const activeSentence: StorySentence = page.sentences[activeSentenceIndex] || page.sentences[0];

  // Speech recognition & audio state
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [isPlayingModel, setIsPlayingModel] = useState<boolean>(false);
  const [isPlayingMyRecording, setIsPlayingMyRecording] = useState<boolean>(false);
  const [recordedAudioUrls, setRecordedAudioUrls] = useState<Record<string, string>>({});
  const [playbackRate, setPlaybackRate] = useState<number>(NORMAL_SPEECH_RATE);
  const [noSpeechDetected, setNoSpeechDetected] = useState<boolean>(false);
  const [micPermissionDenied, setMicPermissionDenied] = useState<boolean>(false);
  const [manyDifferAttempts, setManyDifferAttempts] = useState<Record<string, number>>({});

  // Environment checks
  const inAppBrowser = isInAppBrowser();
  const speechSupported = isSpeechRecognitionSupported();
  const httpsOk = isHttpsOrLocalhost();

  // Controllers
  const recognitionRef = useRef<SpeechRecognitionController | null>(null);
  const audioRecorderRef = useRef<AudioRecorderController | null>(null);
  const myAudioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const recordedAudioUrlsRef = useRef<Record<string, string>>({});
  const latestTranscriptRef = useRef<string>('');
  const listeningTargetIndexRef = useRef<number>(0);
  const sessionHandledRef = useRef<boolean>(false);

  const currentSentenceFeedback = sentenceFeedbacks[activeSentence.id];

  // Identify next unread sentence index
  const nextUnreadSentenceIndex = page.sentences.findIndex(
    (s, idx) => idx > activeSentenceIndex && !readSentenceIds.has(s.id)
  );

  const stopMyRecording = () => {
    if (myAudioPlayerRef.current) {
      myAudioPlayerRef.current.pause();
      myAudioPlayerRef.current.currentTime = 0;
      myAudioPlayerRef.current.onended = null;
      myAudioPlayerRef.current.onerror = null;
      myAudioPlayerRef.current = null;
    }
    setIsPlayingMyRecording(false);
  };

  // Reset audio & select first unread sentence on page change
  useEffect(() => {
    stopSpeaking();
    stopMyRecording();
    setIsPlayingModel(false);
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }
    if (audioRecorderRef.current) {
      audioRecorderRef.current.abort();
      audioRecorderRef.current = null;
    }
    setIsListening(false);

    const firstUnread = page.sentences.findIndex((s) => !readSentenceIds.has(s.id));
    if (firstUnread !== -1) {
      setActiveSentenceIndex(firstUnread);
      listeningTargetIndexRef.current = firstUnread;
    } else {
      setActiveSentenceIndex(0);
      listeningTargetIndexRef.current = 0;
    }
    setNoSpeechDetected(false);
    setMicPermissionDenied(false);
  }, [page.pageNumber]);

  useEffect(() => {
    recordedAudioUrlsRef.current = recordedAudioUrls;
  }, [recordedAudioUrls]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
      if (audioRecorderRef.current) {
        audioRecorderRef.current.abort();
      }
      stopMyRecording();
      stopSpeaking();
      Object.values(recordedAudioUrlsRef.current).forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      });
    };
  }, []);

  const handlePlayModelReading = (text: string, rate: number = playbackRate) => {
    stopMyRecording();
    setIsPlayingModel(true);
    speakText(text, {
      rate,
      onEnd: () => setIsPlayingModel(false),
    });
  };

  const handlePlayMyRecording = (audioUrl: string) => {
    if (isPlayingMyRecording) {
      stopMyRecording();
      return;
    }
    stopSpeaking();
    setIsPlayingModel(false);
    stopMyRecording();

    const audio = new Audio(audioUrl);
    myAudioPlayerRef.current = audio;
    setIsPlayingMyRecording(true);
    audio.onended = () => {
      myAudioPlayerRef.current = null;
      setIsPlayingMyRecording(false);
    };
    audio.onerror = () => {
      myAudioPlayerRef.current = null;
      setIsPlayingMyRecording(false);
    };
    audio.play().catch(() => {
      myAudioPlayerRef.current = null;
      setIsPlayingMyRecording(false);
    });
  };

  // Start speech recognition & temporary audio capture for a specific sentence index
  const handleStartListening = (targetIndex = activeSentenceIndex) => {
    if (isPlayingModel || isPlayingMyRecording || isListening || !speechSupported) return;

    stopSpeaking();
    stopMyRecording();
    setIsPlayingModel(false);
    setActiveSentenceIndex(targetIndex);
    listeningTargetIndexRef.current = targetIndex;
    setNoSpeechDetected(false);
    setMicPermissionDenied(false);
    setInterimTranscript('');
    latestTranscriptRef.current = '';
    sessionHandledRef.current = false;

    setIsListening(true);
    sounds.playRecordStart();

    recognitionRef.current = startSpeechRecognition({
      onInterim: (text) => {
        setInterimTranscript(text);
        latestTranscriptRef.current = text;
      },
      onFinal: (text, error) => {
        setInterimTranscript(text);
        latestTranscriptRef.current = text;
        finishListening(text, error, targetIndex);
      },
      onError: (err) => {
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          setMicPermissionDenied(true);
        }
      },
      onEnd: () => {
        // Handled in onFinal
      },
    });
    audioRecorderRef.current = startAudioRecording();
  };

  const handleStopListening = async () => {
    if (!isListening) return;
    let finalTrans = latestTranscriptRef.current;
    let err: string | null = null;
    if (recognitionRef.current) {
      try {
        finalTrans = await recognitionRef.current.stop();
        err = recognitionRef.current.getError();
      } catch {}
    }
    finishListening(finalTrans || latestTranscriptRef.current, err, listeningTargetIndexRef.current);
  };

  const finishListening = async (
    transcript: string,
    recognitionError: string | null,
    sentenceIndex: number
  ) => {
    if (sessionHandledRef.current) return;
    sessionHandledRef.current = true;

    sounds.playRecordStop();
    setIsListening(false);

    if (recognitionError === 'not-allowed' || recognitionError === 'service-not-allowed') {
      if (audioRecorderRef.current) {
        audioRecorderRef.current.abort();
        audioRecorderRef.current = null;
      }
      setMicPermissionDenied(true);
      return;
    }

    if (recognitionError === 'not_supported') {
      if (audioRecorderRef.current) {
        audioRecorderRef.current.abort();
        audioRecorderRef.current = null;
      }
      return;
    }

    const cleanTranscript = (transcript || '').trim();
    const target = page.sentences[sentenceIndex] || page.sentences[0];
    const targetTokens = new Set(
      target.text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
    );
    const keyWordStrings =
      target.practiceWords && target.practiceWords.length > 0
        ? target.practiceWords
        : page.underlinedWords
            .filter((w) =>
              (w.matchText || w.word)
                .toLowerCase()
                .split(/\s+/)
                .every((tok) => targetTokens.has(tok))
            )
            .map((w) => w.matchText || w.word);

    const activeRecorder = audioRecorderRef.current;
    audioRecorderRef.current = null;

    setIsEvaluating(true);
    const [feedback, recordedUrl] = await Promise.all([
      evaluateReading(target.text, cleanTranscript, keyWordStrings),
      activeRecorder ? activeRecorder.stop() : Promise.resolve(null),
    ]);

    // Strictly preserve fixed practice words per sentence without overwriting Section 7 Korean feedback
    if (target.practiceWords && target.practiceWords.length > 0) {
      feedback.practiceWords = target.practiceWords;
    } else {
      const sanitizedPracticeWords = (feedback.practiceWords || []).filter((w) =>
        w
          .toLowerCase()
          .split(/\s+/)
          .every((tok) => targetTokens.has(tok))
      );
      feedback.practiceWords =
        sanitizedPracticeWords.length > 0
          ? sanitizedPracticeWords.slice(0, 2)
          : keyWordStrings.slice(0, 2);
    }

    setIsEvaluating(false);
    setActiveSentenceIndex(sentenceIndex);

    if (feedback.situation === 'no_speech') {
      if (recordedUrl) {
        try {
          URL.revokeObjectURL(recordedUrl);
        } catch {}
      }
      setNoSpeechDetected(true);
      return;
    }

    if (recordedUrl) {
      setRecordedAudioUrls((prev) => {
        const oldUrl = prev[target.id];
        if (oldUrl && oldUrl !== recordedUrl) {
          try {
            URL.revokeObjectURL(oldUrl);
          } catch {}
        }
        return { ...prev, [target.id]: recordedUrl };
      });
    }

    if (feedback.situation === 'success') {
      setManyDifferAttempts((prev) => ({ ...prev, [target.id]: 0 }));
      onSentenceRead(target.id, feedback, true);
      handlePlayModelReading(target.text, NORMAL_SPEECH_RATE);
    } else if (feedback.situation === 'almost') {
      onSentenceRead(target.id, feedback, false);
      handlePlayModelReading(target.text, NORMAL_SPEECH_RATE);
    } else {
      // Many words differ: play at normal rate 0.9 on 1st try, slow rate 0.7 from 2nd try on
      const nextAttempt = (manyDifferAttempts[target.id] || 0) + 1;
      setManyDifferAttempts((prev) => ({ ...prev, [target.id]: nextAttempt }));
      onSentenceRead(target.id, feedback, false);
      const rateToPlay = nextAttempt >= 2 ? SLOW_SPEECH_RATE : NORMAL_SPEECH_RATE;
      handlePlayModelReading(target.text, rateToPlay);
    }
  };

  // Render sentence with clickable underlined words (supports multi-word phrases like "jumps in")
  const renderSentenceWithUnderlinedWords = (sentence: StorySentence, isActive: boolean) => {
    const text = sentence.text;

    const sortedDefs = [...page.underlinedWords].sort(
      (a, b) => (b.matchText || b.word).length - (a.matchText || a.word).length
    );

    const pattern = sortedDefs
      .map((w) => (w.matchText || w.word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');

    if (!pattern) {
      return (
        <p
          className={`text-lg sm:text-xl leading-relaxed font-story transition-all ${
            isActive ? 'text-slate-900 font-semibold' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {text}
        </p>
      );
    }

    const regex = new RegExp(`\\b(${pattern})\\b`, 'gi');
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.substring(lastIndex, match.index));
      }

      const matchedText = match[0];
      const matchedDef = sortedDefs.find(
        (w) => (w.matchText || w.word).toLowerCase() === matchedText.toLowerCase()
      );

      if (matchedDef) {
        const isSaved = savedWordMap.has(matchedDef.word.toLowerCase());
        parts.push(
          <button
            key={match.index}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectWord(matchedDef);
            }}
            className={`inline-block px-1.5 py-0.5 mx-0.5 rounded-md font-bold transition-all underline decoration-2 decoration-amber-400 underline-offset-4 cursor-pointer active:scale-95 ${
              isSaved
                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
            title="단어를 터치하여 뜻 확인 및 단어장 저장"
          >
            {matchedText}
          </button>
        );
      } else {
        parts.push(matchedText);
      }

      lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
      parts.push(text.substring(lastIndex));
    }

    return (
      <p
        className={`text-lg sm:text-xl leading-relaxed font-story transition-all ${
          isActive
            ? 'text-slate-900 font-semibold'
            : 'text-slate-500 hover:text-slate-700'
        }`}
      >
        {parts}
      </p>
    );
  };

  const micDisabled = isPlayingModel || isPlayingMyRecording || !speechSupported;

  return (
    <div className="flex-1 flex flex-col justify-between max-w-lg mx-auto w-full px-3 py-2 sm:px-4">
      {/* Top half: Picture book illustration with shared MaxDog drawing */}
      <div className="relative w-full aspect-[4/3] rounded-3xl overflow-hidden shadow-lg border border-amber-200/60 bg-amber-50/50 shrink-0">
        <StoryIllustration pageNumber={page.pageNumber} />
      </div>

      {/* Bottom half: Story text sentences & Listen button below */}
      <div className="flex-1 flex flex-col justify-around py-2 gap-2">
        <div className="space-y-2">
          {page.sentences.map((sent, index) => {
            const isRead = readSentenceIds.has(sent.id);
            const isActive = index === activeSentenceIndex;
            return (
              <div
                key={sent.id}
                onClick={() => {
                  if (!isListening) {
                    stopSpeaking();
                    stopMyRecording();
                    setIsPlayingModel(false);
                    setActiveSentenceIndex(index);
                    setNoSpeechDetected(false);
                  }
                }}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-amber-50/90 border-amber-300 shadow-xs ring-2 ring-amber-400/20'
                    : 'bg-white/80 border-slate-200/80 hover:bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    {renderSentenceWithUnderlinedWords(sent, isActive)}
                  </div>
                  {isRead && (
                    <span className="shrink-0 flex items-center gap-1 text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>읽음</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Listen button & speed toggle (normal 0.9 / slow 0.7) */}
        <div className="flex items-center justify-between px-1 gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => handlePlayModelReading(activeSentence.text, playbackRate)}
              className="px-3.5 py-1.5 rounded-xl bg-amber-100/90 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs active:scale-95 cursor-pointer"
              title="선택한 문장을 원어민 음성으로 듣기"
            >
              <Volume2 className="w-4 h-4 text-amber-700" />
              <span>{isPlayingModel ? 'Playing...' : 'Listen to Sentence (문장 듣기)'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setPlaybackRate((prev) =>
                  prev === NORMAL_SPEECH_RATE ? SLOW_SPEECH_RATE : NORMAL_SPEECH_RATE
                )
              }
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                playbackRate === SLOW_SPEECH_RATE
                  ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title="읽기 속도 전환 (보통 0.9 / 느리게 0.7)"
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>{playbackRate === SLOW_SPEECH_RATE ? '0.7x 느리게' : '0.9x 보통'}</span>
            </button>
          </div>
          {page.sentences.length > 1 && (
            <div className="flex items-center gap-1 text-xs text-slate-600 font-medium bg-amber-50/80 px-2.5 py-1 rounded-xl border border-amber-200/60">
              <button
                type="button"
                onClick={() => {
                  if (activeSentenceIndex > 0 && !isListening) {
                    stopSpeaking();
                    stopMyRecording();
                    setIsPlayingModel(false);
                    setActiveSentenceIndex(activeSentenceIndex - 1);
                    setNoSpeechDetected(false);
                  }
                }}
                disabled={activeSentenceIndex === 0 || isListening}
                className="p-1 rounded hover:bg-amber-200/60 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed transition-colors"
                title="이전 문장"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-semibold text-slate-700 px-0.5">
                Sentence {activeSentenceIndex + 1} of {page.sentences.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (activeSentenceIndex < page.sentences.length - 1 && !isListening) {
                    stopSpeaking();
                    stopMyRecording();
                    setIsPlayingModel(false);
                    setActiveSentenceIndex(activeSentenceIndex + 1);
                    setNoSpeechDetected(false);
                  }
                }}
                disabled={activeSentenceIndex >= page.sentences.length - 1 || isListening}
                className="p-1 rounded hover:bg-amber-200/60 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed transition-colors"
                title="다음 문장"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Browser / In-App / HTTPS Guidance Messages */}
        {inAppBrowser && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 text-center space-y-1 animate-in fade-in duration-200">
            <div className="flex items-center justify-center gap-1.5 text-amber-900 font-bold text-xs sm:text-sm">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>In-app browser detected (KakaoTalk / Instagram). Please open it in Chrome.</span>
            </div>
            <p className="text-xs text-amber-800 font-korean leading-relaxed">
              카카오톡이나 인스타그램 등 인앱 브라우저에서는 마이크가 작동하지 않을 수 있어요. 외부 브라우저(Chrome)로 열어주세요.
            </p>
          </div>
        )}

        {!speechSupported && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-center space-y-1 animate-in fade-in duration-200">
            <div className="flex items-center justify-center gap-1.5 text-rose-700 font-bold text-xs sm:text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Please open it in Chrome.</span>
            </div>
            <p className="text-xs text-rose-700 font-korean">
              현재 브라우저는 음성 인식을 지원하지 않아요. Chrome 브라우저에서 열어주세요.
            </p>
          </div>
        )}

        {!httpsOk && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3 text-center space-y-1 animate-in fade-in duration-200">
            <div className="flex items-center justify-center gap-1.5 text-amber-900 font-bold text-xs">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>HTTPS connection is required for the microphone to work.</span>
            </div>
          </div>
        )}

        {/* Microphone Permission Blocked Alert */}
        {micPermissionDenied && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 text-center space-y-2.5 animate-in fade-in duration-200">
            <div className="flex items-center justify-center gap-1.5 text-amber-800 font-bold text-sm sm:text-base">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              <span>Microphone Access Needed (마이크 권한 필요)</span>
            </div>
            <p className="text-xs sm:text-sm text-amber-800 font-korean leading-relaxed">
              마이크 권한이 거부되었어요. 브라우저 주소창 옆 아이콘에서 마이크 권한을 허용한 뒤 다시 시도해보세요.
            </p>
            <button
              onClick={() => handleStartListening(activeSentenceIndex)}
              disabled={micDisabled}
              className={`py-2.5 px-5 rounded-xl font-bold text-xs sm:text-sm inline-flex items-center gap-2 shadow-md transition-all font-korean ${
                micDisabled
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                  : 'bg-amber-500 hover:bg-amber-600 text-white active:scale-95 cursor-pointer'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span>Try again (다시 시도하기)</span>
            </button>
          </div>
        )}

        {/* No Speech Recognized Alert */}
        {noSpeechDetected && !isListening && !micPermissionDenied && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center space-y-2.5 animate-in fade-in duration-200">
            <div className="flex items-center justify-center gap-1.5 text-rose-700 font-bold text-sm sm:text-base">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>I couldn't hear you clearly! Tap the mic and try again.</span>
            </div>
            <p className="text-xs sm:text-sm text-rose-700 font-korean">
              목소리를 듣지 못했어요! 마이크를 누르고 다시 말해봐요.
            </p>
            <button
              onClick={() => handleStartListening(activeSentenceIndex)}
              disabled={micDisabled}
              className={`py-2.5 px-5 rounded-xl font-bold text-xs sm:text-sm inline-flex items-center gap-2 shadow-md transition-all font-korean ${
                micDisabled
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                  : 'bg-rose-500 hover:bg-rose-600 text-white active:scale-95 cursor-pointer'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span>Tap the mic (다시 말하기)</span>
            </button>
          </div>
        )}

        {/* AI Reading Coach Panel (Per-sentence, Section 7 feedback + model read-aloud) */}
        {currentSentenceFeedback && !isListening && !noSpeechDetected && !micPermissionDenied && (
          <div className="bg-white rounded-2xl p-4 border border-amber-200 shadow-sm space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-amber-500">
                {[...Array(5)].map((_, i) => (
                  <Star
                    key={i}
                    className={`w-4 h-4 ${
                      i < currentSentenceFeedback.rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-200'
                    }`}
                  />
                ))}
                <span className="text-sm font-bold text-slate-800 ml-1">
                  AI Reading Coach
                </span>
                {page.sentences.length > 1 && (
                  <span className="text-xs bg-amber-100 text-amber-900 font-bold px-2 py-0.5 rounded-full ml-1">
                    Sentence {activeSentenceIndex + 1}
                  </span>
                )}
              </div>

              {/* Try again button INSIDE the panel (disabled while model audio plays) */}
              <button
                onClick={() => handleStartListening(activeSentenceIndex)}
                disabled={micDisabled}
                className={`py-1.5 px-3 rounded-xl border text-xs font-bold flex items-center gap-1 transition-colors ${
                  micDisabled
                    ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 active:scale-95 cursor-pointer'
                }`}
                title="이 문장 다시 읽기"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${micDisabled ? 'text-slate-400' : 'text-amber-600'}`} />
                <span>Try again</span>
              </button>
            </div>

            {/* Feedback message (English) */}
            <p className="text-sm sm:text-base font-semibold text-slate-800 leading-snug">
              {currentSentenceFeedback.feedbackMessage}
            </p>

            {/* Practice Words belonging strictly to this current sentence */}
            {(() => {
              const activeSentenceTokens = new Set(
                activeSentence.text
                  .toLowerCase()
                  .replace(/[^a-z0-9\s]/g, ' ')
                  .split(/\s+/)
                  .filter(Boolean)
              );
              const sentenceSpecificPracticeWords = (currentSentenceFeedback.practiceWords || []).filter(
                (word) =>
                  word
                    .toLowerCase()
                    .split(/\s+/)
                    .every((tok) => activeSentenceTokens.has(tok))
              );

              if (sentenceSpecificPracticeWords.length === 0) return null;

              return (
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="text-slate-600 text-xs font-semibold font-korean">유의하며 읽을 단어:</span>
                  {sentenceSpecificPracticeWords.map((word, i) => (
                    <button
                      key={i}
                      onClick={() => handlePlayModelReading(word, playbackRate)}
                      className="px-3 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg font-bold text-sm flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                      <span>{word}</span>
                      <Volume2 className="w-3.5 h-3.5 text-amber-700" />
                    </button>
                  ))}
                </div>
              );
            })()}

            {/* Korean Feedback */}
            <p className="text-xs sm:text-sm text-amber-900 font-korean bg-amber-50/80 p-2.5 rounded-xl leading-relaxed">
              💡 {currentSentenceFeedback.koreanTip}
            </p>

            {/* Model Audio & My Recording Playback Controls */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePlayModelReading(activeSentence.text, NORMAL_SPEECH_RATE)}
                  className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors font-korean cursor-pointer ${
                    isPlayingModel
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                  }`}
                >
                  <Volume2 className="w-4 h-4" />
                  <span>{isPlayingModel ? '재생 중...' : '올바른 발음 듣기 (0.9x)'}</span>
                </button>
                <button
                  onClick={() => handlePlayModelReading(activeSentence.text, SLOW_SPEECH_RATE)}
                  className="py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 transition-colors font-korean cursor-pointer"
                >
                  <Gauge className="w-4 h-4 text-indigo-600" />
                  <span>천천히 (0.7x)</span>
                </button>
              </div>
              {recordedAudioUrls[activeSentence.id] && (
                <button
                  type="button"
                  onClick={() => handlePlayMyRecording(recordedAudioUrls[activeSentence.id])}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 border transition-colors font-korean cursor-pointer ${
                    isPlayingMyRecording
                      ? 'bg-rose-500 text-white border-rose-500'
                      : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
                  }`}
                >
                  {isPlayingMyRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>내 녹음 재생 중... (정지)</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>내 녹음 다시 듣기</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Live Listening Pulse */}
        {isListening && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 text-center space-y-2 animate-pulse">
            <div className="flex items-center justify-center gap-2 text-rose-600 font-bold text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
              <span>Listening... 문장을 소리 내어 크게 읽어보세요!</span>
            </div>
            {interimTranscript && (
              <p className="text-base font-story text-slate-800 italic">
                "{interimTranscript}"
              </p>
            )}
          </div>
        )}

        {isEvaluating && (
          <div className="bg-white border border-amber-200 rounded-2xl p-3 text-center text-xs text-amber-800 font-medium">
            <span>✨ AI 코치가 읽은 문장을 확인하고 있어요...</span>
          </div>
        )}
      </div>

      {/* Bottom Controls Bar (Previous, Mic/Speak, Next) */}
      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
        {/* Previous Button */}
        {activeSentenceIndex > 0 || page.pageNumber > 1 ? (
          <button
            onClick={() => {
              if (isListening) return;
              stopSpeaking();
              stopMyRecording();
              setIsPlayingModel(false);
              setNoSpeechDetected(false);
              if (activeSentenceIndex > 0) {
                setActiveSentenceIndex((prev) => prev - 1);
              } else if (page.pageNumber > 1) {
                sounds.playPageFlip();
                onPrevPage();
              }
            }}
            disabled={isListening}
            className={`h-11 px-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-xs active:scale-95 transition-transform cursor-pointer ${
              isListening ? 'opacity-50 cursor-not-allowed' : ''
            }`}
            title={activeSentenceIndex > 0 ? '이전 문장으로 이동' : '이전 페이지로 이동'}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>
        ) : (
          <div className="w-20" />
        )}

        {/* Center Mic CTA Button (Disabled while model audio is playing) */}
        <div className="flex-1 flex justify-center">
          {isListening ? (
            <button
              onClick={handleStopListening}
              className="h-12 px-6 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-sm flex items-center gap-2 shadow-lg shadow-rose-500/30 active:scale-95 transition-transform cursor-pointer"
            >
              <MicOff className="w-5 h-5 animate-bounce" />
              <span>Done Reading (읽기 완료)</span>
            </button>
          ) : noSpeechDetected || micPermissionDenied ? (
            <button
              onClick={() => handleStartListening(activeSentenceIndex)}
              disabled={micDisabled}
              className={`h-12 px-6 rounded-2xl font-bold text-sm flex items-center gap-2 transition-all font-korean ${
                micDisabled
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'bg-rose-500 hover:bg-rose-600 text-white shadow-lg shadow-rose-500/25 active:scale-95 cursor-pointer'
              }`}
            >
              <Mic className="w-5 h-5" />
              <span>Try again (다시 말하기)</span>
            </button>
          ) : readSentenceIds.has(activeSentence.id) && nextUnreadSentenceIndex !== -1 ? (
            <button
              onClick={() => handleStartListening(nextUnreadSentenceIndex)}
              disabled={micDisabled}
              className={`h-12 px-5 rounded-2xl font-bold text-sm flex items-center gap-2 transition-all ${
                micDisabled
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/30 active:scale-95 cursor-pointer'
              }`}
            >
              <Mic className="w-5 h-5" />
              <span>Read Sentence {nextUnreadSentenceIndex + 1} (다음 문장 읽기)</span>
            </button>
          ) : (
            <button
              onClick={() => handleStartListening(activeSentenceIndex)}
              disabled={micDisabled}
              className={`h-12 px-6 rounded-2xl font-bold text-sm flex items-center gap-2 transition-all ${
                micDisabled
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/30 active:scale-95 cursor-pointer'
              }`}
            >
              <Mic className="w-5 h-5" />
              <span>
                {isPlayingModel
                  ? 'Listening to audio...'
                  : readSentenceIds.has(activeSentence.id)
                    ? 'Read again (다시 읽기)'
                    : 'Read Aloud (소리 내어 읽기)'}
              </span>
            </button>
          )}
        </div>

        {/* Next Button (Unlocked without recording/reading) */}
        {(() => {
          const hasNextSentence = activeSentenceIndex < page.sentences.length - 1;
          return (
            <button
              onClick={() => {
                if (isListening) return;
                stopSpeaking();
                stopMyRecording();
                setIsPlayingModel(false);
                setNoSpeechDetected(false);
                if (hasNextSentence) {
                  setActiveSentenceIndex((prev) => prev + 1);
                } else {
                  sounds.playPageFlip();
                  onNextPage();
                }
              }}
              disabled={isListening}
              className={`h-11 px-4 rounded-2xl font-bold text-xs flex items-center gap-1.5 transition-all ${
                isListening
                  ? 'bg-slate-100 text-slate-400 border border-slate-200/80 cursor-not-allowed'
                  : 'bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/20 cursor-pointer active:scale-95'
              }`}
              title={hasNextSentence ? '다음 문장으로 이동' : '다음 페이지로 이동'}
            >
              <span>{hasNextSentence ? 'Next Sentence' : 'Next'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          );
        })()}
      </div>
    </div>
  );
};
