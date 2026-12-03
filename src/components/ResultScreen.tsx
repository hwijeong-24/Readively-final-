import React, { useState, useRef, useEffect } from 'react';
import { EmotionType, ReadingFeedback, WordBankItem } from '../types';
import { EMOTION_OPTIONS } from '../data/storyData';
import { Award, BookOpen, Volume2, Mic, MicOff, Shuffle, CheckCircle, Heart, AlertCircle, Gauge, Play, Square } from 'lucide-react';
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

interface ResultScreenProps {
  score: number;
  totalQuestions: number;
  savedWords: WordBankItem[];
  sentencesReadCount: number;
  totalSentencesCount: number;
  badgeCount: number;
  recordSaved?: boolean;
  selectedEmotion: EmotionType;
  selectedBecause: string;
  onSelectEmotion: (emotion: EmotionType, defaultBecause: string) => void;
  onSelectBecause: (because: string) => void;
  onFeelingSentenceChange?: (sentence: string) => void;
  onOpenWordBank: () => void;
  onOpenStoryRebuilder: () => void;
  onFinishAndGetBadge: (feelingSentence: string) => void;
}

export const ResultScreen: React.FC<ResultScreenProps> = ({
  score,
  totalQuestions,
  savedWords,
  sentencesReadCount,
  totalSentencesCount,
  badgeCount,
  recordSaved = false,
  selectedEmotion,
  selectedBecause,
  onSelectEmotion,
  onSelectBecause,
  onFeelingSentenceChange,
  onOpenWordBank,
  onOpenStoryRebuilder,
  onFinishAndGetBadge,
}) => {
  // Speech recognition & temporary replay state
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [reflectionFeedback, setReflectionFeedback] = useState<ReadingFeedback | null>(null);
  const [isPlayingModel, setIsPlayingModel] = useState<boolean>(false);
  const [isPlayingMyRecording, setIsPlayingMyRecording] = useState<boolean>(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(NORMAL_SPEECH_RATE);
  const [noSpeechError, setNoSpeechError] = useState<boolean>(false);
  const [micPermissionDenied, setMicPermissionDenied] = useState<boolean>(false);
  const [manyDifferCount, setManyDifferCount] = useState<number>(0);

  const inAppBrowser = isInAppBrowser();
  const speechSupported = isSpeechRecognitionSupported();
  const httpsOk = isHttpsOrLocalhost();

  const recognitionRef = useRef<SpeechRecognitionController | null>(null);
  const audioRecorderRef = useRef<AudioRecorderController | null>(null);
  const myAudioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const recordedAudioUrlRef = useRef<string | null>(null);
  const latestTranscriptRef = useRef<string>('');
  const sessionHandledRef = useRef<boolean>(false);

  const activeEmotionOption =
    EMOTION_OPTIONS.find((e) => e.type === selectedEmotion) || EMOTION_OPTIONS[0];

  const fullReflectionSentence = `I felt ${activeEmotionOption.label} because ${selectedBecause}`;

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

  const resetListeningState = () => {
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
    if (recordedAudioUrlRef.current) {
      try {
        URL.revokeObjectURL(recordedAudioUrlRef.current);
      } catch {}
    }
    setRecordedAudioUrl(null);
    setIsListening(false);
    setInterimTranscript('');
    setReflectionFeedback(null);
    setNoSpeechError(false);
    setMicPermissionDenied(false);
    setManyDifferCount(0);
  };

  const handleSelectEmotion = (type: EmotionType) => {
    const option = EMOTION_OPTIONS.find((e) => e.type === type);
    const defaultBecause = option ? option.becauseOptions[0] : selectedBecause;
    onSelectEmotion(type, defaultBecause);
    if (option) {
      onFeelingSentenceChange?.(`I felt ${option.label} because ${defaultBecause}`);
    }
    resetListeningState();
  };

  const handleSelectBecause = (becauseText: string) => {
    onSelectBecause(becauseText);
    onFeelingSentenceChange?.(`I felt ${activeEmotionOption.label} because ${becauseText}`);
    resetListeningState();
  };

  useEffect(() => {
    recordedAudioUrlRef.current = recordedAudioUrl;
  }, [recordedAudioUrl]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      stopMyRecording();
      if (recognitionRef.current) recognitionRef.current.abort();
      if (audioRecorderRef.current) audioRecorderRef.current.abort();
      if (recordedAudioUrlRef.current) {
        try {
          URL.revokeObjectURL(recordedAudioUrlRef.current);
        } catch {}
      }
    };
  }, []);

  const handlePlayAISpeech = (rate: number = playbackRate) => {
    stopMyRecording();
    setIsPlayingModel(true);
    speakText(fullReflectionSentence, {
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

  const handleStartListening = () => {
    if (isPlayingModel || isPlayingMyRecording || isListening || !speechSupported) return;

    stopSpeaking();
    stopMyRecording();
    setIsPlayingModel(false);
    setNoSpeechError(false);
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
        finishListening(text, error);
      },
      onError: (err) => {
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          setMicPermissionDenied(true);
        }
      },
      onEnd: () => {},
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
    finishListening(finalTrans || latestTranscriptRef.current, err);
  };

  const finishListening = async (transcript: string, recognitionError: string | null) => {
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

    const activeRecorder = audioRecorderRef.current;
    audioRecorderRef.current = null;

    setIsEvaluating(true);
    const [feedback, recordedUrl] = await Promise.all([
      evaluateReading(fullReflectionSentence, (transcript || '').trim(), []),
      activeRecorder ? activeRecorder.stop() : Promise.resolve(null),
    ]);
    setIsEvaluating(false);

    if (feedback.situation === 'no_speech') {
      if (recordedUrl) {
        try {
          URL.revokeObjectURL(recordedUrl);
        } catch {}
      }
      setNoSpeechError(true);
      setReflectionFeedback(null);
      return;
    }

    if (recordedUrl) {
      setRecordedAudioUrl((prev) => {
        if (prev && prev !== recordedUrl) {
          try {
            URL.revokeObjectURL(prev);
          } catch {}
        }
        return recordedUrl;
      });
    }

    setReflectionFeedback(feedback);

    if (feedback.situation === 'success') {
      sounds.playSuccessChime();
      setManyDifferCount(0);
      handlePlayAISpeech(NORMAL_SPEECH_RATE);
    } else if (feedback.situation === 'almost') {
      handlePlayAISpeech(NORMAL_SPEECH_RATE);
    } else {
      const nextCount = manyDifferCount + 1;
      setManyDifferCount(nextCount);
      handlePlayAISpeech(nextCount >= 2 ? SLOW_SPEECH_RATE : NORMAL_SPEECH_RATE);
    }
  };

  const micDisabled = isPlayingModel || isPlayingMyRecording || !speechSupported;

  return (
    <div className="flex-1 flex flex-col justify-between max-w-lg mx-auto w-full px-3 py-3 sm:px-5 overflow-y-auto">
      {/* Top Header with Cumulative Badge Count */}
      <div className="flex items-center justify-between pt-1 pb-2">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-amber-500" />
          <span className="text-sm font-bold text-slate-800 font-story">Story Completed</span>
        </div>
        {/* Cumulative badge counter in top-right corner */}
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 font-bold text-sm shadow-xs">
          <span>🏅</span>
          <span className="tabular-nums font-extrabold">{badgeCount} Badges</span>
        </div>
      </div>

      {/* Celebration Heading with shared MaxDog illustration */}
      <div className="text-center space-y-2 py-1">
        <div className="w-full max-w-[280px] sm:max-w-[320px] aspect-[4/3] mx-auto rounded-3xl overflow-hidden shadow-md border-2 border-amber-300">
          <StoryIllustration pageNumber="result" aspectRatio="4/3" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-story">
          You finished the story!
        </h1>
        <p className="text-sm font-bold text-amber-700 font-korean">
          축하해요! 이야기 책 한 권을 멋지게 완독했어요!
        </p>
        {recordSaved && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold font-korean">
            <CheckCircle className="w-3.5 h-3.5" />
            <span>학습 기록이 My Records에 저장되었어요!</span>
          </div>
        )}
      </div>

      {/* Summary Score Metrics */}
      <div className="grid grid-cols-3 gap-2.5 my-2.5">
        <div className="bg-white p-3 rounded-2xl border border-amber-200/80 shadow-xs text-center">
          <span className="text-xs font-semibold text-slate-500 block">Questions</span>
          <span className="text-xl sm:text-2xl font-black text-amber-600 tabular-nums">
            {score} / {totalQuestions}
          </span>
          <span className="text-[11px] text-slate-400 block font-korean">추론 퀴즈</span>
        </div>
        <div className="bg-white p-3 rounded-2xl border border-amber-200/80 shadow-xs text-center">
          <span className="text-xs font-semibold text-slate-500 block">Words Saved</span>
          <span className="text-xl sm:text-2xl font-black text-emerald-600 tabular-nums">
            {savedWords.length}
          </span>
          <span className="text-[11px] text-slate-400 block font-korean">저장한 단어</span>
        </div>
        <div className="bg-white p-3 rounded-2xl border border-amber-200/80 shadow-xs text-center">
          <span className="text-xs font-semibold text-slate-500 block">Sentences</span>
          <span className="text-xl sm:text-2xl font-black text-indigo-600 tabular-nums">
            {sentencesReadCount} / {totalSentencesCount}
          </span>
          <span className="text-[11px] text-slate-400 block font-korean">소리 내어 읽은 문장</span>
        </div>
      </div>

      {/* Feeling Reflection */}
      <div className="bg-white rounded-3xl p-4 border border-amber-200 shadow-sm space-y-3.5 my-1">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 font-story">
            <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
            <span>Story Feeling Reflection</span>
          </div>
          <span className="text-xs text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full font-bold">
            CEFR A1 Can-Do
          </span>
        </div>

        {/* Step 1: Emoji Row */}
        <div>
          <span className="text-sm font-bold text-slate-700 block mb-2 font-story">
            1. How did you feel? <span className="font-korean text-xs font-normal text-slate-500">(어떤 기분이었나요?)</span>
          </span>
          <div className="grid grid-cols-4 gap-2">
            {EMOTION_OPTIONS.map((opt) => {
              const isSelected = selectedEmotion === opt.type;
              return (
                <button
                  key={opt.type}
                  onClick={() => handleSelectEmotion(opt.type)}
                  className={`py-3 px-2 rounded-2xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-amber-100/90 border-amber-400 ring-2 ring-amber-400/30 shadow-xs scale-102 font-bold text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="text-3xl leading-none">{opt.emoji}</span>
                  <span className="text-sm font-bold capitalize font-story">
                    {opt.label}
                  </span>
                  <span className="text-xs text-slate-600 font-korean">
                    {opt.labelKr}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Because Sentence Chips */}
        <div>
          <span className="text-sm font-bold text-slate-700 block mb-2 font-story">
            2. Choose "because..." <span className="font-korean text-xs font-normal text-slate-500">(이유를 골라보세요)</span>
          </span>
          <div className="space-y-2">
            {activeEmotionOption.becauseOptions.map((opt, i) => {
              const isSelected = selectedBecause === opt;
              return (
                <button
                  key={i}
                  onClick={() => handleSelectBecause(opt)}
                  className={`w-full text-left p-3 rounded-xl border text-sm sm:text-base font-story leading-snug transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-amber-50 border-amber-400 text-amber-950 font-bold ring-2 ring-amber-400/20'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>because {opt}</span>
                  {isSelected && <CheckCircle className="w-5 h-5 text-amber-600 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Completed Reflection Card */}
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-3.5 space-y-2">
          <span className="text-xs uppercase font-extrabold text-amber-800 tracking-wider block">
            Your Sentence <span className="font-korean text-xs font-bold text-amber-700 normal-case">(완성된 나의 문장)</span>
          </span>
          <p className="text-base sm:text-lg font-bold text-slate-900 font-story leading-snug">
            "{fullReflectionSentence}"
          </p>

          {/* Browser / In-App / HTTPS / Permission Guidance */}
          {inAppBrowser && (
            <div className="bg-amber-100/80 border border-amber-300 p-2.5 rounded-xl text-amber-900 text-xs font-semibold">
              In-app browser detected (KakaoTalk / Instagram). Please open it in Chrome.
            </div>
          )}
          {!speechSupported && (
            <div className="bg-rose-50 border border-rose-200 p-2.5 rounded-xl text-rose-700 text-xs font-semibold">
              Please open it in Chrome. (현재 브라우저는 음성 인식을 지원하지 않아요.)
            </div>
          )}
          {!httpsOk && (
            <div className="bg-amber-100/80 border border-amber-300 p-2.5 rounded-xl text-amber-900 text-xs font-semibold">
              HTTPS connection is required for the microphone to work.
            </div>
          )}
          {micPermissionDenied && (
            <div className="bg-amber-100/80 border border-amber-300 p-2.5 rounded-xl text-amber-900 text-xs font-semibold font-korean">
              마이크 권한이 거부되었어요. 브라우저 설정에서 마이크 권한을 허용한 뒤 다시 시도해보세요.
            </div>
          )}

          {/* Live Listening Pulse */}
          {isListening && (
            <div className="bg-white/90 border border-amber-300 rounded-xl p-2.5 text-center space-y-1 animate-pulse">
              <p className="text-xs font-bold text-rose-600 font-korean">
                Listening... 문장을 소리 내어 읽어보세요!
              </p>
              {interimTranscript && (
                <p className="text-sm font-story text-slate-700 italic">"{interimTranscript}"</p>
              )}
            </div>
          )}

          {isEvaluating && (
            <p className="text-xs text-amber-800 font-medium text-center">
              ✨ 읽은 문장을 확인하고 있어요...
            </p>
          )}

          {/* No speech warning */}
          {noSpeechError && !isListening && (
            <div className="bg-rose-50 border border-rose-200 p-3 rounded-xl space-y-1 text-rose-700 text-xs sm:text-sm font-semibold animate-in fade-in duration-200">
              <div className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>I couldn't hear you clearly! Tap the mic and try again.</span>
              </div>
              <p className="text-xs font-korean">목소리를 듣지 못했어요! 마이크를 누르고 다시 말해봐요.</p>
            </div>
          )}

          {/* Feedback message */}
          {reflectionFeedback && !isListening && !noSpeechError && (
            <div className="bg-white border border-amber-200 p-3 rounded-xl space-y-1 text-xs sm:text-sm animate-in fade-in duration-200">
              <p className="font-bold text-slate-800">{reflectionFeedback.feedbackMessage}</p>
              <p className="text-xs text-amber-800 font-korean">💡 {reflectionFeedback.koreanTip}</p>
            </div>
          )}

          {/* Speech recognition & model playback actions */}
          <div className="flex items-center gap-2 pt-1 flex-wrap">
            {isListening ? (
              <button
                onClick={handleStopListening}
                className="py-2.5 px-4 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs flex items-center gap-2 shadow-md active:scale-95 transition-all font-korean cursor-pointer"
              >
                <MicOff className="w-4 h-4 animate-bounce" />
                <span>Done Reading (읽기 완료)</span>
              </button>
            ) : (
              <button
                onClick={handleStartListening}
                disabled={micDisabled}
                className={`py-2.5 px-4 rounded-xl font-bold text-xs flex items-center gap-2 transition-all font-korean ${
                  micDisabled
                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    : 'bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/20 active:scale-95 cursor-pointer'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>
                  {isPlayingModel
                    ? '재생 중...'
                    : reflectionFeedback?.situation === 'success'
                      ? 'Read again (다시 읽기)'
                      : 'Read Sentence Aloud (문장 소리 내어 읽기)'}
                </span>
              </button>
            )}

            {/* Model AI speech button */}
            <button
              onClick={() => handlePlayAISpeech(playbackRate)}
              className={`py-2.5 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors border font-korean cursor-pointer ${
                isPlayingModel
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white hover:bg-amber-100 text-amber-800 border-amber-200'
              }`}
              title="올바른 발음 확인"
            >
              <Volume2 className="w-4 h-4" />
              <span>{isPlayingModel ? '재생 중...' : '올바른 발음 확인'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPlaybackRate((prev) =>
                  prev === NORMAL_SPEECH_RATE ? SLOW_SPEECH_RATE : NORMAL_SPEECH_RATE
                )
              }
              className={`py-2.5 px-2.5 rounded-xl font-bold text-xs flex items-center gap-1 border transition-colors cursor-pointer ${
                playbackRate === SLOW_SPEECH_RATE
                  ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title="읽기 속도 전환 (보통 0.9 / 느리게 0.7)"
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>{playbackRate === SLOW_SPEECH_RATE ? '0.7x' : '0.9x'}</span>
            </button>

            {recordedAudioUrl && reflectionFeedback && !isListening && !noSpeechError && (
              <button
                type="button"
                onClick={() => handlePlayMyRecording(recordedAudioUrl)}
                className={`py-2.5 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors border font-korean cursor-pointer ${
                  isPlayingMyRecording
                    ? 'bg-rose-500 text-white border-rose-500'
                    : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
                }`}
                title="내 녹음 다시 듣기"
              >
                {isPlayingMyRecording ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>재생 중 (정지)</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>내 녹음 다시 듣기</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="space-y-2.5 pt-2 pb-2">
        {/* Primary Action: Finish & get badge right away */}
        <button
          onClick={() => {
            stopSpeaking();
            sounds.playSuccessChime();
            onFinishAndGetBadge(fullReflectionSentence);
          }}
          className="w-full py-4 px-5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-base flex items-center justify-center gap-2.5 shadow-xl shadow-amber-500/25 active:scale-98 transition-all cursor-pointer font-story"
        >
          <Award className="w-5 h-5" />
          <span>
            Finish & get badge{' '}
            <span className="font-korean text-sm font-bold">(완료하고 배지 받기)</span>
          </span>
        </button>

        {/* Optional Story Rebuilder Button */}
        <button
          onClick={() => {
            stopSpeaking();
            onOpenStoryRebuilder();
          }}
          className="w-full py-3.5 px-4 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-sm flex items-center justify-center gap-2 shadow-xs active:scale-98 transition-all cursor-pointer font-story"
        >
          <Shuffle className="w-4 h-4 text-indigo-600" />
          <span>
            Rebuild the story (optional){' '}
            <span className="font-korean text-xs font-semibold">(이야기 다시 짓기 · 선택)</span>
          </span>
        </button>

        <button
          onClick={onOpenWordBank}
          className="w-full py-3 px-4 rounded-2xl bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-sm flex items-center justify-center gap-2 border border-amber-300/80 shadow-xs transition-colors cursor-pointer"
        >
          <BookOpen className="w-4 h-4 text-amber-700" />
          <span>Review Word Bank ({savedWords.length} words saved)</span>
        </button>
      </div>
    </div>
  );
};
