import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import { PracticePanel } from '../components/jcap/PracticePanel';
import { usePracticeViewport } from '../hooks/usePracticeViewport';
import { roleplayService } from '../services/roleplayService';
import { roleplayResultService } from '../services/roleplayResultService';
import { scenarioVoiceService } from '../services/scenarioVoiceService';
import { flashcardService } from '../services/flashcardService';
import { creditService } from '../services/creditService';
import { voicevoxService, type VoiceOption } from '../services/voicevoxService';
import { resolveMediaUrl } from '../utils/apiBase';
import {
  canSendRoleplayTurn,
  resolveRoleplayCreditWarning,
  isInsufficientCreditError,
  isFillerOrAiEcho,
  shouldRunDeadlockFiller,
  shouldRunManualIdleFiller,
  resolveCompletedResultPath,
  resolveErrorBackTarget,
  resolveSpeakingDurationSeconds,
} from '../utils/roleplayTurnGuards';
import { AiVoiceSettingsModal } from '../components/shadowing/AiVoiceSettingsModal';
import { AudioWaveformPlayer } from '../components/common/AudioWaveformPlayer';
import { LivingAvatar, type AvatarState, type MouthViseme } from '../components/roleplay/LivingAvatar';
import { SumiInkIndicator, SumiInkPill, SumiInkWhisperBubble } from '../components/roleplay/SumiInkIndicator';
import { HanabiSparkleBurst } from '../components/roleplay/HanabiSparkleBurst';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { GraduatedHintCard } from '../components/roleplay/GraduatedHintCard';
import { TypewriterText } from '../components/roleplay/TypewriterText';
import { sanitizeDisplayJapanese, containsJapanese, extractJapaneseKeywords, deriveJapaneseCloze, isWhisperHallucination, cleanFuriganaHtml, cleanPedagogicMeaning, generateClientFuriganaHtml, alignFuriganaWithOriginal, stripRubyToPlainJapanese } from '../utils/japaneseSanitizer';
import { getPracticePrefs, setPracticePref } from '../utils/practicePrefs';
import { ukiyoSound, detectScenarioTheme, type AmbientTheme } from '../utils/ukiyoSoundEngine';
import { useAuth } from '../contexts/AuthContext';
import {
  FlameIcon,
  TargetIcon,
  TrophyIcon,
  FlowerIcon,
  MicIcon,
  VolumeIcon,
  SparkIcon,
  ListTodoIcon,
  BarChartIcon,
  SettingsIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  XCircleIcon,
  PhoneCallIcon,
  HandIcon,
  CoinsIcon,
  BookmarkIcon,
  SearchIcon,
  ArrowRightIcon,
  LightbulbIcon,
} from '../components/common/Icons';
import type {
  RoleplaySessionDetailsDto,
  RoleplayMessageDto,
  RoleplayMissionDto,
  RoleplayHintDto,
  LinguisticFeedbackDto,
} from '../types/roleplay';


import { countJapaneseMora } from '../utils/moraPhonetics';
export { countJapaneseMora };


const getScenarioThemePalette = (scenarioCode?: string, title?: string, sceneType?: string) => {
  const code = (scenarioCode || '').toLowerCase();
  const scene = (sceneType || '').toLowerCase();
  const titleLower = (title || '').toLowerCase();

  // 1. Ẩm thực (Ramen, ăn uống, nhà hàng): 薄黄茶 (Usucha) - Ấm áp, nhẹ nhàng
  if (
    code.includes('ramen') || code.includes('food') ||
    scene.includes('ramen') || scene.includes('food') || scene.includes('restaurant') ||
    titleLower.includes('ramen') || titleLower.includes('ăn') || titleLower.includes('quán')
  ) {
    return {
      bgStyle: { backgroundColor: '#FCF9F4' },
      accentColor: '#b45309',
    };
  }
  // 2. Di chuyển (Ga tàu, sân bay, vé): 浅葱 (Asagi) - Thoáng đãng, thanh tao
  if (
    code.includes('station') || code.includes('train') || code.includes('travel') ||
    scene.includes('station') || scene.includes('airport') ||
    titleLower.includes('ga') || titleLower.includes('tàu') || titleLower.includes('bay')
  ) {
    return {
      bgStyle: { backgroundColor: '#F4F8FC' },
      accentColor: '#0284c7',
    };
  }
  // 3. Công sở (Phỏng vấn, công việc): 藍染 (Aizome) - Chuyên nghiệp, nghiêm túc
  if (
    code.includes('baito') || code.includes('work') || code.includes('interview') ||
    scene.includes('interview') || scene.includes('office') ||
    titleLower.includes('phỏng vấn') || titleLower.includes('công sở') || titleLower.includes('baito')
  ) {
    return {
      bgStyle: { backgroundColor: '#F5F6FA' },
      accentColor: '#4f46e5',
    };
  }
  // 4. Mua sắm (Konbini, chợ, tính tiền): 鴇色 (Toki-iro) - Tinh tế, hiếu khách
  if (
    code.includes('konbini') || code.includes('shop') ||
    scene.includes('konbini') || scene.includes('shop') ||
    titleLower.includes('mua') || titleLower.includes('tiện lợi')
  ) {
    return {
      bgStyle: { backgroundColor: '#FDF8F6' },
      accentColor: '#e11d48',
    };
  }
  // 5. Đời sống / Mặc định: 若葉 (Wakaba) - Mát lành, tự nhiên
  return {
    bgStyle: { backgroundColor: '#F6F9F7' },
    accentColor: '#059669',
  };
};

const RoleplayPracticeViewInternal: React.FC = () => {
  const { mobile, room } = usePracticeViewport();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const { sessionId: rawSessionId } = useParams<{ sessionId: string }>();
  const sessionId = Number(rawSessionId);


  // Dữ liệu chính của session
  const [session, setSession] = useState<RoleplaySessionDetailsDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Bảng màu bối cảnh Nhật Bản truyền thống (Nippon Colors - 3% nhẹ nhàng theo chủ đề)
  const scenarioTheme = useMemo(
    () => getScenarioThemePalette(session?.scenarioCode, session?.scenarioTitle, session?.sceneType),
    [session?.scenarioCode, session?.scenarioTitle, session?.sceneType]
  );


  // Toggles hiển thị
  const [showTranslation, setShowTranslation] = useState(() => getPracticePrefs().translation);
  const [showFurigana, setShowFurigana] = useState(() => getPracticePrefs().furigana);
  // Per-sentence Furigana override state (Bật/Tắt Furigana theo từng câu độc lập)
  const [toggledFuriMessageIds, setToggledFuriMessageIds] = useState<Set<number>>(() => new Set());
  const isFuriActiveForMsg = useCallback(
    (msgId: number) => {
      return toggledFuriMessageIds.has(msgId) ? !showFurigana : showFurigana;
    },
    [showFurigana, toggledFuriMessageIds]
  );
  const toggleFuriForMessage = useCallback((msgId: number) => {
    setToggledFuriMessageIds((prev) => {
      const next = new Set(prev);
      if (next.has(msgId)) next.delete(msgId);
      else next.add(msgId);
      return next;
    });
  }, []);

  const getResolvedMessageFurigana = useCallback((msg: RoleplayMessageDto): string => {
    let html = '';
    if (msg.furiganaHtml && msg.furiganaHtml.includes('<ruby>') && msg.furiganaHtml.includes('</ruby>')) {
      html = cleanFuriganaHtml(msg.furiganaHtml);
    } else if (msg.japaneseText && msg.japaneseText.includes('<ruby>') && msg.japaneseText.includes('</ruby>')) {
      html = cleanFuriganaHtml(msg.japaneseText);
    } else {
      const scenarioVocabs = session?.targetVocabularies?.filter(Boolean).map(v => ({ word: v?.word || '', reading: v?.reading || '' })) || [];
      html = generateClientFuriganaHtml(stripRubyToPlainJapanese(msg?.japaneseText || ''), scenarioVocabs);
    }
    const plainOriginal = stripRubyToPlainJapanese(msg?.japaneseText || '');
    return alignFuriganaWithOriginal(html, plainOriginal);
  }, [session?.targetVocabularies]);

  const [autoPlayAudio, setAutoPlayAudio] = useState(() => getPracticePrefs().autoPlay);
  const autoPlayAudioRef = useRef(getPracticePrefs().autoPlay);
  useEffect(() => {
    autoPlayAudioRef.current = autoPlayAudio;
  }, [autoPlayAudio]);
  const [isPlayingAiSpeech, setIsPlayingAiSpeech] = useState(false);
  const [isAiAudioActuallyPlaying, setIsAiAudioActuallyPlaying] = useState(false);
  const hasRealVisemeStreamRef = useRef(false);
  const silenceBarRef = useRef<HTMLSpanElement | null>(null);
  const [playingMessageId, setPlayingMessageId] = useState<number | null>(null);
  const [isAmbientOn, setIsAmbientOn] = useState(false);
  const [isRecordingMic, setIsRecordingMic] = useState(false); // Trạng thái thu âm UI
  const isRecordingMicRef = useRef(false);
  const [isProcessingStt, setIsProcessingStt] = useState(false); // Trạng thái xử lý Whisper STT
  const [isWhisperEngineOnline, setIsWhisperEngineOnline] = useState(false);
  const aiFinishedSpeakingAtRef = useRef<number | null>(null);
  const micStartedAtRef = useRef<number | null>(null);
  const firstUtteranceAtRef = useRef<number | null>(null);

  // Hủy bản ghi âm tạm thời khi học viên chuyển sang gõ phím, dán (paste) hoặc nạp câu từ Gợi ý
  const invalidateVoiceRecording = useCallback(() => {
    micStartedAtRef.current = null;
    firstUtteranceAtRef.current = null;
    lastSpeechConfidenceRef.current = null;
    webSpeechConfidenceRef.current = null;
    lastRecordedDurationSecondsRef.current = null;
    const prevUrl = lastRecordedAudioUrlRef.current;
    lastRecordedAudioUrlRef.current = null;
    if (prevUrl) {
      if (prevUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prevUrl);
      } else if (prevUrl.startsWith('/audio/roleplay/')) {
        void scenarioVoiceService.deleteTempAudio(prevUrl);
      }
    }
  }, []);
  const [isVoiceDraftLocked, setIsVoiceDraftLocked] = useState(false);
  const lastSpeechConfidenceRef = useRef<number | null>(null);
  const webSpeechConfidenceRef = useRef<number | null>(null);
  const lastRecordedDurationSecondsRef = useRef<number | null>(null);
  const recordingEpochRef = useRef<number>(0);
  const lastVocalFillerRef = useRef<string>('');
  const pendingWhisperPromiseRef = useRef<Promise<any> | null>(null);
  const [isQuotaBlocked, setIsQuotaBlocked] = useState(false);
  const [quotaBlockedMessage, setQuotaBlockedMessage] = useState<string | null>(null);
  const effectiveCreditBalance = session?.creditBalance ?? user?.creditBalance;
  const quotaGuardInput = {
    isAdmin,
    hasActiveSubscription: session?.hasActiveSubscription,
    isSubscriptionQuotaExhausted: session?.isSubscriptionQuotaExhausted,
    remainingSubscriptionQuota: session?.remainingSubscriptionQuota,
    creditBalance: effectiveCreditBalance,
    isQuotaBlocked,
    serverWarningMessage: session?.creditWarningMessage,
  };
  const isOutOfCredits = !canSendRoleplayTurn(quotaGuardInput);
  const lowCreditWarningMessage = !isOutOfCredits ? resolveRoleplayCreditWarning(quotaGuardInput) : null;
  const isOutOfCreditsRef = useRef(isOutOfCredits);
  useEffect(() => {
    isOutOfCreditsRef.current = isOutOfCredits;
  }, [isOutOfCredits]);
  const recognitionRef = useRef<any>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [recordingDurationSec, setRecordingDurationSec] = useState<number>(0);
  const [appliedHintTier, setAppliedHintTier] = useState<number | null>(null);
  const [celebratingMission, setCelebratingMission] = useState<{
    title: string;
    count: number;
    total: number;
    isAll: boolean;
  } | null>(null);
  const prevCompletedMissionIdsRef = useRef<Set<string | number>>(new Set());

  // Tối ưu hiệu năng 60fps: Đếm thời gian thu âm mượt mà bằng requestAnimationFrame, không re-render component cha
  const recordingTimerSpanRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    let rafId: number | null = null;
    let autoStopTimeout: any = null;
    if (isRecordingMic) {
      const start = performance.now();
      let lastShown = '';
      setRecordingDurationSec(0);
      const tick = (nowTs: number) => {
        if (!isRecordingMicRef.current) return;
        const elapsedSec = (nowTs - start) / 1000;
        const formatted = `${elapsedSec.toFixed(1)}s`;
        if (formatted !== lastShown && recordingTimerSpanRef.current) {
          lastShown = formatted;
          recordingTimerSpanRef.current.textContent = formatted;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      // Giới hạn 25s tự động chốt và chuyển sang Whisper để người học không phải đợi lâu
      autoStopTimeout = setTimeout(() => {
        if (isRecordingMicRef.current) {
          void stopSpeechRecognition();
        }
      }, 25000);
    } else {
      setRecordingDurationSec(0);
      if (recordingTimerSpanRef.current) {
        recordingTimerSpanRef.current.textContent = 'Nói';
      }
      if (silenceBarRef.current) {
        silenceBarRef.current.style.width = '0%';
      }
    }
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (autoStopTimeout) clearTimeout(autoStopTimeout);
    };
  }, [isRecordingMic]);


  // Chế độ Đàm thoại Rảnh tay 2 chiều liên tục (Mặc định: BẬT - tự động nghe sau khi AI nói, có guard chống gửi lặp)
  const [isHandsFreeMode, setIsHandsFreeMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('jcap_hands_free_mode');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const isHandsFreeModeRef = useRef(isHandsFreeMode);
  useEffect(() => {
    isHandsFreeModeRef.current = isHandsFreeMode;
    try {
      window.localStorage.setItem('jcap_hands_free_mode', String(isHandsFreeMode));
    } catch {}
  }, [isHandsFreeMode]);
  const handsFreeAutoListenTimeoutRef = useRef<any>(null);
  const isPlayingAiSpeechRef = useRef(false);
  useEffect(() => {
    isPlayingAiSpeechRef.current = isPlayingAiSpeech;
  }, [isPlayingAiSpeech]);
  const isSendingRef = useRef(false);
  const sessionConcludedRef = useRef(false);
  useEffect(() => {
    sessionConcludedRef.current = Boolean(
      session?.isNaturallyConcluded ||
      (session?.missions && session.missions.length > 0 && session.missions.every((m: any) => m.isCompleted))
    );
  }, [session]);
  const latestTranscriptRef = useRef('');
  const [quickReflexPrompt, setQuickReflexPrompt] = useState<string | null>(null);
  const [isBowing, setIsBowing] = useState(false);
  const hesitationTimerRef = useRef<any>(null);
  const deadlockTimerRef = useRef<any>(null);
  const overloadTimerRef = useRef<any>(null);
  const [encouragementMessage, setEncouragementMessage] = useState<string | null>(null);
  const [isContextBannerExpanded, setIsContextBannerExpanded] = useState(false);
  const [isLeftOpen, setIsLeftOpen] = useState(false); // Cột Trái (Nhiệm vụ & Cheat Sheet)
  const [isRightOpen, setIsRightOpen] = useState(false); // Cột Phải (Chi tiết Đánh giá - mặc định đóng để giữ không gian chat rộng rãi, mở khi bấm tin nhắn hoặc nút Đánh giá)


  // Cấu hình giọng đọc AI & Giọng đọc mẫu của người học (VOICEVOX)
  const [selectedVoiceId, setSelectedVoiceId] = useState<number>(() => scenarioVoiceService.getSelectedVoiceId());
  const [learnerVoiceId, setLearnerVoiceId] = useState<number>(2); // Giọng phát âm mẫu chuẩn (Mặc định: Shikoku Metan - ID 2)


  // Kiểm tra trạng thái Whisper STT Engine & Lazy prefetch âm thanh mẫu vào IndexedDB/RAM
  useEffect(() => {
    // Luôn reset availability để chắc chắn VOICEVOX được thử lại ngay khi vào phòng
    voicevoxService.resetAvailability();


    void scenarioVoiceService.isWhisperAvailable().then((avail) => {
      setIsWhisperEngineOnline(avail);
    });


    const timer = setTimeout(() => {
      void scenarioVoiceService.prefetchCommonPhrases(learnerVoiceId);
    }, 1200);


    return () => clearTimeout(timer);
  }, [learnerVoiceId]);
  const [isPlayingLearnerSample, setIsPlayingLearnerSample] = useState(false);
  const [playingLearnerText, setPlayingLearnerText] = useState<string | null>(null);
  // Quản lý audio thu âm thực tế của học viên để nghe lại (Voice Playback & A/B Comparison)
  const [playingUserAudioId, setPlayingUserAudioId] = useState<number | null>(null);
  const userAudioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const lastRecordedAudioUrlRef = useRef<string | null>(null);
  const userAudioMapRef = useRef<Map<number, string>>(new Map());


  // Phát lại âm thanh giọng nói của chính học viên
  const handlePlayUserAudio = (messageId: number, audioUrl: string) => {
    scenarioVoiceService.stopAllAudio();
    setIsPlayingAiSpeech(false);
    setPlayingMessageId(null);
    setIsPlayingLearnerSample(false);
    setPlayingLearnerText(null);


    if (playingUserAudioId === messageId) {
      if (userAudioPlayerRef.current) {
        userAudioPlayerRef.current.pause();
        userAudioPlayerRef.current = null;
      }
      setPlayingUserAudioId(null);
      return;
    }


    if (userAudioPlayerRef.current) {
      userAudioPlayerRef.current.pause();
      userAudioPlayerRef.current = null;
    }


    const resolvedUserAudio = resolveMediaUrl(audioUrl) || audioUrl;
    const audio = new Audio(resolvedUserAudio);
    userAudioPlayerRef.current = audio;
    setPlayingUserAudioId(messageId);


    audio.onended = () => {
      setPlayingUserAudioId(null);
      userAudioPlayerRef.current = null;
    };
    audio.onerror = () => {
      setPlayingUserAudioId(null);
      userAudioPlayerRef.current = null;
    };


    void audio.play().catch(() => {
      setPlayingUserAudioId(null);
      userAudioPlayerRef.current = null;
    });
  };


  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>([]);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);


  // AI Proactive Engagement (Chủ động gợi ý đồng hành khi người học im lặng > 14s)
  const [showProactiveHint, setShowProactiveHint] = useState(false);
  const [sessionHintUseCount, setSessionHintUseCount] = useState<number>(0);
  const sessionHintUseCountRef = useRef<number>(0);
  const [sessionHintOffersCount, setSessionHintOffersCount] = useState<number>(0);
  const sessionHintOffersCountRef = useRef<number>(0);
  const hasPriorUserMessagesRef = useRef<boolean>(false);
  const idleTimerRef = useRef<any>(null);
  const proactiveDismissedTurnRef = useRef<number>(-1);

  // Kích hoạt hiển thị Banner gợi ý chủ động và ghi nhận số lần chào mời trong phiên
  const triggerProactiveHint = useCallback(() => {
    setShowProactiveHint(true);
    setSessionHintOffersCount((c) => {
      const next = c + 1;
      sessionHintOffersCountRef.current = next;
      const currentSessionId = session?.id || session?.sessionId || sessionId;
      if (currentSessionId) {
        try {
          sessionStorage.setItem(`jcap_hint_offers_${currentSessionId}`, String(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, [session?.id, session?.sessionId, sessionId]);


  // Trạng thái sao chép và phát âm câu gợi ý bản xứ
  const [copiedFeedbackText, setCopiedFeedbackText] = useState(false);
  // Game Feel & Pro Micro-interactions: Combo Streak & Hanabi Sparkle Burst
  const [comboCount, setComboCount] = useState<number>(0);
  const comboCountRef = useRef<number>(0);
  useEffect(() => {
    comboCountRef.current = comboCount;
  }, [comboCount]);
  const [showSparkleBurst, setShowSparkleBurst] = useState<boolean>(false);
  const [sparkleText, setSparkleText] = useState<string>('Xuất sắc!');
  const [isPlayingAlternativeAudio, setIsPlayingAlternativeAudio] = useState(false);


  const syncedPeekSessionIdRef = useRef<number | string | null>(null);
  // Đồng bộ số lần đã dùng gợi ý và xem bản dịch trong phiên từ Backend DTO hoặc lịch sử tin nhắn
  useEffect(() => {
    if (session) {
      const currentSessionId = session.id || session.sessionId || sessionId;
      const isSameSession = syncedPeekSessionIdRef.current === currentSessionId;
      syncedPeekSessionIdRef.current = currentSessionId ?? null;
      const isUserMsg = (sender?: string) => {
        const s = (sender || '').toLowerCase().trim();
        return s === 'user' || s === 'learner' || s === 'me';
      };
      const hasPriorUserMsgs = Boolean(session.messages && session.messages.some((m) => isUserMsg(m.sender)));
      hasPriorUserMessagesRef.current = hasPriorUserMsgs;

      let storedOffers = 0;
      let storedHints = 0;
      if (currentSessionId) {
        try {
          storedOffers = Number(sessionStorage.getItem(`jcap_hint_offers_${currentSessionId}`) || '0');
          storedHints = Number(sessionStorage.getItem(`jcap_hint_used_${currentSessionId}`) || '0');
        } catch {
          // ignore
        }
      }

      const msgHints = session.messages?.filter(
        (m) => isUserMsg(m.sender) && m.linguisticFeedback?.speechDelivery?.hintLevelUsed != null && m.linguisticFeedback.speechDelivery.hintLevelUsed > 0
      ).length || 0;
      const priorHints = Math.max(session.totalHintTurnsUsed || 0, msgHints, storedHints);
      sessionHintUseCountRef.current = priorHints;
      setSessionHintUseCount(priorHints);

      // Nếu tiếp tục phiên dở dang (đã có tin nhắn người học) thì không còn là lần đầu mở gợi ý nữa
      const initialOffers = hasPriorUserMsgs ? Math.max(1, storedOffers) : storedOffers;
      sessionHintOffersCountRef.current = initialOffers;
      setSessionHintOffersCount(initialOffers);

      const priorPeeks = session.totalTranslationPeeksUsed || 0;
      const nextPeeks = isSameSession
        ? Math.max(sessionTranslationPeeksUsedRef.current, priorPeeks)
        : priorPeeks;
      sessionTranslationPeeksUsedRef.current = nextPeeks;
      setSessionTranslationPeeksUsed(nextPeeks);
    }
  }, [session?.id, session?.sessionId, sessionId, session?.totalHintTurnsUsed, session?.totalTranslationPeeksUsed, session?.messages]);

  // Phím tắt bàn phím (Escape đóng menu/modal)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSettingsOpen(false);
        setShowEndModal(false);
        setShowLeaveModal(false);
        setIsVoiceModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);


  // Trạng thái gõ bàn phím tiếng Nhật (IME composition: ngăn chặn Enter submit nhầm)
  const [isComposing, setIsComposing] = useState(false);


  // Dropdown Cài đặt hỗ trợ (Dịch, Furigana, Giọng AI, Tốc độ)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);


  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setIsSettingsOpen(false);
      }
    };
    if (isSettingsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isSettingsOpen]);


  useEffect(() => {
    let isCurrent = true;
    void scenarioVoiceService.getVoices().then((voices) => {
      if (isCurrent && voices && voices.length > 0) {
        setAvailableVoices(voices);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, []);


  // Tin nhắn & Chat
  const [inputText, setInputText] = useState('');
  const inputTextRef = useRef('');
  useEffect(() => {
    inputTextRef.current = inputText;
  }, [inputText]);
  const [isSending, setIsSending] = useState(false);
  useEffect(() => {
    isSendingRef.current = isSending;
  }, [isSending]);
  const [selectedMessageId, setSelectedMessageId] = useState<number | null>(null);
  // Theo dõi ID của tin nhắn AI mới nhất đang chạy hiệu ứng máy đánh chữ mượt mà (Claude style)
  const [streamingAiMessageId, setStreamingAiMessageId] = useState<number | null>(null);

  // M3: Danh sách ID tin nhắn đã mở soi nghĩa tiếng Việt trong phiên
  const [revealedAiTranslationIds, setRevealedAiTranslationIds] = useState<Set<number>>(() => new Set());
  const unlockedTranslationMsgIdsRef = useRef<Set<number>>(new Set());
  const [sessionTranslationPeeksUsed, setSessionTranslationPeeksUsed] = useState<number>(0);
  const sessionTranslationPeeksUsedRef = useRef<number>(0);
  const [turnPeekPenalty, setTurnPeekPenalty] = useState<number>(0);
  const [turnTranslationPeekCount, setTurnTranslationPeekCount] = useState<number>(0);

  // Trạng thái mở rộng bong bóng tin nhắn gợi ý trợ lý Sensei cho từng câu thoại người học
  const [expandedSumiInkMsgIds, setExpandedSumiInkMsgIds] = useState<Set<number>>(() => new Set());
  const toggleSumiInkMsg = useCallback((messageId: number) => {
    setExpandedSumiInkMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  }, []);

  // Game-like Floating Score Deduction Pill (-10đ Tự chủ, -30đ Tự chủ, etc.)
  const [floatingDeduction, setFloatingDeduction] = useState<{ text: string; id: number } | null>(null);
  const maxDeductedTierRef = useRef<number>(0);
  const maxDeductedPenaltyInTurnRef = useRef<number>(0);

  // M3: Túi đồ Vé soi nghĩa dự phòng (Roguelike Game Token)
  const [bonusPeekTokens, setBonusPeekTokens] = useState<number>(() => {
    try {
      const stored = window.localStorage.getItem('jcap_bonus_peek_tokens');
      return stored ? parseInt(stored, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });

  // Điều phối thông báo trừ điểm tự chủ: Toast chỉ hiển thị đúng 1 lần trong lượt nói
  // NGOẠI LỆ DUY NHẤT: khi mức phạt tăng cao hơn (vd: Cấp 1 -> Cấp 2 hoặc 5đ -> 10đ)
  const notifyDeduction = useCallback((penalty: number, label: string) => {
    if (penalty > 0) {
      setFloatingDeduction({ text: `-${penalty}đ Tự chủ`, id: Date.now() });
    } else {
      setFloatingDeduction({ text: '0đ (Ưu đãi lần đầu)', id: Date.now() });
    }
    setTimeout(() => {
      setFloatingDeduction((prev) => (prev?.id ? null : prev));
    }, 1800);

    // Kiểm tra quy tắc Toast duy nhất 1 lần (trừ phi mức phạt tăng cao hơn)
    if (penalty > 0 && penalty <= maxDeductedPenaltyInTurnRef.current) {
      return;
    }
    if (penalty === 0 && maxDeductedPenaltyInTurnRef.current > 0) {
      return;
    }
    maxDeductedPenaltyInTurnRef.current = Math.max(maxDeductedPenaltyInTurnRef.current, penalty);

    setToastMessage(label);
    setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const toggleAiTranslationPeek = (messageId: number) => {
    const isCurrentlyRevealed = revealedAiTranslationIds.has(messageId);
    setRevealedAiTranslationIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });

    // Chỉ tính lượt xem dịch nếu đây là lần đầu mở khóa câu AI này trong phiên (tránh double-trigger StrictMode)
    if (!isCurrentlyRevealed && !unlockedTranslationMsgIdsRef.current.has(messageId)) {
      unlockedTranslationMsgIdsRef.current.add(messageId);
      const nextSessionTotal = sessionTranslationPeeksUsedRef.current + 1;
      sessionTranslationPeeksUsedRef.current = nextSessionTotal;
      setSessionTranslationPeeksUsed(nextSessionTotal);
      translationPeekCountRef.current += 1;
      setTurnTranslationPeekCount((c) => c + 1);

      if (nextSessionTotal === 1) {
        notifyDeduction(0, 'Xem dịch câu AI: Miễn phí lần đầu trong phiên (0đ Tự chủ)');
      } else {
        setTurnPeekPenalty((prevPenalty) => {
          const newPenalty = Math.min(20, prevPenalty + 5);
          notifyDeduction(newPenalty, `Xem dịch câu AI: -${newPenalty}đ Tự chủ cho lượt nói này`);
          return newPenalty;
        });
      }
    }
  };

  // Lần đầu dùng gợi ý trong phiên chỉ dựa trên số lượt đã gửi có gợi ý (khớp Backend AssistancePolicy)
  const isFirstHintInSession = sessionHintUseCount === 0;
  // Banner chào mời chỉ ghi "Lần đầu" ở duy nhất lần xuất hiện đầu tiên khi chưa dùng gợi ý nào
  const isFirstHintOffer = sessionHintUseCount === 0 && sessionHintOffersCount === 0;

  // Tính trần tự chủ tối đa thời gian thực cho lượt nói hiện tại (Đồng bộ 100% với mức phạt hiển thị trên từng cấp)
  const currentTurnMaxAutonomy = useMemo(() => {
    const isFirstHint = isFirstHintInSession;
    let hintPenalty = 0;
    if (appliedHintTier === 1) {
      hintPenalty = isFirstHint ? 0 : 10;
    } else if (appliedHintTier === 2) {
      hintPenalty = isFirstHint ? 15 : 30;
    } else if (appliedHintTier === 3) {
      hintPenalty = isFirstHint ? 40 : 60;
    }
    const totalPenalty = hintPenalty + turnPeekPenalty;
    return Math.max(20, 100 - totalPenalty);
  }, [appliedHintTier, isFirstHintInSession, turnPeekPenalty]);

  // Gợi ý Hint
  const [hint, setHint] = useState<RoleplayHintDto | null>(null);
  const [isLoadingHint, setIsLoadingHint] = useState(false);


  // Cơ chế độc quyền hỗ trợ (Mutual Exclusion): Chỉ hiển thị DUY NHẤT 1 gợi ý tại 1 thời điểm
  const clearAllAssistance = useCallback(() => {
    if (hesitationTimerRef.current) clearTimeout(hesitationTimerRef.current);
    if (deadlockTimerRef.current) clearTimeout(deadlockTimerRef.current);
    if (overloadTimerRef.current) clearTimeout(overloadTimerRef.current);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    setHint(null);
    setQuickReflexPrompt(null);
    setEncouragementMessage(null);
    setShowProactiveHint(false);
  }, []);


  const setSingleAssistance = useCallback(
    (type: 'hint' | 'quickReflex' | 'encouragement' | 'proactive', payload?: any) => {
      setHint(type === 'hint' ? payload : null);
      setQuickReflexPrompt(type === 'quickReflex' ? payload : null);
      setEncouragementMessage(type === 'encouragement' ? payload : null);
      setShowProactiveHint(type === 'proactive');
    },
    []
  );


  // Modal kết thúc & Modal rời phòng
  const [showEndModal, setShowEndModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [isEnding, setIsEnding] = useState(false);


  // Toast notification & Flashcard Bookmark Integration
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [practiceBookmarkedVocabIds, setPracticeBookmarkedVocabIds] = useState<Set<number>>(new Set());
  const [practiceBookmarkedGrammarIds, setPracticeBookmarkedGrammarIds] = useState<Set<number>>(new Set());

  const handleToggleBookmark = async (
    type: 'Vocabulary' | 'Grammar',
    item: { id: number; text: string; subtext?: string; meaning?: string; exampleSentence?: string }
  ) => {
    const isVocab = type === 'Vocabulary';
    const isBookmarked = isVocab ? practiceBookmarkedVocabIds.has(item.id) : practiceBookmarkedGrammarIds.has(item.id);
    const setIds = isVocab ? setPracticeBookmarkedVocabIds : setPracticeBookmarkedGrammarIds;
    const itemLabel = isVocab ? 'từ vựng' : 'ngữ pháp';

    setIds((prev) => {
      const next = new Set(prev);
      if (isBookmarked) next.delete(item.id);
      else next.add(item.id);
      return next;
    });

    // Lưu đồng bộ vào localStorage để khi mở Kho Flashcard Đã Lưu luôn thấy ngay lập tức
    try {
      const rawLocal = localStorage.getItem('jcap_saved_flashcards');
      let localList: any[] = [];
      try { localList = rawLocal ? JSON.parse(rawLocal) : []; } catch {}
      if (!Array.isArray(localList)) localList = [];
      const existsIndex = localList.findIndex((it: any) => (it.word === item.text || it.pattern === item.text || it.frontText === item.text));
      if (isBookmarked && existsIndex >= 0) {
        localList.splice(existsIndex, 1);
      } else if (!isBookmarked && existsIndex < 0) {
        localList.push({
          id: item.id || Date.now(),
          type: isVocab ? 'vocab' : 'grammar',
          word: isVocab ? item.text : undefined,
          reading: item.subtext,
          pattern: !isVocab ? item.text : undefined,
          meaning: item.meaning,
          exampleSentence: item.exampleSentence,
          jlptLevel: session?.jlptLevel || session?.level || 'N4',
          savedAt: new Date().toISOString(),
        });
      }
      localStorage.setItem('jcap_saved_flashcards', JSON.stringify(localList));
    } catch {}

    const res = await flashcardService.toggleBookmark(
      type,
      item.id,
      isVocab
        ? { word: item.text, reading: item.subtext, meaning: item.meaning, jlptLevel: session?.jlptLevel || session?.level || 'N4' }
        : { pattern: item.text, meaning: item.meaning, exampleSentence: item.exampleSentence, jlptLevel: session?.jlptLevel || session?.level || 'N4' }
    );
    if (!res.success) {
      setIds((prev) => {
        const next = new Set(prev);
        if (isBookmarked) next.add(item.id);
        else next.delete(item.id);
        return next;
      });
      setToastMessage(res.message || `Không thể lưu ${itemLabel}.`);
    } else {
      const isSaved = res.data?.isBookmarked ?? !isBookmarked;
      if (isSaved) {
        setToastMessage(`Đã lưu ${itemLabel} 「${item.text}」 vào Flashcard!`);
      } else {
        setToastMessage(`Đã bỏ lưu ${itemLabel} 「${item.text}」 khỏi Flashcard.`);
      }
    }
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleToggleCheatVocabBookmark = (v: { id: number; word: string; reading?: string; meaning?: string }) =>
    handleToggleBookmark('Vocabulary', { id: v.id, text: v.word, subtext: v.reading, meaning: v.meaning });

  const handleToggleCheatGrammarBookmark = (g: { id: number; pattern: string; meaning?: string; exampleSentence?: string }) =>
    handleToggleBookmark('Grammar', { id: g.id, text: g.pattern, meaning: g.meaning, exampleSentence: g.exampleSentence });



  // Gamification & Micro-Celebration: Danh sách ID nhiệm vụ vừa hoàn thành (trong 4.5s)
  const [recentlyCompletedMissionIds, setRecentlyCompletedMissionIds] = useState<number[]>([]);


  // Tốc độ đọc AI (0.85x / 1.0x / 1.15x)
  const [speechRate, setSpeechRate] = useState<number>(() => scenarioVoiceService.getSpeechRate());

  // Tự động điều chỉnh tốc độ đọc giọng AI thích ứng theo cấp độ JLPT (N5: 0.85x, N4: 0.90x, N3+: 1.0x)
  useEffect(() => {
    if (session?.jlptLevel) {
      const defaultRate = scenarioVoiceService.getDefaultSpeechRateForLevel(session.jlptLevel);
      try {
        const stored = window.localStorage.getItem(`jcap_scenario_speech_rate_${session.jlptLevel.toUpperCase()}`);
        if (stored) {
          const parsed = parseFloat(stored);
          if (!Number.isNaN(parsed) && parsed >= 0.5 && parsed <= 2.0) {
            setSpeechRate(parsed);
            return;
          }
        }
      } catch {}
      setSpeechRate(defaultRate);
    }
  }, [session?.jlptLevel]);
  // Epoch theo dõi lượt thao tác của ô nhập văn bản: ngăn ngừa Faster-Whisper trễ đè Katakana rác lên ô đã xóa
  const inputEpochRef = useRef<number>(0);


  // Tab Bên trái: Nhiệm vụ vs Kiến thức trọng tâm
  const [sidebarTab, setSidebarTab] = useState<'missions' | 'knowledge'>('missions');
  // Phân tab Kiến thức trọng tâm: Từ vựng vs Ngữ pháp
  const [knowledgeSubTab, setKnowledgeSubTab] = useState<'vocab' | 'grammar'>('vocab');


  // Direction A & B augmentations: Return URL, LivingAvatar visemes, Telemetry counters
  const [searchParams] = useSearchParams();
  const rawReturnUrl = searchParams.get('return');
  const trimmedReturnUrl = (rawReturnUrl || '').trim();
  const returnUrl = trimmedReturnUrl && trimmedReturnUrl.startsWith('/') && !/^\/[/\\]/.test(trimmedReturnUrl) ? trimmedReturnUrl : null;

  // Blind Mode (Thử thách phản xạ 10s & Khóa gợi ý Active Recall)
  const isBlindMode = searchParams.get('mode') === 'blind' || searchParams.get('blind') === 'true';
  const [sttNotice, setSttNotice] = useState<string | null>(null);
  const [reflexCountdown, setReflexCountdown] = useState<number | null>(null);

  const triggerFloatingDeduction = useCallback((tier: number) => {
    // Chỉ kích hoạt khi mở cấp độ có mức trừ phạt cao hơn mức đã từng mở trong lượt này
    if (tier <= maxDeductedTierRef.current && maxDeductedTierRef.current > 0) return;
    maxDeductedTierRef.current = Math.max(maxDeductedTierRef.current, tier);

    const isFirstTime = sessionHintUseCountRef.current === 0;
    const penalty = tier === 1
      ? (isFirstTime ? 0 : 10)
      : tier === 2
        ? (isFirstTime ? 15 : 30)
        : (isFirstTime ? 40 : 60);

    const expectedMax = Math.max(20, 100 - penalty);

    const label = penalty > 0
      ? `Gợi ý Cấp ${tier}: -${penalty}đ Tự chủ (Tự chủ tối đa: ${expectedMax}/100đ${isFirstTime ? ' - Ưu đãi lần đầu' : ''})`
      : `Gợi ý Cấp 1: Miễn phí 0đ (Tự chủ tối đa: ${expectedMax}/100đ - Ưu đãi lần đầu)`;

    notifyDeduction(penalty, label);
  }, [notifyDeduction]);

  const [isLearnerUttering, setIsLearnerUttering] = useState(false);
  const isLearnerUtteringRef = useRef(false);
  useEffect(() => {
    isLearnerUtteringRef.current = isLearnerUttering;
  }, [isLearnerUttering]);
  const learnerUtterTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markLearnerUttering = useCallback(() => {
    isLearnerUtteringRef.current = true;
    setIsLearnerUttering(true);
    if (learnerUtterTimeoutRef.current) clearTimeout(learnerUtterTimeoutRef.current);
    learnerUtterTimeoutRef.current = setTimeout(() => {
      isLearnerUtteringRef.current = false;
      setIsLearnerUttering(false);
    }, 1800);
  }, []);

  useEffect(() => {
    // Chỉ kích hoạt đếm ngược 10s phản xạ trong Blind Mode, KHI AI ĐÃ DỨT LỜI NÓI và đang đợi người học
    if (!isBlindMode || isPlayingAiSpeech || isSending || sessionConcludedRef.current || !aiFinishedSpeakingAtRef.current) {
      setReflexCountdown(null);
      return;
    }

    setReflexCountdown(10);
    const interval = setInterval(() => {
      setReflexCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isBlindMode, isPlayingAiSpeech, isSending]);

  // Khi học viên đã thực sự cất tiếng nói hoặc gửi tin nhắn, dừng đếm ngược phản xạ
  useEffect(() => {
    if ((latestTranscriptRef.current && !isWhisperHallucination(latestTranscriptRef.current)) || (inputText && !isWhisperHallucination(inputText))) {
      setReflexCountdown(null);
    }
  }, [inputText]);


  // Adaptive Silence Ring timer (DOM ref update — 0 React re-render overhead)
  const silenceIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Cleanup ambient and recorded audio Blob on exit
  useEffect(() => {
    return () => {
      ukiyoSound.stopAmbientSound();
      if (lastRecordedAudioUrlRef.current) {
        URL.revokeObjectURL(lastRecordedAudioUrlRef.current);
        lastRecordedAudioUrlRef.current = null;
      }
    };
  }, []);

  // Viseme mouth sync fallback: chỉ chạy khi âm thanh AI thực sự đã phát (onplay) và chưa có stream viseme thật từ VOICEVOX
  const [currentViseme, setCurrentViseme] = useState<MouthViseme>('closed');
  useEffect(() => {
    if (!isAiAudioActuallyPlaying) {
      hasRealVisemeStreamRef.current = false;
      setCurrentViseme('closed');
      return;
    }
    const naturalVisemeSequence: MouthViseme[] = ['A', 'I', 'closed', 'O', 'E', 'A', 'N', 'U', 'I', 'closed'];
    let idx = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let isCancelled = false;

    const tick = () => {
      if (isCancelled || hasRealVisemeStreamRef.current) return;
      idx = (idx + 1) % naturalVisemeSequence.length;
      setCurrentViseme(naturalVisemeSequence[idx]);
      const nextDelay = 110 + (idx % 3) * 20;
      timer = setTimeout(tick, nextDelay);
    };

    timer = setTimeout(tick, 120);

    return () => {
      isCancelled = true;
      if (timer) clearTimeout(timer);
      setCurrentViseme('closed');
    };
  }, [isAiAudioActuallyPlaying]);


  // Telemetry metric counters for current turn (TikTok-style S1..S12)
  const hintLevelUsedRef = useRef<number>(0);
  const cachedTurnHintRef = useRef<RoleplayHintDto | null>(null);
  const translationPeekCountRef = useRef<number>(0);
  const retryCountRef = useRef<number>(0);


  // Average score summary for Eki-Stamp celebration
  const averageScore = useMemo(() => {
    if (!session || session.messages.length === 0) return 85;
    const scores: number[] = [];
    for (const msg of session.messages) {
      if (msg.sender === 'User' && msg.linguisticFeedback?.speechDelivery?.turnFluencyScore) {
        scores.push(msg.linguisticFeedback.speechDelivery.turnFluencyScore);
      }
    }
    if (scores.length === 0) return 85;
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  }, [session]);


  // Âm thanh chúc mừng Web Audio API singleton (Chime Migoto chuẩn JCAP qua ukiyoSoundEngine)
  const playMissionCompleteSound = () => {
    ukiyoSound.playMigotoChime();
  };


  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const [isScrolledUp, setIsScrolledUp] = useState(false);

  const handleDialogueScroll = useCallback(() => {
    const el = chatContainerRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsScrolledUp(distanceToBottom > 140);
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    setIsScrolledUp(false);
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const hasPlayedOpeningRef = useRef(false);


  // Helper an toàn lấy trạng thái đánh giá (tránh crash khi trường status/quickStatus null/undefined)
  const getFeedbackStatus = (feedback?: LinguisticFeedbackDto | null) => {
    if (!feedback) return 'good';
    const s = feedback.quickStatus || feedback.status || 'good';
    return s.toLowerCase();
  };


  // Dừng thu âm micro ngay lập tức và hủy mọi sự kiện STT nền
  const stopSpeechRecognition = async (
    options?: boolean | { forImmediateSend?: boolean; discardAudio?: boolean }
  ) => {
    const forImmediateSend = typeof options === 'boolean' ? options : Boolean(options?.forImmediateSend);
    const discardAudio = typeof options === 'object' && options !== null ? Boolean(options.discardAudio) : false;

    recordingEpochRef.current += 1;
    isRecordingMicRef.current = false;
    setIsRecordingMic(false);
    if (silenceIntervalRef.current) {
      clearInterval(silenceIntervalRef.current);
      silenceIntervalRef.current = null;
    }
    if (handsFreeFallbackTimerRef.current) {
      clearTimeout(handsFreeFallbackTimerRef.current);
      handsFreeFallbackTimerRef.current = null;
    }
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (deadlockTimerRef.current) {
      clearTimeout(deadlockTimerRef.current);
      deadlockTimerRef.current = null;
    }
    if (silenceBarRef.current) {
      silenceBarRef.current.style.width = '0%';
    }


    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.abort();
      } catch {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      recognitionRef.current = null;
    }

    if (discardAudio) {
      scenarioVoiceService.cancelAudioRecording();
      lastRecordedDurationSecondsRef.current = null;
      setIsProcessingStt(false);
      return;
    }

    // Dừng MediaRecorder và phân tích nhận diện bằng Whisper STT Engine
    const startEpoch = inputEpochRef.current;
    try {
      const audioResult = await scenarioVoiceService.stopAudioRecording();
      if (audioResult && audioResult.blob && audioResult.durationSeconds >= 0.15) {
        lastRecordedDurationSecondsRef.current = audioResult.durationSeconds;
        // Lưu audio URL để học viên có thể nghe lại phát âm của chính mình (thu hồi blob cũ tránh rò rỉ bộ nhớ)
        if (lastRecordedAudioUrlRef.current && lastRecordedAudioUrlRef.current.startsWith('blob:')) {
          URL.revokeObjectURL(lastRecordedAudioUrlRef.current);
        }
        const recordedUrl = URL.createObjectURL(audioResult.blob);
        lastRecordedAudioUrlRef.current = recordedUrl;


        setIsProcessingStt(true);
        const transcribePromise = scenarioVoiceService.transcribeWithWhisper(audioResult.blob);
        pendingWhisperPromiseRef.current = transcribePromise;
        const whisperRes = await transcribePromise;
        if (pendingWhisperPromiseRef.current === transcribePromise) {
          pendingWhisperPromiseRef.current = null;
        }
        // Ngăn Whisper ghi đè nếu người dùng đã thao tác phím hoặc xóa ô nhập
        if (!forImmediateSend && (inputEpochRef.current !== startEpoch || isSendingRef.current)) {
          console.info('[Scenario STT] Bỏ qua kết quả Whisper do người dùng đã thao tác/xóa/gửi ô nhập (epoch mismatch)');
          return;
        }

        if (whisperRes && typeof whisperRes.durationSeconds === 'number' && whisperRes.durationSeconds > 0) {
          lastRecordedDurationSecondsRef.current = whisperRes.durationSeconds;
        }

        if (whisperRes && whisperRes.text && whisperRes.text.trim()) {
          const rawText = whisperRes.text.trim();
          if (!isWhisperHallucination(rawText)) {
            if (!isSendingRef.current && !forImmediateSend) {
              setInputText(rawText);
              inputTextRef.current = rawText;
              latestTranscriptRef.current = rawText;
              setIsVoiceDraftLocked(true);
              markLearnerUttering();
            } else if (forImmediateSend) {
              // Luôn ưu tiên kết quả chính xác từ Faster-Whisper thay vì giữ chữ thô từ Web Speech
              latestTranscriptRef.current = rawText;
            }
            if (typeof whisperRes.confidence === 'number' && whisperRes.confidence > 0) {
              lastSpeechConfidenceRef.current = whisperRes.confidence;
            }
            if (whisperRes.audioUrl) {
              lastRecordedAudioUrlRef.current = whisperRes.audioUrl;
            }
          } else {
            console.warn('[Scenario STT] Bỏ qua ảo giác Whisper:', rawText);
          }
        } else {
          // Không dùng Web Speech fallback làm speechConfidence cho chấm điểm phát âm:
          // chỉ Faster-Whisper mới được quyền xác thực âm học để tránh chấm điểm ảo khi STT offline.
          // Fallback: Lưu audio lên server để học viên vẫn có link nghe lại.
          try {
            const serverUrl = await scenarioVoiceService.saveLearnerAudio(audioResult.blob);
            if (serverUrl) {
              lastRecordedAudioUrlRef.current = serverUrl;
            }
          } catch (e) {
            console.warn('[Scenario STT] Failed to save learner audio:', e);
          }
          if (!forImmediateSend && (latestTranscriptRef.current.trim() || inputTextRef.current.trim())) {
            setIsVoiceDraftLocked(true);
          }
          // Nếu cả Web Speech lẫn Whisper đều chưa bắt được từ nào
          if (!forImmediateSend && !inputText.trim() && !latestTranscriptRef.current) {
            setToastMessage('Chưa nhận diện được giọng nói. Hãy nói to, rõ ràng bằng tiếng Nhật (VD: こんにちは, すみません) hoặc kiểm tra micro.');
            setTimeout(() => setToastMessage(null), 4500);
          }
        }
      }
    } catch (err) {
      console.warn('[Scenario STT] Lỗi xử lý Whisper:', err);
    } finally {
      setIsProcessingStt(false);
    }
  };


  // Nhận diện giọng đọc theo vai khi kịch bản có nhiều nhân vật (Multi-role Voice Mapping)
  const getSpeakerVoiceId = (messageText: string): number => {
    if (session?.roleVoiceMappings) {
      for (const [roleName, voiceId] of Object.entries(session.roleVoiceMappings)) {
        if (
          messageText.startsWith(`[${roleName}]`) ||
          messageText.startsWith(`${roleName}:`) ||
          messageText.startsWith(`【${roleName}】`)
        ) {
          return voiceId;
        }
      }
    }
    return session?.recommendedAiVoiceId || selectedVoiceId;
  };


  // Cờ đánh dấu AI đã đệm lời trong lượt chờ hiện tại chưa (tránh nói lặp lại nhiều lần)
  const hasSpokenVocalFillerRef = useRef(false);
  const handsFreeFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Câu đệm tình huống nhẹ nhàng khi học viên ngập ngừng hoặc im lặng quá lâu
  const getSituationalVocalFiller = useCallback((): string => {
    const combined = `${session?.scenarioTitle || ''} ${session?.aiPersona || ''} ${session?.scenarioContext || ''}`.toLowerCase();
    const lastAiMsg = session?.messages?.filter((m) => m.sender?.toLowerCase() === 'ai').slice(-1)[0]?.japaneseText || '';

    if (/cafe|quán cafe|cà phê|tiệm|quán ăn|nhà hàng|ramen|ラーメン|combini|bán hàng|store|shop|barista|バリスタ|店長/.test(combined)) {
      if (/アレルギー|食材|変更|抜き/.test(lastAiMsg)) {
        return 'アレルギーや苦手な食材など、何でもお気軽に仰ってくださいね。';
      }
      if (/決まり|注文|いらっしゃい|おすすめ/.test(lastAiMsg)) {
        const fillers = [
          'どうぞ、メニューをゆっくりご覧になってお決めくださいね。',
          '何かおすすめやご不明な点はございますか？',
          'ごゆっくりで大丈夫ですよ。お決まりでしたらお呼びください。',
        ];
        return fillers[Math.floor(Math.random() * fillers.length)];
      }
      return 'どうぞ、ごゆっくりお選びください。';
    }
    if (/bác sĩ|khám bệnh|phòng khám|y tế|bệnh viện|clinic|doctor|病院/.test(combined)) {
      return '無理をなさらず、ゆっくりお話しくださいね。大丈夫ですよ。';
    }
    if (/phỏng vấn|xin việc|interview|công ty|sếp|面接|取引先|ビジネス/.test(combined)) {
      const interviewFillers = [
        '焦らなくて大丈夫ですよ。ご自身のペースでお話しください。',
        'どうぞ、緊張なさらずにリラックスしてくださいね。',
      ];
      return interviewFillers[Math.floor(Math.random() * interviewFillers.length)];
    }
    return '大丈夫ですか？ごゆっくりでいいですよ。';
  }, [session?.scenarioTitle, session?.aiPersona, session?.scenarioContext, session?.messages]);

  // Phát âm thanh giọng nói AI (VOICEVOX / Web Speech fallback) - Tích hợp DDA speedScale thích ứng ngầm
  const handlePlayMessageAudio = (
    messageId: number,
    text: string,
    customSpeedScale?: number,
    onAudioStarted?: () => void,
    voiceIdOverride?: number,
    rateOverride?: number
  ) => {
    // #193 fix: Luôn strip thẻ <ruby>/<rt>/<rp> trước khi truyền sang TTS để tránh lệch giọng đọc vs hiển thị
    const ttsText = stripRubyToPlainJapanese(text);
    if (playingMessageId === messageId && isPlayingAiSpeech) {
      scenarioVoiceService.stopAllAudio();
      isPlayingAiSpeechRef.current = false;
      setIsPlayingAiSpeech(false);
      setIsAiAudioActuallyPlaying(false);
      setPlayingMessageId(null);
      return;
    }

    // Đặt trạng thái AI đang nói đồng bộ TRƯỚC khi await stopSpeechRecognition / fetch TTS để chặn triệt để race mở micro
    // Nhưng chỉ bật isAiAudioActuallyPlaying (nhép miệng LivingAvatar) khi audio thực sự bắt đầu phát (onStart)
    recordingEpochRef.current += 1;
    lastVocalFillerRef.current = '';
    hasRealVisemeStreamRef.current = false;
    isPlayingAiSpeechRef.current = true;
    setIsPlayingAiSpeech(true);
    setIsAiAudioActuallyPlaying(false);
    setPlayingMessageId(messageId);

    const voiceToUse = voiceIdOverride ?? getSpeakerVoiceId(ttsText);
    const effectiveRate = typeof rateOverride === 'number' && rateOverride > 0
      ? rateOverride
      : (typeof customSpeedScale === 'number' && customSpeedScale > 0
          ? Number((speechRate * customSpeedScale).toFixed(2))
          : speechRate);

    void (async () => {
      await stopSpeechRecognition({ discardAudio: true });
      await scenarioVoiceService.playAiSpeech(
        ttsText,
        voiceToUse,
        () => {
          isPlayingAiSpeechRef.current = false;
          setIsPlayingAiSpeech(false);
          setIsAiAudioActuallyPlaying(false);
          hasRealVisemeStreamRef.current = false;
          setPlayingMessageId(null);
          setCurrentViseme('closed');
          aiFinishedSpeakingAtRef.current = Date.now();
          // Tự động mở micro đón câu trả lời sau khi AI kết thúc lượt nói (450ms Acoustic Guard Band chống vọng loa ngoài)
          if (isHandsFreeModeRef.current && !sessionConcludedRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
            if (handsFreeAutoListenTimeoutRef.current) {
              clearTimeout(handsFreeAutoListenTimeoutRef.current);
            }
            handsFreeAutoListenTimeoutRef.current = setTimeout(() => {
              if (!isRecordingMicRef.current && !isPlayingAiSpeechRef.current && !isOutOfCreditsRef.current) {
                startSpeechRecognition();
              }
            }, 450);


            // GIÀN GIÁO THÍCH ỨNG: Chờ người học phản hồi tự nhiên (AI đệm lời nhẹ nhàng nếu chờ quá 10s)
            if (deadlockTimerRef.current) clearTimeout(deadlockTimerRef.current);
            deadlockTimerRef.current = setTimeout(() => {
              void (async () => {
                if (!shouldRunDeadlockFiller({
                  isHandsFreeMode: isHandsFreeModeRef.current,
                  isSending: isSendingRef.current,
                  isPlayingAiSpeech: isPlayingAiSpeechRef.current,
                  isSessionConcluded: sessionConcludedRef.current,
                  hasSpokenFiller: hasSpokenVocalFillerRef.current,
                  isOutOfCredits: isOutOfCreditsRef.current,
                  isLearnerUttering: isLearnerUtteringRef.current,
                  hasUtteranceStarted: Boolean(firstUtteranceAtRef.current),
                  latestTranscript: latestTranscriptRef.current,
                  inputText: inputTextRef.current,
                })) {
                  return;
                }
                triggerProactiveHint();
                hasSpokenVocalFillerRef.current = true;
                // Khóa cờ AI đang nói và đợi micro dừng hẳn + hủy audio buffer cũ trước khi phát vocal filler
                recordingEpochRef.current += 1;
                isPlayingAiSpeechRef.current = true;
                setIsPlayingAiSpeech(true);
                await stopSpeechRecognition({ discardAudio: true });
                if (isSendingRef.current || sessionConcludedRef.current || isOutOfCreditsRef.current) {
                  isPlayingAiSpeechRef.current = false;
                  setIsPlayingAiSpeech(false);
                  setIsAiAudioActuallyPlaying(false);
                  return;
                }
                const filler = getSituationalVocalFiller();
                lastVocalFillerRef.current = filler;
                const voiceId = session?.recommendedAiVoiceId || selectedVoiceId;
                await scenarioVoiceService.playAiSpeech(
                  filler,
                  voiceId,
                  () => {
                    isPlayingAiSpeechRef.current = false;
                    setIsPlayingAiSpeech(false);
                    setIsAiAudioActuallyPlaying(false);
                    if (isHandsFreeModeRef.current && !sessionConcludedRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
                      setTimeout(() => {
                        if (!isRecordingMicRef.current && !isPlayingAiSpeechRef.current && !isOutOfCreditsRef.current) {
                          startSpeechRecognition();
                        }
                      }, 450);
                    }
                  },
                  effectiveRate,
                  () => {
                    isPlayingAiSpeechRef.current = true;
                    setIsPlayingAiSpeech(true);
                    setIsAiAudioActuallyPlaying(true);
                  }
                );
              })();
            }, 10000);
          }
        },
        effectiveRate,
        () => {
          // onStart: Khi âm thanh VOICEVOX THỰC SỰ vang lên từ loa
          isPlayingAiSpeechRef.current = true;
          setIsPlayingAiSpeech(true);
          setIsAiAudioActuallyPlaying(true);
          onAudioStarted?.();
        },
        (viseme) => {
          hasRealVisemeStreamRef.current = true;
          setCurrentViseme(viseme);
        }
      );
    })();
  };


  // Nâng cấp diễn đạt tự nhiên chuẩn bản xứ (Upgrade Phrasing)
  const handleUpgradePhrasing = (naturalText: string) => {
    stopSpeechRecognition();
    scenarioVoiceService.stopAllAudio();
    setIsPlayingAiSpeech(false);
    setPlayingMessageId(null);
    setInputText(naturalText);
    retryCountRef.current += 1;
    handlePlayLearnerSample(naturalText);
  };


  const handlePlayLearnerSample = (text: string) => {
    if (!text || !text.trim()) return;
    stopSpeechRecognition();


    if (isPlayingLearnerSample && playingLearnerText === text) {
      scenarioVoiceService.stopAllAudio();
      setIsPlayingLearnerSample(false);
      setPlayingLearnerText(null);
      return;
    }


    setPlayingLearnerText(text);
    setIsPlayingLearnerSample(true);


    void scenarioVoiceService.playAiSpeech(
      stripRubyToPlainJapanese(text),
      learnerVoiceId,
      () => {
        setIsPlayingLearnerSample(false);
        setPlayingLearnerText(null);
      },
      speechRate,
      () => {
        setIsPlayingLearnerSample(true);
      }
    );
  };


  // 1. Tải chi tiết phiên
  useEffect(() => {
    let isMounted = true;
    hasPlayedOpeningRef.current = false;


    const fetchSession = async () => {
      if (!sessionId || isNaN(sessionId)) {
        setLoadError('Mã phiên luyện tập không hợp lệ.');
        setIsLoading(false);
        return;
      }


      setIsLoading(true);
      setLoadError(null);
      setIsQuotaBlocked(false);
      setQuotaBlockedMessage(null);


      const res = await roleplayService.getSession(sessionId);


      if (!isMounted) return;


      if (res.success && res.data) {
        if (!isAdmin && typeof res.data.creditBalance === 'number') {
          creditService.updateLocalCreditBalance(res.data.creditBalance);
        }
        const initialAllowed = canSendRoleplayTurn({
          isAdmin,
          hasActiveSubscription: res.data.hasActiveSubscription,
          isSubscriptionQuotaExhausted: res.data.isSubscriptionQuotaExhausted,
          remainingSubscriptionQuota: res.data.remainingSubscriptionQuota,
          creditBalance: res.data.creditBalance ?? user?.creditBalance,
          isQuotaBlocked: false,
        });
        if (!initialAllowed && res.data.status !== 'Completed') {
          const msg =
            res.data.creditWarningMessage ||
            'Bạn chưa có đủ Credit (0 xu). Mặc dù bước khởi tạo kịch bản là miễn phí, việc trò chuyện với AI có tính phí — vui lòng nạp thêm Credit hoặc đăng ký Gói tháng để bắt đầu hội thoại.';
          setQuotaBlockedMessage(msg);
          setToastMessage(msg);
          setTimeout(() => setToastMessage(null), 5500);
        } else {
          const initWarn = resolveRoleplayCreditWarning({
            isAdmin,
            hasActiveSubscription: res.data.hasActiveSubscription,
            isSubscriptionQuotaExhausted: res.data.isSubscriptionQuotaExhausted,
            remainingSubscriptionQuota: res.data.remainingSubscriptionQuota,
            creditBalance: res.data.creditBalance ?? user?.creditBalance,
            serverWarningMessage: res.data.creditWarningMessage,
          });
          if (initWarn && res.data.status !== 'Completed') {
            setToastMessage(initWarn);
            setTimeout(() => setToastMessage(null), 4800);
          }
        }
        if (!Array.isArray(res.data.messages) || res.data.messages.length === 0) {
          const titleLower = (res.data.scenarioTitle || '').toLowerCase();
          const openingJp = titleLower.includes('ramen') || titleLower.includes('quán') || titleLower.includes('cafe')
            ? 'いらっしゃいませ！何名様ですか？カウンター席へどうぞ。ご注文はお決まりですか？'
            : titleLower.includes('ga ') || titleLower.includes('tàu') || titleLower.includes('đường')
            ? 'はい、駅員です。何かお困りですか？どちらまで行かれますか？'
            : 'こんにちは！本日はどのようなご用件でしょうか？どうぞお話しください。';
          const openingVi = titleLower.includes('ramen') || titleLower.includes('quán') || titleLower.includes('cafe')
            ? 'Xin kính chào quý khách! Quý khách đi mấy người ạ? Xin mời vào ghế quầy bar. Quý khách đã chọn được món chưa ạ?'
            : titleLower.includes('ga ') || titleLower.includes('tàu') || titleLower.includes('đường')
            ? 'Vâng, tôi là nhân viên nhà ga đây ạ. Bạn đang gặp khó khăn gì sao? Bạn muốn đi đến đâu ạ?'
            : 'Xin chào! Hôm nay bạn có yêu cầu gì cần hỗ trợ không ạ? Xin mời bạn cứ trao đổi nhé.';
          res.data.messages = [
            {
              id: -1,
              sender: 'Ai',
              japaneseText: openingJp,
              furiganaHtml: generateClientFuriganaHtml(openingJp),
              vietnameseMeaning: openingVi,
              createdAt: new Date().toISOString(),
            },
          ];
        }
        setSession(res.data);
        if (!aiFinishedSpeakingAtRef.current) {
          aiFinishedSpeakingAtRef.current = Date.now();
        }
        if (isHandsFreeModeRef.current) {
          void scenarioVoiceService.warmUpMicrophone();
        }


        // Tự động gán giọng AI chuẩn tối ưu theo Persona của kịch bản
        if (res.data.recommendedAiVoiceId && res.data.recommendedAiVoiceId > 0) {
          setSelectedVoiceId(res.data.recommendedAiVoiceId);
        }
        if (res.data.recommendedLearnerVoiceId && res.data.recommendedLearnerVoiceId > 0) {
          setLearnerVoiceId(res.data.recommendedLearnerVoiceId);
        }


        // Tự động chọn tin nhắn học viên mới nhất có feedback (nếu có)
        const lastUserMsg = [...res.data.messages]
          .reverse()
          .find((m) => m.sender === 'User' && m.linguisticFeedback);
        if (lastUserMsg) {
          setSelectedMessageId(lastUserMsg.id);
        }


        const sessionLevel = res.data.jlptLevel || res.data.level;
        const adaptiveRate = scenarioVoiceService.getSpeechRate(sessionLevel);
        setSpeechRate(adaptiveRate);

        // Tự động phát âm thanh câu mở đầu đầu tiên của AI nếu autoPlay bật và phiên chưa có lượt nói từ User
        const hasNoUserMessages = !res.data.messages.some((m) => m.sender === 'User');
        const openingAiMsg = res.data.messages.find((m) => m.sender === 'Ai');
        if (openingAiMsg?.japaneseText) {
          void scenarioVoiceService.prefetchAudio(openingAiMsg.japaneseText, res.data.recommendedAiVoiceId || undefined);
        }
        if (
          !hasPlayedOpeningRef.current &&
          autoPlayAudioRef.current &&
          hasNoUserMessages &&
          openingAiMsg?.japaneseText
        ) {
          hasPlayedOpeningRef.current = true;
          handlePlayMessageAudio(openingAiMsg.id, openingAiMsg.japaneseText, undefined, undefined, res.data.recommendedAiVoiceId || undefined, adaptiveRate);
        }
      } else {
        setLoadError(res.message || 'Không thể tải dữ liệu phiên luyện tập.');
      }


      setIsLoading(false);
    };


    void fetchSession();


    return () => {
      isMounted = false;
      ukiyoSound.stopAmbientSound();
    };
  }, [sessionId]);


  // Quản lý đồng hồ im lặng để AI chủ động gợi ý (Proactive Idle Assist - cho chế độ bấm nói thủ công)
  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }


    // Chỉ đếm ngược khi AI không nói, micro đang tắt, người học không gõ/nói, kịch bản chưa kết thúc, còn credit, chưa mở hint, và không ở chế độ Rảnh tay
    if (proactiveDismissedTurnRef.current === session?.messages.length) return;
    if (
      shouldRunManualIdleFiller({
        isHandsFreeMode,
        isSending,
        isPlayingAiSpeech,
        isRecordingMic: isRecordingMic || isRecordingMicRef.current,
        isSessionConcluded: Boolean(session?.isNaturallyConcluded),
        hasHint: Boolean(hint),
        isOutOfCredits,
      })
    ) {
      idleTimerRef.current = setTimeout(() => {
        void (async () => {
          if (
            !shouldRunManualIdleFiller({
              isHandsFreeMode: isHandsFreeModeRef.current,
              isSending: isSendingRef.current,
              isPlayingAiSpeech: isPlayingAiSpeechRef.current,
              isRecordingMic: isRecordingMicRef.current,
              isSessionConcluded: sessionConcludedRef.current,
              hasHint: Boolean(hint),
              isOutOfCredits: isOutOfCreditsRef.current,
              hasSpokenFiller: hasSpokenVocalFillerRef.current,
            })
          ) {
            return;
          }
          triggerProactiveHint();
          hasSpokenVocalFillerRef.current = true;
          recordingEpochRef.current += 1;
          isPlayingAiSpeechRef.current = true;
          setIsPlayingAiSpeech(true);
          await stopSpeechRecognition({ discardAudio: true });
          if (isSendingRef.current || isOutOfCreditsRef.current || sessionConcludedRef.current) {
            isPlayingAiSpeechRef.current = false;
            setIsPlayingAiSpeech(false);
            return;
          }
          const filler = getSituationalVocalFiller();
          lastVocalFillerRef.current = filler;
          const voiceId = session?.recommendedAiVoiceId || selectedVoiceId;
          await scenarioVoiceService.playAiSpeech(
            filler,
            voiceId,
            () => {
              isPlayingAiSpeechRef.current = false;
              setIsPlayingAiSpeech(false);
            },
            speechRate,
            () => {
              isPlayingAiSpeechRef.current = true;
              setIsPlayingAiSpeech(true);
            }
          );
        })();
      }, 12000); // Sau 12s không có hoạt động ở chế độ thủ công -> AI nhẹ nhàng đệm lời và hiện banner nhắc
    }
  }, [isHandsFreeMode, isSending, isPlayingAiSpeech, isRecordingMic, isOutOfCredits, session?.isNaturallyConcluded, hint, speechRate, selectedVoiceId, session?.recommendedAiVoiceId, session?.messages.length, getSituationalVocalFiller, triggerProactiveHint]);


  useEffect(() => {
    // Không restart timer khi banner đang hiển thị — tránh vòng lặp:
    // showProactiveHint=true -> re-render -> effect chạy -> resetIdleTimer -> timer kích hoạt -> showProactiveHint=true -> ...
    if (showProactiveHint) return;
    resetIdleTimer();
    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
    };
  }, [session?.messages.length, isSending, isPlayingAiSpeech, showProactiveHint, resetIdleTimer]);


  // Cuộn xuống tin nhắn mới nhất
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.messages, isSending]);


  // Đếm nhiệm vụ hoàn thành
  const completedMissionsCount = useMemo(
    () => session?.missions.filter((m) => m.isCompleted).length ?? 0,
    [session?.missions]
  );
  const totalMissionsCount = session?.missions.length ?? 0;
  const progressPercent = totalMissionsCount > 0 ? Math.round((completedMissionsCount / totalMissionsCount) * 100) : 0;
  const isAllMissionsCompleted = totalMissionsCount > 0 && completedMissionsCount >= totalMissionsCount;


  // Giờ sinh học (Circadian) theo giờ thực tế Việt Nam (UTC+7)
  const circadianInfo = useMemo(() => {
    const hour = (new Date().getUTCHours() + 7) % 24;
    if (hour >= 5 && hour < 11) {
      return {
        label: 'Ban mai',
        subtext: '朝 (Asa)',
        badgeClass: 'bg-[var(--sora-soft)] text-[var(--warning)] border-[var(--warning)]/30',
        stageGradient: 'bg-gradient-to-r from-[var(--sora-soft)] via-[var(--paper-50)] to-[var(--ai-soft)]',
        icon: '',
      };
    }
    if (hour >= 11 && hour < 18) {
      return {
        label: 'Ban trưa & chiều',
        subtext: '昼 (Hiru)',
        badgeClass: 'bg-[var(--ai-soft)] text-[var(--ai)] border-[var(--ai)]/30',
        stageGradient: 'bg-gradient-to-r from-[var(--ai-soft)] via-[var(--paper-50)] to-[var(--paper-100)]',
        icon: '',
      };
    }
    return {
      label: 'Đêm muộn',
      subtext: '夜 (Yoru)',
      badgeClass: 'bg-[var(--paper-200)] text-[var(--sumi)] border-[var(--line-strong)]',
      stageGradient: 'bg-gradient-to-r from-[var(--paper-200)] via-[var(--sora-soft)] to-[var(--ai-soft)]',
      icon: '',
    };
  }, []);


  // --- DỮ LIỆU ĐỘNG CHO SÂN KHẤU ĐIỆN ẢNH TƯƠNG TÁC (ADAPTIVE CINEMA STAGE) ---
  const activeMissionIndex = useMemo(() => {
    if (!session?.missions) return -1;
    return session.missions.findIndex((m) => !m.isCompleted);
  }, [session?.missions]);


  const activeMission = useMemo(() => {
    if (!session?.missions || activeMissionIndex === -1) return null;
    return session.missions[activeMissionIndex];
  }, [session?.missions, activeMissionIndex]);


  const latestAiMessage = useMemo(() => {
    if (!session?.messages || session.messages.length === 0) return null;
    for (let i = session.messages.length - 1; i >= 0; i--) {
      if (session.messages[i].sender === 'Ai') return session.messages[i];
    }
    return null;
  }, [session?.messages]);


  const latestUserMessage = useMemo(() => {
    if (!session?.messages || session.messages.length === 0) return null;
    for (let i = session.messages.length - 1; i >= 0; i--) {
      if (session.messages[i].sender !== 'Ai') return session.messages[i];
    }
    return null;
  }, [session?.messages]);


  // Tự động sinh Gợi ý Ngôn ngữ Bối cảnh (Contextual Prompts) thích ứng 100% mọi kịch bản trong dự án
  const dynamicStageProps = useMemo(() => {
    if (!session) return [];
    const theme = detectScenarioTheme(session.scenarioTitle, session.aiPersona);


    const inferIcon = (jp: string, vi: string): string => {
      const combined = `${jp} ${vi}`.toLowerCase();
      if (/カード|現金|支払|会計|円|いくら|thẻ|tiền|thanh toán|giá/.test(combined)) return '金';
      if (/味玉|玉子|卵|トッピング|チャーシュー|ねぎ|trứng|topping|thêm/.test(combined)) return '具';
      if (/麺|ラーメン|スープ|硬|濃|うどん|そば|mì|nước dùng|sợi|món/.test(combined)) return '麺';
      if (/コーヒー|水|お茶|抹茶|ビール|ドリンク|nước|trà|cà phê|uống/.test(combined)) return '飲';
      if (/切符|駅|電車|新幹線|ホーム|乗|改札|空港|vé|tàu|ga|sân bay|chuyến/.test(combined)) return '切';
      if (/荷物|宅配便|スーツケース|送|箱|hành lý|bưu phẩm|gửi hàng|gói hàng/.test(combined)) return '荷';
      if (/時間|時|明日|今日|予約|シフト|午前|午後|giờ|hẹn|lịch|ca làm/.test(combined)) return '時';
      if (/仕事|面接|経験|志望|御社|会社|バイト|phỏng vấn|công ty|kinh nghiệm|ứng tuyển/.test(combined)) return '職';
      if (/薬|痛|熱|病院|アレルギー|症状|thuốc|đau|dị ứng|bệnh|khám/.test(combined)) return '薬';
      if (/コピー|マルチ|チケット|袋|温め|弁当|máy in|túi|hâm nóng|cơm hộp/.test(combined)) return '店';
      if (/部屋|チェックイン|鍵|温泉|予約|phòng|khách sạn|suối nước nóng/.test(combined)) return '宿';
      switch (theme) {
        case 'ramen': return '';
        case 'cafe': return '珈';
        case 'konbini': return '';
        case 'train': return '';
        case 'office': return '';
        case 'zen': return '';
        default: return '';
      }
    };


    const buildNaturalPhrase = (word: string): string => {
      const clean = sanitizeDisplayJapanese(word);
      if (!clean) return 'はい、お願いします。';
      // Nếu đã là một câu hoàn chỉnh hoặc cụm dài
      if (clean.length > 9 || /[。！？ますですか]$/.test(clean)) {
        return clean.endsWith('。') || clean.endsWith('？') || clean.endsWith('！') ? clean : `${clean}。`;
      }
      // Kiểm tra xem trong ngữ pháp mục tiêu có câu ví dụ chứa từ này không
      const matchingGrammar = session.targetGrammars?.find(
        (g) => g.exampleSentence && g.exampleSentence.includes(clean) && containsJapanese(g.exampleSentence)
      );
      if (matchingGrammar?.exampleSentence) {
        return sanitizeDisplayJapanese(matchingGrammar.exampleSentence);
      }
      if (theme === 'office') {
        return `${clean}についてお話しします。`;
      }
      if (theme === 'train') {
        return `すみません、${clean}はどこですか？`;
      }
      return `すみません、${clean}をお願いします。`;
    };


    const propsList: Array<{
      id: string;
      icon: string;
      labelJp: string;
      reading?: string;
      meaningVi: string;
      actionSentenceJp: string;
      isHighlight?: boolean;
    }> = [];
    const seenJp = new Set<string>();


    // 1. Nếu nhiệm vụ hiện tại có chứa từ tiếng Nhật (ví dụ trong ngoặc như 味玉), ưu tiên đưa lên đầu làm từ khóa nhiệm vụ!
    if (activeMission) {
      const missionJpMatches = (`${activeMission.content} ${activeMission.target || ''}`).match(/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]{2,}/g);
      if (missionJpMatches) {
        for (const kw of missionJpMatches.slice(0, 2)) {
          if (!seenJp.has(kw)) {
            seenJp.add(kw);
            propsList.push({
              id: `mission-kw-${kw}`,
              icon: '',
              labelJp: kw,
              meaningVi: activeMission.content.length > 28 ? activeMission.content.slice(0, 28) + '…' : activeMission.content,
              actionSentenceJp: buildNaturalPhrase(kw),
              isHighlight: true,
            });
          }
        }
      }
    }


    // 2. Từ vựng mục tiêu của kịch bản (targetVocabularies)
    if (session.targetVocabularies && session.targetVocabularies.length > 0) {
      for (const v of session.targetVocabularies) {
        const cleanWord = sanitizeDisplayJapanese(v.word);
        if (cleanWord && containsJapanese(cleanWord) && !seenJp.has(cleanWord) && propsList.length < 4) {
          seenJp.add(cleanWord);
          propsList.push({
            id: `vocab-${v.id || cleanWord}`,
            icon: inferIcon(cleanWord, v.meaning || ''),
            labelJp: cleanWord,
            reading: v.reading,
            meaningVi: v.meaning || 'Từ vựng trọng tâm',
            actionSentenceJp: buildNaturalPhrase(cleanWord),
          });
        }
      }
    }


    // 3. Mẫu ngữ pháp mục tiêu của kịch bản (targetGrammars)
    if (session.targetGrammars && session.targetGrammars.length > 0 && propsList.length < 4) {
      for (const g of session.targetGrammars) {
        const cleanPattern = sanitizeDisplayJapanese(g.pattern.replace(/[〜~]/g, '').trim());
        const example = g.exampleSentence && containsJapanese(g.exampleSentence)
          ? sanitizeDisplayJapanese(g.exampleSentence)
          : buildNaturalPhrase(cleanPattern);
        if (cleanPattern && containsJapanese(cleanPattern) && !seenJp.has(cleanPattern) && propsList.length < 4) {
          seenJp.add(cleanPattern);
          propsList.push({
            id: `grammar-${g.id || cleanPattern}`,
            icon: '',
            labelJp: g.pattern,
            meaningVi: g.meaning || 'Mẫu câu mục tiêu',
            actionSentenceJp: example,
          });
        }
      }
    }


    // 4. Fallback thông minh theo bối cảnh nếu kịch bản chưa có từ vựng trong DB
    if (propsList.length < 3) {
      const themeFallbacks: Record<string, Array<{ icon: string; labelJp: string; meaningVi: string; actionSentenceJp: string }>> = {
        ramen: [
          { icon: '', labelJp: '麺を硬めで', meaningVi: 'Chọn mì sợi cứng', actionSentenceJp: 'すみません、麺を硬めでお願いします。' },
          { icon: '', labelJp: '味玉を追加', meaningVi: 'Thêm trứng lòng đào', actionSentenceJp: '味玉をトッピングでお願いします。' },
          { icon: '', labelJp: 'カードで支払う', meaningVi: 'Hỏi thanh toán thẻ', actionSentenceJp: 'カードで支払うことはできますか？' },
        ],
        konbini: [
          { icon: '', labelJp: '宅配便を送る', meaningVi: 'Gửi bưu phẩm', actionSentenceJp: 'すみません、宅配便をお願いします。' },
          { icon: '', labelJp: '午前の時間帯', meaningVi: 'Chọn khung giờ sáng', actionSentenceJp: '明日の午前中でお願いします。' },
          { icon: '', labelJp: 'コピー機の使い方', meaningVi: 'Hỏi cách dùng máy in', actionSentenceJp: 'マルチコピー機の使い方を教えていただけますか？' },
        ],
        train: [
          { icon: '', labelJp: '切符を買う', meaningVi: 'Mua vé tàu', actionSentenceJp: 'すみません、新宿までの切符をお願いします。' },
          { icon: '', labelJp: '乗り場を確認', meaningVi: 'Hỏi sân ga tàu chạy', actionSentenceJp: 'この電車は何番線から出ますか？' },
          { icon: '', labelJp: '次の発車時刻', meaningVi: 'Hỏi giờ tàu tiếp theo', actionSentenceJp: '次の電車は何時ですか？' },
        ],
        office: [
          { icon: '', labelJp: '自己紹介・経験', meaningVi: 'Chia sẻ kinh nghiệm', actionSentenceJp: 'これまでの経験についてお話しします。' },
          { icon: '', labelJp: 'シフトの希望', meaningVi: 'Nêu nguyện vọng ca làm', actionSentenceJp: '週に三日、夕方のシフトを希望しています。' },
          { icon: '', labelJp: '志望動機', meaningVi: 'Lý do ứng tuyển', actionSentenceJp: '御社のサービスに魅力を感じて応募いたしました。' },
        ],
        cafe: [
          { icon: '', labelJp: 'おすすめを聞く', meaningVi: 'Hỏi món gợi ý', actionSentenceJp: 'おすすめのメニューは何ですか？' },
          { icon: '', labelJp: 'ホットで注文', meaningVi: 'Gọi đồ uống nóng', actionSentenceJp: 'ホットコーヒーを一つお願いします。' },
          { icon: '', labelJp: 'お会計', meaningVi: 'Thanh toán hóa đơn', actionSentenceJp: 'すみません、お会計をお願いします。' },
        ],
        zen: [
          { icon: '', labelJp: '挨拶・お礼', meaningVi: 'Chào hỏi & Cảm ơn', actionSentenceJp: '本日はよろしくお願いいたします。' },
          { icon: '', labelJp: '予約の確認', meaningVi: 'Xác nhận đặt chỗ', actionSentenceJp: '予約したグエンと申します。' },
          { icon: '', labelJp: '質問する', meaningVi: 'Hỏi thêm thông tin', actionSentenceJp: '少しお伺いしてもよろしいでしょうか？' },
        ],
      };
      const fbList = themeFallbacks[theme] || themeFallbacks.zen;
      for (const fb of fbList) {
        if (!seenJp.has(fb.labelJp) && propsList.length < 4) {
          seenJp.add(fb.labelJp);
          propsList.push({
            id: `fb-${fb.labelJp}`,
            ...fb,
          });
        }
      }
    }


    // 5. Luôn đính kèm 1 mẫu câu Phản xạ Cứu nguy chuẩn Nhật (Nhờ nói lại / Giải thích lại)
    propsList.push({
      id: 'coping-repeat',
      icon: '',
      labelJp: 'もう一度お願いします',
      meaningVi: 'Nhờ nhắc lại lịch sự',
      actionSentenceJp: 'すみません、もう一度ゆっくりお願いできますか？',
    });


    return propsList.slice(0, 5);
  }, [session, activeMission]);


  // Ojigi cúi chào mở đầu kịch bản & khi hoàn thành nhiệm vụ
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsBowing(true);
      setTimeout(() => setIsBowing(false), 1400);
    }, 700);
    return () => clearTimeout(timer);
  }, [sessionId]);


  const prevCompletedCountRef = useRef(0);
  useEffect(() => {
    if (!session?.missions || !Array.isArray(session.missions)) return;
    const completedList = session.missions.filter((m) => m?.isCompleted);
    const newCompletedCount = completedList.length;

    if (newCompletedCount > prevCompletedCountRef.current && prevCompletedCountRef.current > 0) {
      // Xác định nhiệm vụ vừa mới được đánh dấu hoàn thành
      const newlyFinished = completedList.find((m) => m && !prevCompletedMissionIdsRef.current?.has(m.id || m.missionId || m.content));
      const missionTitle = newlyFinished?.content || newlyFinished?.target || 'Mục tiêu hội thoại';
      const isAll = newCompletedCount >= (session.missions.length || 0);

      setCelebratingMission({
        title: typeof missionTitle === 'string' ? missionTitle : 'Mục tiêu hội thoại',
        count: newCompletedCount,
        total: session.missions.length,
        isAll,
      });

      setIsBowing(true);
      setTimeout(() => setIsBowing(false), 1600);

      // Tự động đóng banner vinh danh sau 3.8s
      const timer = setTimeout(() => {
        setCelebratingMission(null);
      }, 3800);
      return () => clearTimeout(timer);
    }

    prevCompletedCountRef.current = newCompletedCount;
    prevCompletedMissionIdsRef.current = new Set(completedList.map((m) => m?.id || m?.missionId || m?.content).filter(Boolean));
  }, [completedMissionsCount, session?.missions]);

  // M2: Live Momentum (Thanh năng lượng / Phong độ hội thoại dựa trên các lượt nói gần nhất)
  const liveMomentum = useMemo(() => {
    if (!session?.messages) {
      return {
        level: 'starting',
        label: 'Khởi động ',
        detail: 'Bắt đầu cuộc trò chuyện',
        points: 0,
        badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
      };
    }
    const userMsgs = session.messages.filter((m) => m.sender === 'User' && m.linguisticFeedback);
    if (userMsgs.length === 0) {
      return {
        level: 'starting',
        label: 'Khởi động ',
        detail: 'Hãy nói câu đầu tiên',
        points: 0,
        badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
      };
    }

    const recent = userMsgs.slice(-4);
    let pts = 0;
    for (const msg of recent) {
      const fb = msg.linguisticFeedback;
      const status = getFeedbackStatus(fb);
      if (status === 'good') pts += 3;
      else if (status === 'warning') pts += 1;
      else if (status === 'error') pts = Math.max(0, pts - 1);

      if ((fb?.speechDelivery?.turnAutonomyScore ?? 100) >= 95) pts += 1;
      if ((fb?.speechDelivery?.turnFluencyScore ?? 0) >= 85) pts += 1;
    }

    if (pts >= 12) {
      return {
        level: 'peak',
        label: 'Phong độ đỉnh cao ',
        detail: 'Phản xạ chuẩn xác, tự chủ tuyệt đối!',
        points: pts,
        badgeClass: 'bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 text-slate-950 font-black shadow-xs ring-2 ring-amber-300 animate-pulse',
      };
    } else if (pts >= 7) {
      return {
        level: 'flowing',
        label: 'Đang vào nhịp',
        detail: 'Đối thoại rất lưu loát và tự nhiên',
        points: pts,
        badgeClass: 'bg-gradient-to-r from-sky-500 to-blue-600 text-white font-bold shadow-xs',
      };
    } else if (pts >= 3) {
      return {
        level: 'building',
        label: 'Đang tiến bộ ',
        detail: 'Giữ vững nhịp phản xạ',
        points: pts,
        badgeClass: 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold',
      };
    }
    return {
      level: 'starting',
      label: 'Khởi động ',
      detail: 'Đang lấy đà phản xạ',
      points: pts,
      badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200 font-medium',
    };
  }, [session?.messages]);


  // Derived Avatar State for LivingAvatar
  const [avatarEmotionOverride, setAvatarEmotionOverride] = useState<'puzzled' | 'delighted' | null>(null);

  const avatarState: AvatarState = isBowing
    ? 'bowing'
    : isSending
    ? 'thinking'
    : avatarEmotionOverride
    ? avatarEmotionOverride
    : isAiAudioActuallyPlaying
    ? 'speaking'
    : isRecordingMic
    ? 'listening'
    : isAllMissionsCompleted || session?.isNaturallyConcluded
    ? 'cheering'
    : 'idle';


  // Lấy tin nhắn người dùng được chọn để hiển thị ở Cột Phải
  const selectedMessage = useMemo(() => {
    if (!session || !selectedMessageId) return null;
    return session.messages.find((m) => m.id === selectedMessageId && m.sender === 'User') ?? null;
  }, [session, selectedMessageId]);




  // 2. Gửi tin nhắn học viên (Optimistic UI update) - Hỗ trợ cả FormEvent và Direct text từ Hands-Free Voice Loop
  const handleSendMessage = async (
    eOrText?: React.FormEvent | string,
    voiceTurnMeta?: { recordedDurationSeconds?: number | null; fromVoiceAutoSubmit?: boolean }
  ) => {
    let customText: string | undefined;
    if (typeof eOrText === 'string') {
      customText = eOrText;
    } else if (eOrText && 'preventDefault' in eOrText) {
      eOrText.preventDefault();
    }


    clearAllAssistance();
    hasSpokenVocalFillerRef.current = false;


    // Ngăn chặn submit khi người dùng đang bấm Enter để chọn chữ Hán Kanji từ bộ gõ IME
    if (isComposing) {
      return;
    }

    // Chặn trước khi ghi optimistic bubble nếu hết credit / hạn mức (#194 & #153)
    if (isOutOfCreditsRef.current) {
      await stopSpeechRecognition({ discardAudio: true });
      setToastMessage(
        quotaBlockedMessage ||
          'Số dư credit đã hết. Vui lòng nạp thêm Credit hoặc đăng ký Gói hội viên để tiếp tục.'
      );
      setTimeout(() => setToastMessage(null), 4500);
      return;
    }


    // DỪNG THU ÂM & DẬP TOÀN BỘ ÂM THANH NGAY LẬP TỨC khi người dùng bấm gửi
    // Nếu micro đang bật, chờ thu âm & giải mã Whisper hoàn tất trước khi gửi để lượt nói 1 câu luôn có đủ điểm Phản xạ & Phát âm
    const hasPreCapturedVoice =
      Boolean(voiceTurnMeta?.fromVoiceAutoSubmit) ||
      Boolean(micStartedAtRef.current && lastRecordedDurationSecondsRef.current != null);
    const wasRecordingMic = isRecordingMicRef.current || Boolean(micStartedAtRef.current) || Boolean(voiceTurnMeta?.fromVoiceAutoSubmit);
    if (isRecordingMicRef.current) {
      await stopSpeechRecognition(true);
    } else if (!hasPreCapturedVoice) {
      await stopSpeechRecognition({ discardAudio: true });
    }
    // Chờ tiến trình Whisper STT hoàn tất nếu đang giải mã dở để lấy trọn vẹn điểm âm học
    if (pendingWhisperPromiseRef.current) {
      try {
        await pendingWhisperPromiseRef.current;
      } catch {
        // ignore
      }
    }
    scenarioVoiceService.stopAllAudio();
    isPlayingAiSpeechRef.current = false;
    setIsPlayingAiSpeech(false);


    const trimmed = (customText ?? (inputText || latestTranscriptRef.current)).trim();
    if (!trimmed || isSendingRef.current || isSending || !session) return;
    // Khóa chống gửi đúp tức thì (Double-Submit Prevention Lock)
    isSendingRef.current = true;
    setIsVoiceDraftLocked(false);
    lastVocalFillerRef.current = '';
    latestTranscriptRef.current = '';
    inputTextRef.current = '';
    setInputText('');


    const currentSessionId = session.sessionId || session.id || sessionId;
    const tempId = Date.now();
    const userAudioToAttach = (wasRecordingMic || micStartedAtRef.current) ? lastRecordedAudioUrlRef.current : null;
    const recordedDurationToUse =
      typeof voiceTurnMeta?.recordedDurationSeconds === 'number' && voiceTurnMeta.recordedDurationSeconds > 0
        ? voiceTurnMeta.recordedDurationSeconds
        : lastRecordedDurationSecondsRef.current;
    lastRecordedAudioUrlRef.current = null;
    lastRecordedDurationSecondsRef.current = null;


    // 1. Tạo tin nhắn tạm thời của User để hiển thị ngay lập tức trên UI
    const optimisticUserMsg: RoleplayMessageDto = {
      id: tempId,
      sender: 'User',
      japaneseText: trimmed,
      userAudioUrl: userAudioToAttach ?? undefined,
      createdAt: new Date().toISOString(),
    };


    setSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        messages: [...prev.messages, optimisticUserMsg],
      };
    });


    // Anti-Cheat: Nếu người học xem gợi ý Cấp 3 hoặc copy câu mẫu gợi ý
    const activeHintObj = hint || cachedTurnHintRef.current;
    const activeHintSample = (activeHintObj?.suggestedJapaneseText || activeHintObj?.japaneseSuggestion || '').trim();
    if (activeHintSample) {
      const userClean = trimmed.replace(/[\s\.,?!。、？！]/g, '');
      const sampleClean = activeHintSample.replace(/[\s\.,?!。、？！]/g, '');
      if (sampleClean.length >= 4 && (userClean.includes(sampleClean) || sampleClean.includes(userClean))) {
        hintLevelUsedRef.current = Math.max(hintLevelUsedRef.current, 3);
      }
    }

    setIsSending(true);
    setInputText('');
    setHint(null); // Đóng hint nếu đang mở


    const now = Date.now();
    let responseLatencySeconds: number | undefined;
    if (aiFinishedSpeakingAtRef.current) {
      const firstSoundTime = firstUtteranceAtRef.current || now;
      const rawLatency = Math.max(0.5, (firstSoundTime - aiFinishedSpeakingAtRef.current) / 1000);
      responseLatencySeconds = Math.round(rawLatency * 10) / 10;
    }

    const effectiveSpeechConfidence = lastSpeechConfidenceRef.current ?? undefined;
    const usedVoiceInput = Boolean(wasRecordingMic || micStartedAtRef.current || effectiveSpeechConfidence || (recordedDurationToUse && recordedDurationToUse > 0));
    const speakingDurationSeconds = resolveSpeakingDurationSeconds({
      whisperDurationSeconds: recordedDurationToUse,
      recordedDurationSeconds: recordedDurationToUse,
      firstUtteranceAt: firstUtteranceAtRef.current,
      micStartedAt: micStartedAtRef.current,
      now,
      textLength: trimmed.length,
      usedVoiceInput,
    });

    let moraRate: number | undefined;
    if (speakingDurationSeconds && speakingDurationSeconds > 0) {
      const moraCount = countJapaneseMora(trimmed);
      moraRate = Math.round((moraCount / speakingDurationSeconds) * 10) / 10;
    }

    if (!responseLatencySeconds && usedVoiceInput) {
      responseLatencySeconds = 1.8;
    }

    const deliveryPayload = {
      speakingDurationSeconds,
      responseLatencySeconds,
      speechConfidence: effectiveSpeechConfidence,
      audioUrl: userAudioToAttach && !userAudioToAttach.startsWith('blob:') ? userAudioToAttach : undefined,
      hintLevelUsed: hintLevelUsedRef.current,
      translationPeekCount: translationPeekCountRef.current,
      retryCount: retryCountRef.current,
      fallbackToTextInput: !wasRecordingMic && !micStartedAtRef.current && !userAudioToAttach && !effectiveSpeechConfidence,
      bargeInInterrupted: false,
      moraRate,
      hintSampleText: hintLevelUsedRef.current >= 2 && activeHintSample ? activeHintSample : undefined,
    };


    micStartedAtRef.current = null;
    firstUtteranceAtRef.current = null;
    lastSpeechConfidenceRef.current = null;
    webSpeechConfidenceRef.current = null;
    hintLevelUsedRef.current = 0;
    maxDeductedTierRef.current = 0;
    maxDeductedPenaltyInTurnRef.current = 0;
    setTurnPeekPenalty(0);
    setTurnTranslationPeekCount(0);
    cachedTurnHintRef.current = null;
    setAppliedHintTier(null);
    retryCountRef.current = 0;


    try {
      const res = await roleplayService.sendMessage(currentSessionId, trimmed, deliveryPayload);


      if (res.success && res.data) {
        const turn = res.data;

        if (!isAdmin && typeof turn.creditBalance === 'number') {
          creditService.updateLocalCreditBalance(turn.creditBalance);
          const nextAllowed = canSendRoleplayTurn({
            isAdmin,
            hasActiveSubscription: turn.hasActiveSubscription ?? session?.hasActiveSubscription,
            isSubscriptionQuotaExhausted: turn.isSubscriptionQuotaExhausted ?? session?.isSubscriptionQuotaExhausted,
            remainingSubscriptionQuota:
              turn.remainingSubscriptionQuota !== undefined
                ? turn.remainingSubscriptionQuota
                : session?.remainingSubscriptionQuota,
            creditBalance: turn.creditBalance,
            isQuotaBlocked: false,
          });
          if (nextAllowed) {
            setIsQuotaBlocked(false);
            setQuotaBlockedMessage(null);
            const postTurnWarn = resolveRoleplayCreditWarning({
              isAdmin,
              hasActiveSubscription: turn.hasActiveSubscription ?? session?.hasActiveSubscription,
              isSubscriptionQuotaExhausted: turn.isSubscriptionQuotaExhausted ?? session?.isSubscriptionQuotaExhausted,
              remainingSubscriptionQuota:
                turn.remainingSubscriptionQuota !== undefined
                  ? turn.remainingSubscriptionQuota
                  : session?.remainingSubscriptionQuota,
              creditBalance: turn.creditBalance,
              serverWarningMessage: turn.creditWarningMessage,
            });
            if (postTurnWarn) {
              setToastMessage(postTurnWarn);
              setTimeout(() => setToastMessage(null), 4800);
            }
          } else if (turn.creditWarningMessage) {
            setQuotaBlockedMessage(turn.creditWarningMessage);
          }
        }

        if (userAudioToAttach) {
          userAudioMapRef.current.set(turn.userMessage.id, userAudioToAttach);
        }
        const scenarioVocabsList = session?.targetVocabularies?.filter(Boolean).map(v => ({ word: v?.word || '', reading: v?.reading || '' })) || [];
        const finalUserMsg: RoleplayMessageDto = {
          ...turn.userMessage,
          furiganaHtml: (turn.userMessage.furiganaHtml && turn.userMessage.furiganaHtml.includes('<ruby>'))
            ? turn.userMessage.furiganaHtml
            : generateClientFuriganaHtml(turn.userMessage.japaneseText, scenarioVocabsList),
          audioUrl: turn.userMessage.audioUrl || userAudioToAttach || undefined,
          userAudioUrl: userAudioToAttach ?? undefined,
        };


        // 1. Cập nhật tin nhắn User thật + missions + feedback ngay (KHOAN bung tin nhắn AI)
        setSession((prev) => {
          if (!prev) return null;
          const filteredMessages = prev.messages.filter((m) => m.id !== tempId);
          return {
            ...prev,
            messages: [...filteredMessages, finalUserMsg],
            missions: Array.isArray(turn.updatedMissions) && turn.updatedMissions.length > 0 ? turn.updatedMissions : (prev.missions || []),
            isNaturallyConcluded: turn.isNaturallyConcluded ?? prev.isNaturallyConcluded,
            creditBalance: turn.creditBalance ?? prev.creditBalance,
            hasActiveSubscription: turn.hasActiveSubscription ?? prev.hasActiveSubscription,
            remainingSubscriptionQuota:
              turn.remainingSubscriptionQuota !== undefined
                ? turn.remainingSubscriptionQuota
                : prev.remainingSubscriptionQuota,
            isSubscriptionQuotaExhausted: turn.isSubscriptionQuotaExhausted ?? prev.isSubscriptionQuotaExhausted,
            creditWarningMessage:
              turn.creditWarningMessage !== undefined ? turn.creditWarningMessage : prev.creditWarningMessage,
          };
        });


        if (deliveryPayload.hintLevelUsed > 0) {
          const nextHints = sessionHintUseCountRef.current + 1;
          sessionHintUseCountRef.current = nextHints;
          setSessionHintUseCount(nextHints);
          try {
            sessionStorage.setItem(`jcap_hint_used_${currentSessionId}`, String(nextHints));
          } catch {
            // ignore
          }
        }

        if (turn.userMessage.linguisticFeedback) {
          setSelectedMessageId(turn.userMessage.id);
        }

        // Pro UI/UX: Biểu cảm sống động của Avatar phản ứng tức thì
        const stain = turn.sumiInkFeedback || turn.userMessage.linguisticFeedback?.sumiInk;
        if (stain?.hasStain && (stain.stainType === 'error' || stain.stainType === 'warning' || stain.stainType === 'TameguchiSlip')) {
          setAvatarEmotionOverride('puzzled');
          setTimeout(() => setAvatarEmotionOverride(null), 3500);
        } else if (
          (turn.newlyCompletedMissionIds && turn.newlyCompletedMissionIds.length > 0) ||
          turn.activeBranchingEventCode ||
          (turn.userMessage.linguisticFeedback?.speechDelivery?.turnAutonomyScore ?? 0) >= 95
        ) {
          setAvatarEmotionOverride('delighted');
          setTimeout(() => setAvatarEmotionOverride(null), 3500);
        }

        // Game Feel: Combo Streak & Semantic Audio Feedback (đảm bảo không trùng với chuông hoàn thành nhiệm vụ)
        const fbStatus = turn.userMessage.linguisticFeedback?.status?.toLowerCase();
        const hasStainIssue = Boolean(stain?.hasStain && (stain.stainType === 'error' || stain.stainType === 'warning' || stain.stainType === 'TameguchiSlip'));
        const autonomy = turn.userMessage.linguisticFeedback?.speechDelivery?.turnAutonomyScore ?? 100;
        const usedTier3 = (turn.userMessage.linguisticFeedback?.speechDelivery?.hintLevelUsed ?? 0) >= 3 || autonomy <= 60;
        const isGoodTurn = (fbStatus === 'good' || fbStatus === 'success') && !hasStainIssue && !usedTier3;
        const hasNewlyCompletedMission = Array.isArray(turn.newlyCompletedMissionIds) && turn.newlyCompletedMissionIds.length > 0;

        if (isGoodTurn) {
          const nextCombo = comboCountRef.current + 1;
          comboCountRef.current = nextCombo;
          setComboCount(nextCombo);
          if (autonomy >= 95 || nextCombo >= 3) {
            setSparkleText(nextCombo >= 3 ? `Chuỗi ${nextCombo}x · Xuất sắc!` : 'Xuất sắc!');
            setShowSparkleBurst(true);
          }
          if (!hasNewlyCompletedMission && (autonomy >= 95 || nextCombo >= 2)) {
            ukiyoSound.playSuccessChime();
          }
        } else if (fbStatus === 'error' || stain?.stainType === 'TameguchiSlip' || stain?.stainType === 'error') {
          comboCountRef.current = 0;
          setComboCount(0);
          if (!hasNewlyCompletedMission) {
            ukiyoSound.playErrorTone();
          }
        } else if (fbStatus === 'warning' || hasStainIssue) {
          comboCountRef.current = 0;
          setComboCount(0);
          if (!hasNewlyCompletedMission) {
            ukiyoSound.playWarningTone();
          }
        }


        // 2. Hàm bung câu phản hồi của AI ra màn hình
        let hasRevealedAiMessage = false;
        const revealAiMessage = () => {
          if (hasRevealedAiMessage) return;
          hasRevealedAiMessage = true;


          setSession((prev) => {
            if (!prev) return null;
            if (!turn.aiMessage) return prev;
            if (prev.messages.some((m) => m.id === turn.aiMessage?.id)) return prev;
            return {
              ...prev,
              messages: [...prev.messages, turn.aiMessage],
            };
          });


          // Tắt typing indicator và bắt đầu hiệu ứng máy đánh chữ
          setIsSending(false);
          if (turn.aiMessage?.id) {
            setStreamingAiMessageId(turn.aiMessage.id);
          }


          // Micro-Celebration: Bắn thông báo chúc mừng & âm thanh khi vừa hoàn thành nhiệm vụ mới
          const newlyIds = Array.isArray(turn.newlyCompletedMissionIds) ? turn.newlyCompletedMissionIds : [];
          if (newlyIds.length > 0) {
            try { ukiyoSound.playMigotoChime(); } catch { /* ignore audio error */ }
            setRecentlyCompletedMissionIds(newlyIds);
            setTimeout(() => setRecentlyCompletedMissionIds([]), 4500);

            const missionPool = Array.isArray(turn.updatedMissions) && turn.updatedMissions.length > 0
              ? turn.updatedMissions
              : (session?.missions || []);

            const completedNames = missionPool
              .filter((m) => m && newlyIds.some((id) => id === m.missionId || id === m.id || id === m.order))
              .map((m) => m.content)
              .filter(Boolean);
            const nameText = completedNames.length > 0 ? `: "${completedNames[0]}"` : '!';
            setToastMessage(`Xuất sắc! Bạn vừa hoàn thành nhiệm vụ${nameText}`);
            setTimeout(() => setToastMessage(null), 4000);
          }

          // Không tự động bung pop-up Eki-Stamp khi nói xong câu thoại cuối;
          // Học viên vẫn có thể tự do đọc lại transcript, nghe lại audio và chỉ mở bảng pop-up khi tự bấm nút 'Hoàn thành phiên'
          if (turn.isNaturallyConcluded || turn.allMissionsCompleted) {
            setToastMessage('Bạn đã hoàn thành toàn bộ nhiệm vụ! Hãy bấm "Hoàn thành phiên" ở thanh trên cùng khi đã sẵn sàng.');
            setTimeout(() => setToastMessage(null), 5000);
          }
        };


        // 3. Hiển thị câu thoại AI ngay lập tức để giảm triệt để độ trễ nhận thức (Zero perceived latency)
        revealAiMessage();

        if (autoPlayAudioRef.current && turn.aiMessage?.japaneseText) {
          setCurrentViseme('closed');

          handlePlayMessageAudio(
            turn.aiMessage.id,
            turn.aiMessage.japaneseText,
            turn.speedScale
          );
        }
      } else {
        // Khi gửi thất bại: xóa tin nhắn tạm và khôi phục nội dung vào ô nhập liệu
        setSession((prev) => {
          if (!prev) return null;
          const nextBalance =
            isInsufficientCreditError(res.status, res.message) && !prev.hasActiveSubscription
              ? 0
              : prev.creditBalance;
          return {
            ...prev,
            creditBalance: nextBalance,
            messages: prev.messages.filter((m) => m.id !== tempId),
          };
        });
        if (isInsufficientCreditError(res.status, res.message)) {
          setIsQuotaBlocked(true);
          setQuotaBlockedMessage(
            res.message ||
              'Số dư credit không đủ hoặc đã hết hạn mức. Vui lòng nạp thêm Credit hoặc đăng ký Gói hội viên.'
          );
          if (!isAdmin && !session?.hasActiveSubscription) {
            creditService.updateLocalCreditBalance(0);
          }
        }
        setInputText(trimmed);
        setToastMessage(`${res.message || 'Không thể gửi tin nhắn. Vui lòng thử lại.'}`);
        setTimeout(() => setToastMessage(null), 4500);
      }
    } finally {
      hintLevelUsedRef.current = 0;
      maxDeductedTierRef.current = 0;
      maxDeductedPenaltyInTurnRef.current = 0;
      setTurnPeekPenalty(0);
      setTurnTranslationPeekCount(0);
      translationPeekCountRef.current = 0;
      retryCountRef.current = 0;
      micStartedAtRef.current = null;
      lastSpeechConfidenceRef.current = null;
      lastRecordedDurationSecondsRef.current = null;
      isSendingRef.current = false;
      setIsSending(false);
      inputRef.current?.focus();
    }
  };


  // Tự động nộp câu nói và gửi lượt hội thoại trong Chế độ Đàm thoại Rảnh tay liên tục (0-Click)
  const handleAutoSubmitVoiceTurn = async () => {
    if (!isRecordingMicRef.current || isSendingRef.current || isOutOfCreditsRef.current) return;
    recordingEpochRef.current += 1;
    isRecordingMicRef.current = false;
    setIsRecordingMic(false);
    if (silenceIntervalRef.current) {
      clearInterval(silenceIntervalRef.current);
      silenceIntervalRef.current = null;
    }
    if (handsFreeFallbackTimerRef.current) {
      clearTimeout(handsFreeFallbackTimerRef.current);
      handsFreeFallbackTimerRef.current = null;
    }
    if (deadlockTimerRef.current) {
      clearTimeout(deadlockTimerRef.current);
      deadlockTimerRef.current = null;
    }
    if (silenceBarRef.current) {
      silenceBarRef.current.style.width = '0%';
    }


    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.abort();
      } catch {}
      recognitionRef.current = null;
    }


    let textToSend = (latestTranscriptRef.current || '').trim();

    try {
      const audioResult = await scenarioVoiceService.stopAudioRecording();
      if (audioResult && audioResult.blob && audioResult.durationSeconds >= 0.15) {
        lastRecordedDurationSecondsRef.current = audioResult.durationSeconds;
        if (lastRecordedAudioUrlRef.current && lastRecordedAudioUrlRef.current.startsWith('blob:')) {
          URL.revokeObjectURL(lastRecordedAudioUrlRef.current);
        }
        const recordedUrl = URL.createObjectURL(audioResult.blob);
        lastRecordedAudioUrlRef.current = recordedUrl;

        setIsProcessingStt(true);
        // Whisper STT: Nếu Web Speech đã bắt được câu (textToSend) -> race 2500ms để chốt nhanh
        // Nếu Web Speech rỗng -> cho Whisper tối đa 5500ms để giải mã
        let whisperRes: { text: string; confidence?: number; durationSeconds?: number; audioUrl?: string } | null = null;
        if (textToSend) {
          const whisperPromise = scenarioVoiceService.transcribeWithWhisper(audioResult.blob);
          const timeoutPromise = new Promise<{ text: string; confidence?: number; durationSeconds?: number; audioUrl?: string } | null>((resolve) =>
            setTimeout(() => resolve(null), 5500)
          );
          whisperRes = await Promise.race([whisperPromise, timeoutPromise]);
        } else {
          whisperRes = await scenarioVoiceService.transcribeWithWhisper(audioResult.blob);
        }

        if (whisperRes && typeof whisperRes.durationSeconds === 'number' && whisperRes.durationSeconds > 0) {
          lastRecordedDurationSecondsRef.current = whisperRes.durationSeconds;
        }

        if (whisperRes && whisperRes.text && whisperRes.text.trim()) {
          const rawWhisper = whisperRes.text.trim();
          if (!isWhisperHallucination(rawWhisper)) {
            textToSend = rawWhisper;
            if (typeof whisperRes.confidence === 'number' && whisperRes.confidence > 0) {
              lastSpeechConfidenceRef.current = whisperRes.confidence;
            }
          }
          if (whisperRes.audioUrl) {
            lastRecordedAudioUrlRef.current = whisperRes.audioUrl;
          }
        } else {
          try {
            const serverUrl = await scenarioVoiceService.saveLearnerAudio(audioResult.blob);
            if (serverUrl) {
              lastRecordedAudioUrlRef.current = serverUrl;
            }
          } catch (e) {
            console.warn('[Scenario STT] Failed to save learner audio:', e);
          }
        }
      }
    } catch (err) {
      console.warn('[Scenario STT] Auto submit audio capture error:', err);
    } finally {
      setIsProcessingStt(false);
    }

    // Lọc bỏ tiếng dội lại từ vocal filler hoặc câu AI vừa phát (#195)
    if (isFillerOrAiEcho(textToSend, lastVocalFillerRef.current, latestAiMessage?.japaneseText)) {
      console.warn('[Scenario STT] Bỏ qua echo từ vocal filler / giọng AI:', textToSend);
      latestTranscriptRef.current = '';
      setInputText('');
      lastRecordedDurationSecondsRef.current = null;
      if (isHandsFreeModeRef.current && !sessionConcludedRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
        setTimeout(() => {
          if (!isRecordingMicRef.current && !isPlayingAiSpeechRef.current && !isOutOfCreditsRef.current) {
            startSpeechRecognition();
          }
        }, 500);
      }
      return;
    }

    // Chặn gửi lặp: nếu câu nói chuẩn bị gửi trùng lặp hoàn toàn với câu học viên đã gửi trước đó
    const lastUserMsg = session?.messages?.filter((m) => m.sender === 'User').slice(-1)[0];
    if (lastUserMsg && textToSend && textToSend === (lastUserMsg.japaneseText || '').trim()) {
      console.warn('[Scenario STT] Chặn gửi lặp câu cũ trong đàm thoại rảnh tay:', textToSend);
      latestTranscriptRef.current = '';
      inputTextRef.current = '';
      setInputText('');
      lastRecordedDurationSecondsRef.current = null;
      if (isHandsFreeModeRef.current && !sessionConcludedRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
        setTimeout(() => {
          if (!isRecordingMicRef.current && !isPlayingAiSpeechRef.current && !isOutOfCreditsRef.current) {
            startSpeechRecognition();
          }
        }, 500);
      }
      return;
    }

    if (textToSend && textToSend.trim().length > 0) {
      if (isWhisperHallucination(textToSend)) {
        console.warn('[Scenario STT] Filtered Whisper silence/hallucination:', textToSend);
        lastRecordedDurationSecondsRef.current = null;
        setSttNotice('Âm thanh bị nhiễu hoặc chưa rõ lời. Chưa trừ lượt thoại, bạn hãy nói lại nhé!');
        setTimeout(() => setSttNotice(null), 3500);
        if (isHandsFreeModeRef.current && !sessionConcludedRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
          setTimeout(() => {
            if (!isRecordingMicRef.current && !isPlayingAiSpeechRef.current && !isOutOfCreditsRef.current) {
              startSpeechRecognition();
            }
          }, 400);
        }
        return;
      }

      const minConfidence =
        typeof lastSpeechConfidenceRef.current === 'number'
          ? lastSpeechConfidenceRef.current
          : typeof webSpeechConfidenceRef.current === 'number'
            ? webSpeechConfidenceRef.current
            : 0.8;
      const isMeaningful = textToSend.trim().length >= 2 && !/^(はい|うん|あの|ええと|えっと|あのー|えー|その|うーん)$/.test(textToSend.trim());
      if (isHandsFreeModeRef.current && (minConfidence < 0.45 || !isMeaningful)) {
        console.warn('[Scenario STT] Chặn tự gửi rảnh tay do độ tin cậy thấp hoặc chưa rõ nghĩa:', textToSend, minConfidence);
        setSttNotice('Chưa nghe rõ câu nói (tiếng ồn hoặc độ tin cậy thấp). Hãy thử nói lại nhé!');
        setTimeout(() => setSttNotice(null), 3500);
        latestTranscriptRef.current = '';
        inputTextRef.current = '';
        setInputText('');
        lastRecordedDurationSecondsRef.current = null;
        if (!sessionConcludedRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
          setTimeout(() => {
            if (!isRecordingMicRef.current && !isPlayingAiSpeechRef.current && !isOutOfCreditsRef.current) {
              startSpeechRecognition();
            }
          }, 500);
        }
        return;
      }

      const capturedDuration = lastRecordedDurationSecondsRef.current;
      latestTranscriptRef.current = '';
      inputTextRef.current = '';
      setInputText('');
      void handleSendMessage(textToSend.trim(), {
        recordedDurationSeconds: capturedDuration,
        fromVoiceAutoSubmit: true,
      });
    } else {
      lastRecordedDurationSecondsRef.current = null;
      // Re-arm micro nếu âm thanh thu được là khoảng lặng hoặc tiếng ồn không thành chữ
      if (isHandsFreeModeRef.current && !sessionConcludedRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
        setTimeout(() => {
          if (!isRecordingMicRef.current && !isPlayingAiSpeechRef.current && !isOutOfCreditsRef.current) {
            startSpeechRecognition();
          }
        }, 400);
      }
    }
  };


  // Tự động cuộn khung chat để footer (Gợi ý / Banner) không che mất câu thoại cuối của AI
  useEffect(() => {
    if (hint || isLoadingHint) {
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    }
  }, [hint, isLoadingHint]);

  // 3a. Instant Scaffolding Synthesis: Tổng hợp tức thì giàn giáo 3 cấp trong < 5ms từ kịch bản
  const synthesizeInstantHint = (currSession: RoleplaySessionDetailsDto): RoleplayHintDto => {
    const uncompletedMission = currSession.missions?.find((m) => !m.isCompleted);
    const keywords = (currSession.targetVocabularies || [])
      .map((v) => v.word)
      .filter((w) => containsJapanese(w));


    const grammarSample = currSession.targetGrammars?.[0]?.pattern;
    const vocabWord = currSession.targetVocabularies?.[0]?.word;
    const sampleSentence = vocabWord
      ? (grammarSample ? `${vocabWord} ${grammarSample} でお願いします。` : `${vocabWord} をお願いします。`)
      : (grammarSample ? `すみません、${grammarSample} でお願いします。` : 'すみません、お願いします。');


    const cloze = deriveJapaneseCloze(
      sampleSentence,
      keywords.length > 0 ? keywords[0] : vocabWord
    );


    return {
      japaneseSuggestion: sampleSentence,
      suggestedJapaneseText: sampleSentence,
      vietnameseMeaning: uncompletedMission?.content || 'Hãy hoàn thành mục tiêu giao tiếp này',
      suggestedVietnameseMeaning: uncompletedMission?.content || 'Hãy hoàn thành mục tiêu giao tiếp này',
      clozeSentence: cloze,
      keywords: keywords.slice(0, 4),
    };
  };


  const handleGetInstantHint = async () => {
    if (!session || isLoadingHint) return;
    const currentSessionId = session.sessionId || session.id || sessionId;

    // Đánh dấu đã mở lời mời gợi ý trong phiên (chỉ tính tiêu thụ lượt gợi ý khi gửi lượt thoại thực tế, khớp Backend)
    sessionHintOffersCountRef.current = Math.max(sessionHintOffersCountRef.current, 1);
    setSessionHintOffersCount((c) => Math.max(c, 1));
    if (currentSessionId) {
      try {
        sessionStorage.setItem(`jcap_hint_offers_${currentSessionId}`, String(sessionHintOffersCountRef.current));
      } catch {
        // ignore
      }
    }
    
    // Xóa bỏ tất cả các timer chờ đợi ngầm (hesitation, deadlock, overload, idle)
    if (hesitationTimerRef.current) clearTimeout(hesitationTimerRef.current);
    if (deadlockTimerRef.current) clearTimeout(deadlockTimerRef.current);
    if (overloadTimerRef.current) clearTimeout(overloadTimerRef.current);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    setShowProactiveHint(false);
    // Mở lại tức thì nếu trong cùng lượt đã tải gợi ý trước đó (0ms)
    if (cachedTurnHintRef.current) {
      setSingleAssistance('hint', cachedTurnHintRef.current);
      setAppliedHintTier(hintLevelUsedRef.current || 1);
      return;
    }

    // Hiện shimmer loading thực tế trong khi tải gợi ý chuẩn từ AI (không hiện câu placeholder giả gây bối rối)
    hintLevelUsedRef.current = Math.max(hintLevelUsedRef.current, 1);
    setAppliedHintTier(1);
    triggerFloatingDeduction(1);
    setHint(null);
    setIsLoadingHint(true);
    try {
      const res = await roleplayService.getHint(currentSessionId);
      if (res.success && res.data) {
        cachedTurnHintRef.current = res.data;
        setHint(res.data);
      } else {
        const fallbackHint = synthesizeInstantHint(session);
        cachedTurnHintRef.current = fallbackHint;
        setHint(fallbackHint);
      }
    } catch {
      const fallbackHint = synthesizeInstantHint(session);
      cachedTurnHintRef.current = fallbackHint;
      setHint(fallbackHint);
    } finally {
      setIsLoadingHint(false);
    }
  };


  // 3. Xin gợi ý (Hint)
  const handleGetHint = async (isAutomatic = false) => {
    if (!session || isLoadingHint) return;
    setIsLoadingHint(true);
    hintLevelUsedRef.current += 1;
    const currentSessionId = session.sessionId || session.id || sessionId;
    const res = await roleplayService.getHint(currentSessionId);
    if (res.success && res.data) {
      setSingleAssistance('hint', res.data);
    } else if (!isAutomatic) {
      alert(res.message || 'Không thể lấy gợi ý lúc này.');
    }
    setIsLoadingHint(false);
  };


  // 4. Áp dụng gợi ý (Chỉ lấy câu tiếng Nhật, KHÔNG lấy tiếng Việt theo yêu cầu)
  const handleApplyHint = () => {
    if (!hint) return;
    invalidateVoiceRecording();
    setInputText(hint.suggestedJapaneseText || hint.japaneseSuggestion || '');
    clearAllAssistance();
    inputRef.current?.focus();
  };


  // 5. Kết thúc phiên
  const handleConfirmEnd = async () => {
    if (!session || isEnding) return;
    setIsEnding(true);

    const currentSessionId = session.sessionId || session.id || sessionId;
    const res = await roleplayResultService.completeSession(currentSessionId);
    if (res.success && res.data) {
      setShowEndModal(false);
      const rawData = res.data as any;
      const resolvedResultId =
        rawData?.resultId ??
        rawData?.id ??
        rawData?.data?.resultId ??
        rawData?.data?.id ??
        currentSessionId;
      const targetUrl = returnUrl
        ? `/roleplay/results/${resolvedResultId}?justCompleted=true&return=${encodeURIComponent(returnUrl)}`
        : `/roleplay/results/${resolvedResultId}?justCompleted=true`;
      navigate(targetUrl);
    } else {
      alert(res.message || 'Không thể hoàn tất và lưu kết quả phiên luyện tập.');
      setIsEnding(false);
    }
  };


  // 6. Tạm dừng và rời phòng (giữ nguyên trạng thái Active, không hoàn tất phiên)
  const handleConfirmLeave = () => {
    setShowLeaveModal(false);
    if (returnUrl) {
      navigate(returnUrl);
    } else if (session) {
      navigate(`/scenarios/${session.scenarioId}`);
    } else {
      navigate('/scenarios');
    }
  };


  // 6b. Luyện lại từ đầu (Khởi tạo phiên mới)
  const handleRestartSession = async () => {
    if (!session) return;
    const oldSessionId = session.id || session.sessionId || sessionId;
    if (oldSessionId) {
      try {
        sessionStorage.removeItem(`jcap_hint_offers_${oldSessionId}`);
        sessionStorage.removeItem(`jcap_hint_used_${oldSessionId}`);
      } catch {
        // ignore
      }
    }
    setIsLoading(true);
    const res = await roleplayService.startSession(
      session.scenarioId,
      session.level || session.jlptLevel || 'N5',
      true
    );
    if (res.success && res.data) {
      const rawData = res.data as any;
      const newId = rawData?.sessionId ?? rawData?.id ?? rawData?.data?.sessionId ?? rawData?.data?.id;
      const target = returnUrl ? `/scenarios/practice/${newId}?return=${encodeURIComponent(returnUrl)}` : `/scenarios/practice/${newId}`;
      navigate(target);
      window.location.reload();
    } else {
      alert(res.message || 'Không thể bắt đầu lại phiên luyện tập.');
      setIsLoading(false);
    }
  };


  // 7. Voice Handlers (Scenario Voice Integration)


  const startSpeechRecognition = () => {
    if (isOutOfCreditsRef.current || isPlayingAiSpeechRef.current || isSendingRef.current || sessionConcludedRef.current) {
      return;
    }
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    setMicError(null);
    latestTranscriptRef.current = '';
    const recEpoch = ++recordingEpochRef.current;
    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }


      // Khởi động trước MediaRecorder trên luồng micro đã làm ấm để không bao giờ bị hụt âm đầu tiên
      void scenarioVoiceService.startAudioRecording().then((started) => {
        if (!started) return;
        if (
          recordingEpochRef.current !== recEpoch ||
          isPlayingAiSpeechRef.current ||
          isSendingRef.current ||
          isOutOfCreditsRef.current
        ) {
          scenarioVoiceService.cancelAudioRecording();
          return;
        }
        setIsRecordingMic(true);
        isRecordingMicRef.current = true;
        if (!micStartedAtRef.current) {
          micStartedAtRef.current = Date.now();
        }
      });

      // Fallback timer cho chế độ Rảnh tay: nới lên 18s (và tự reset khi nói câu dài) để không cắt ngang câu đang nói
      if (handsFreeFallbackTimerRef.current) clearTimeout(handsFreeFallbackTimerRef.current);
      if (isHandsFreeModeRef.current) {
        handsFreeFallbackTimerRef.current = setTimeout(() => {
          if (isRecordingMicRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
            void handleAutoSubmitVoiceTurn();
          }
        }, 18000);
      }


      const recognition = scenarioVoiceService.createSpeechRecognition({
        onStart: () => {
          if (recordingEpochRef.current !== recEpoch || isPlayingAiSpeechRef.current || isOutOfCreditsRef.current) {
            try {
              recognition?.abort();
            } catch {}
            return;
          }
          setIsRecordingMic(true);
          isRecordingMicRef.current = true;
          if (!micStartedAtRef.current) {
            micStartedAtRef.current = Date.now();
          }
        },
        onSpeechStart: () => {
          if (handsFreeFallbackTimerRef.current) {
            clearTimeout(handsFreeFallbackTimerRef.current);
            if (isHandsFreeModeRef.current) {
              handsFreeFallbackTimerRef.current = setTimeout(() => {
                if (isRecordingMicRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
                  void handleAutoSubmitVoiceTurn();
                }
              }, 18000);
            } else {
              handsFreeFallbackTimerRef.current = null;
            }
          }
          if (deadlockTimerRef.current) {
            clearTimeout(deadlockTimerRef.current);
            deadlockTimerRef.current = null;
          }
          if (idleTimerRef.current) {
            clearTimeout(idleTimerRef.current);
            idleTimerRef.current = null;
          }
          if (!firstUtteranceAtRef.current) {
            firstUtteranceAtRef.current = Date.now();
          }
        },
        onBargeIn: () => {
          // Barge-In: Học viên cất tiếng nói khi AI đang nói -> ngắt lời AI tức thì
          isPlayingAiSpeechRef.current = false;
          setIsPlayingAiSpeech(false);
          setPlayingMessageId(null);
        },
        onResult: (transcript: string, _isFinal: boolean, confidence?: number) => {
          if (handsFreeFallbackTimerRef.current) {
            clearTimeout(handsFreeFallbackTimerRef.current);
            handsFreeFallbackTimerRef.current = null;
          }
          if (deadlockTimerRef.current) {
            clearTimeout(deadlockTimerRef.current);
            deadlockTimerRef.current = null;
          }
          if (idleTimerRef.current) {
            clearTimeout(idleTimerRef.current);
            idleTimerRef.current = null;
          }
          if (typeof confidence === 'number' && confidence > 0) {
            webSpeechConfidenceRef.current = confidence;
          }
          const cleanTranscript = transcript.trim();
          if (cleanTranscript && !isWhisperHallucination(cleanTranscript)) {
            if (!firstUtteranceAtRef.current) {
              firstUtteranceAtRef.current = Date.now();
            }
            clearAllAssistance();
            latestTranscriptRef.current = cleanTranscript;
            setInputText(cleanTranscript);
            markLearnerUttering();


            // Adaptive Silence Ring: CHỈ tự động nộp câu khi đang bật chế độ Rảnh tay (Hands-Free); giữ nguyên câu dài ở chế độ thủ công
            if (silenceIntervalRef.current) {
              clearInterval(silenceIntervalRef.current);
              silenceIntervalRef.current = null;
            }
            if (isHandsFreeModeRef.current) {
              const currentLvl = (session?.level || session?.jlptLevel || 'N5').trim().toUpperCase();
              const silenceTimeoutMs = currentLvl === 'N5' ? 5500 : currentLvl === 'N4' ? 4500 : 4000;
              const intervalStep = 50;
              let elapsed = 0;
              silenceIntervalRef.current = setInterval(() => {
                elapsed += intervalStep;
                const progress = Math.min(1, elapsed / silenceTimeoutMs);
                if (silenceBarRef.current) {
                  silenceBarRef.current.style.width = `${Math.max(0, Math.min(100, (1 - progress) * 100))}%`;
                }
                if (progress >= 1) {
                  if (silenceIntervalRef.current) {
                    clearInterval(silenceIntervalRef.current);
                    silenceIntervalRef.current = null;
                  }
                  if (silenceBarRef.current) {
                    silenceBarRef.current.style.width = '0%';
                  }

                  // Bộ lọc từ đệm ngắn: nếu chỉ mới nói từ ngập ngừng (あの, ええと, はい, 嗯) hoặc dưới 3 ký tự, không vội gửi ngay
                  const currentSnapshot = (latestTranscriptRef.current || inputText || '').trim();
                  const isShortFiller = currentSnapshot.length < 3 || /^(はい|うん|あの|ええと|えっと|あのー|えー|その)$/.test(currentSnapshot);
                  if (isShortFiller && isRecordingMicRef.current) {
                    return;
                  }

                  // Tự động nộp câu thoại và gửi lượt hội thoại liên tục (Hands-Free Zero-Click)
                  if (isRecordingMicRef.current && !isSendingRef.current) {
                    void handleAutoSubmitVoiceTurn();
                  }
                }
              }, intervalStep);
            }
          }
        },
        onError: (err: any) => {
          console.warn('[Scenario STT] Error:', err);
          if (err.error === 'not-allowed') {
            setMicError('Quyền truy cập micro đã bị từ chối.');
          } else if (err.error === 'network') {
            setMicError('Không thể kết nối máy chủ nhận diện Google STT. Hãy kiểm tra kết nối mạng.');
          } else if (err.error === 'audio-capture') {
            setMicError('Không tìm thấy thiết bị micro trên máy tính.');
          }
        },
        onEnd: () => {
          if (silenceIntervalRef.current) {
            clearInterval(silenceIntervalRef.current);
            silenceIntervalRef.current = null;
          }
          if (silenceBarRef.current) {
            silenceBarRef.current.style.width = '0%';
          }


          // Nếu người dùng vẫn đang ở trạng thái thu âm, trì hoãn 120ms rồi tái kích hoạt an toàn (chống InvalidStateError của Chrome)
          if (isRecordingMicRef.current) {
            setTimeout(() => {
              if (isRecordingMicRef.current && recognitionRef.current) {
                try {
                  recognitionRef.current.start();
                } catch {
                  // Bỏ qua lỗi nếu engine Chrome đang trong quá trình chuyển trạng thái
                }
              }
            }, 120);
          } else {
            setIsRecordingMic(false);
            isRecordingMicRef.current = false;
          }
        },
      });


      if (!recognition) {
        alert('Trình duyệt hiện tại không hỗ trợ nhận diện giọng nói (Web Speech API). Vui lòng sử dụng Google Chrome hoặc Edge.');
        setIsRecordingMic(false);
        isRecordingMicRef.current = false;
        return;
      }


      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.warn('[Scenario STT] Start error:', err);
      setIsRecordingMic(false);
      isRecordingMicRef.current = false;
    }
  };


  const handleClearVoiceDraft = useCallback(() => {
    inputEpochRef.current += 1;
    invalidateVoiceRecording();
    latestTranscriptRef.current = '';
    inputTextRef.current = '';
    setInputText('');
    setIsVoiceDraftLocked(false);
  }, [invalidateVoiceRecording]);

  const handleToggleMic = () => {
    if (isVoiceDraftLocked || (!isVoiceDraftLocked && !isRecordingMic && inputText.trim().length > 0)) {
      return;
    }
    if (isOutOfCreditsRef.current && !isRecordingMic) {
      setToastMessage(
        quotaBlockedMessage ||
          'Số dư credit đã hết. Vui lòng nạp thêm Credit hoặc đăng ký Gói hội viên để tiếp tục.'
      );
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    // Ngắt toàn bộ âm thanh AI đang phát để tránh tiếng vọng vào micro
    scenarioVoiceService.stopAllAudio();
    isPlayingAiSpeechRef.current = false;
    setIsPlayingAiSpeech(false);
    setPlayingMessageId(null);


    if (!isRecordingMic) {
      // Telemetry: Ghi nhận retry nếu học viên thu âm lại khi ô nhập đã có nội dung hoặc đã thu âm trước đó
      if (inputText.trim() || lastRecordedAudioUrlRef.current) {
        retryCountRef.current += 1;
      }
      startSpeechRecognition();
    } else {
      void stopSpeechRecognition();
    }
  };


  // Dọn dẹp âm thanh, timers và micro khi rời phòng luyện tập
  useEffect(() => {
    return () => {
      if (silenceIntervalRef.current) {
        clearInterval(silenceIntervalRef.current);
        silenceIntervalRef.current = null;
      }
      if (handsFreeAutoListenTimeoutRef.current) {
        clearTimeout(handsFreeAutoListenTimeoutRef.current);
        handsFreeAutoListenTimeoutRef.current = null;
      }
      if (hesitationTimerRef.current) {
        clearTimeout(hesitationTimerRef.current);
        hesitationTimerRef.current = null;
      }
      if (deadlockTimerRef.current) {
        clearTimeout(deadlockTimerRef.current);
        deadlockTimerRef.current = null;
      }
      if (overloadTimerRef.current) {
        clearTimeout(overloadTimerRef.current);
        overloadTimerRef.current = null;
      }
      scenarioVoiceService.stopAllAudio();
      scenarioVoiceService.stopAudioRecordingSync(true);
      if (lastRecordedAudioUrlRef.current) {
        if (lastRecordedAudioUrlRef.current.startsWith('/audio/roleplay/')) {
          void scenarioVoiceService.deleteTempAudio(lastRecordedAudioUrlRef.current);
        } else if (lastRecordedAudioUrlRef.current.startsWith('blob:')) {
          URL.revokeObjectURL(lastRecordedAudioUrlRef.current);
        }
        lastRecordedAudioUrlRef.current = null;
      }
      void stopSpeechRecognition({ discardAudio: true });
    };
  }, []);


  if (isLoading) {
    return (
      <div data-theme="phong-luyen" className="flex h-screen flex-col items-center justify-center bg-[var(--paper-100)] gap-5">
        <div className="relative flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 rounded-full border-4 border-[var(--line)] border-t-[var(--ai)] animate-spin" />
                  </div>
        <div className="text-center">
          <p className="text-sm font-bold text-[var(--sumi)] font-sans">Chuẩn bị phòng hội thoại...</p>
          <p className="mt-1 text-xs text-[var(--sumi-faint)] font-sans">Đang chuẩn bị bối cảnh đàm thoại & nhân vật AI...</p>
        </div>
      </div>
    );
  }


  if (loadError || !session) {
    const errorBackTarget = resolveErrorBackTarget(returnUrl);
    return (
      <div data-theme="phong-luyen" className="flex h-screen flex-col items-center justify-center bg-[var(--paper-100)] px-4">
        <div className="w-full max-w-md rounded-3xl border border-red-200 bg-[var(--paper-50)] p-8 text-center shadow-lg space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-2xl">
            <AlertCircleIcon className="w-7 h-7 text-red-600" />
          </div>
          <h2 className="text-lg font-bold text-[var(--sumi)] font-sans">Không thể vào phòng luyện tập</h2>
          <p className="text-sm text-[var(--sumi-muted)] leading-relaxed font-sans">{loadError || 'Dữ liệu phiên không tồn tại hoặc đã hết hạn.'}</p>
          <button
            type="button"
            onClick={() => navigate(errorBackTarget.path)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ai)] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[var(--ai-hover)] active:scale-95 shadow-sm cursor-pointer"
          >
            {errorBackTarget.label}
          </button>
        </div>
      </div>
    );
  }


  const replyPlaceholder = mobile
    ? 'Nhập câu trả lời bằng tiếng Nhật'
    : 'Nhập câu trả lời bằng tiếng Nhật hoặc bấm nút [Nói]...';
  const recordingPlaceholder = mobile
    ? 'Đang nghe giọng nói…'
    : 'Đang lắng nghe giọng nói tiếng Nhật của bạn...';

  return (
    <div ref={room} data-theme="phong-luyen" className={`flex h-screen flex-col overflow-hidden bg-[var(--paper-100)] text-[var(--sumi)] font-sans${mobile ? ' jx-mobile-practice' : ''}`}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-20 right-6 z-50 flex items-center gap-3 rounded-2xl px-5 py-3.5 text-xs font-semibold shadow-2xl transition-all duration-300 animate-fade-in ${
            toastMessage.includes('Đã lưu')
              ? 'border border-emerald-400/80 bg-[var(--sumi)] text-white shadow-[0_12px_36px_rgba(16,185,129,0.35)]'
              : 'border border-blue-400/40 bg-[var(--sumi)] text-white shadow-[0_12px_36px_rgba(7,26,68,0.3)]'
          }`}
        >
          <span className="leading-snug">{toastMessage}</span>
          {toastMessage.includes('Flashcard') && (
            <Link
              to="/flashcards/bookmarks"
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 transition shadow-2xs"
            >
              <span>Xem ngay</span>
              <ArrowRightIcon className="w-3 h-3" />
            </Link>
          )}
        </div>
      )}


      {/* TOP HEADER BAR */}
      <header className="flex h-14 sm:h-16 shrink-0 items-center justify-between border-b border-[var(--line)] bg-[var(--paper-50)]/95 backdrop-blur-sm px-3 sm:px-4 md:px-6 shadow-xs z-30 flex-nowrap">
        {/* Left: Back button & Scenario title */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 mr-2 sm:mr-4 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowLeaveModal(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] px-2.5 py-1.5 text-xs font-semibold text-[var(--sumi-faint)] transition hover:border-[var(--ai)] hover:text-[var(--ai)] hover:shadow-xs whitespace-nowrap active:scale-95"
            title="Tạm dừng và rời phòng luyện tập"
            aria-label="Rời phòng"
          >
            <span>←</span>
            <span className="hidden sm:inline">Rời phòng</span>
          </button>


          <div className="jx-practice-room-name flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden flex-1">
            <div className="shrink-0 p-1 rounded-full border border-stone-200 bg-white shadow-2xs aspect-square flex items-center justify-center">
              <LivingAvatar
                size="sm"
                avatarState={avatarState}
                personaName={session.aiPersona}
                personaRole={session.recommendedAiVoiceName?.split('(')[0].trim()}
                scenarioTitle={session.scenarioTitle}
                archetype={(session.sceneType as any) || undefined}
                currentViseme={currentViseme}
                isAizuchiActive={isRecordingMic}
                hideLabel
              />
            </div>
            <div className="min-w-0 overflow-hidden flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <h1 className="text-xs sm:text-sm font-bold font-sans leading-tight text-[var(--sumi)] max-w-[220px] sm:max-w-xs md:max-w-md lg:max-w-lg truncate" title={session.scenarioTitle}>
                  {session.scenarioTitle}
                </h1>
                <span className="shrink-0 rounded-full bg-[var(--ai-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--ai)] whitespace-nowrap">
                  JLPT {session.level || session.jlptLevel}
                </span>
                {isBlindMode && (
                  <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 px-2.5 py-0.5 text-[10px] font-black text-white shadow-2xs">
                    <span>10s Phản xạ</span>
                    {reflexCountdown !== null && (
                      <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono ${reflexCountdown <= 3 ? 'bg-rose-700 animate-ping' : 'bg-black/30'}`}>
                        {reflexCountdown}s
                      </span>
                    )}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[var(--sumi-faint)] flex items-center gap-1.5 mt-0.5 min-w-0">
                <span className="hidden sm:inline shrink-0">Đối thoại cùng:</span>
                <span className="font-semibold text-[var(--sumi)] max-w-[180px] sm:max-w-[280px] truncate" title={session.aiPersona}>{session.aiPersona}</span>
              </div>
            </div>
          </div>
        </div>


        {/* Center/Right: Compact Action Controls */}
        <div className="jx-practice-tools flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Combo Streak Badge (Game Feel / 連撃) */}
          {comboCount >= 2 && (
            <div
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400/90 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-2 sm:px-2.5 py-1 text-xs font-black text-white shadow-xs animate-combo-glow shrink-0 select-none"
              title={`Chuỗi ${comboCount} câu nói chuẩn liên tiếp không mắc lỗi ngữ pháp!`}
            >
              <span className="text-amber-200 font-bold">★</span>
              <span className="font-mono tracking-tight">{comboCount}x</span>
              <span className="hidden md:inline font-sans text-[11px] font-bold">Chuỗi</span>
            </div>
          )}

          {/* User Credits Coin Badge */}
          <Link
            to="/credits"
            className={`inline-flex items-center gap-1 rounded-xl border px-2 sm:px-2.5 py-1 text-xs font-bold shadow-2xs transition shrink-0 active:scale-95 ${
              isOutOfCredits
                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'border-amber-300/80 bg-gradient-to-r from-amber-50 to-orange-50 text-amber-900 hover:bg-amber-100/80'
            }`}
            title={isOutOfCredits ? 'Số dư đã hết (Bấm để nạp thêm Credit)' : 'Số xu hiện có (Bấm để xem lịch sử & nạp thêm)'}
          >
            <svg className={`w-3.5 h-3.5 shrink-0 ${isOutOfCredits ? 'text-rose-600' : 'text-amber-600'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 6v12" />
              <path d="M15 9.5a3 3 0 0 0-3-2.5h-1a2.5 2.5 0 0 0 0 5h2a2.5 2.5 0 0 1 0 5h-2a3 3 0 0 1-3-2.5" />
            </svg>
            <span className="font-mono">{effectiveCreditBalance ?? '—'}</span>
          </Link>

          {/* Toggle Chế độ Đàm thoại Rảnh tay liên tục (Hands-Free Call Mode) */}
          <button
            type="button"
            onClick={() => {
              const nextVal = !isHandsFreeMode;
              setIsHandsFreeMode(nextVal);
              setToastMessage(nextVal ? 'Đã bật Đàm thoại Rảnh tay (tự động nhận diện sau câu nói của AI)' : 'Đã chuyển sang Bấm nói thủ công');
              setTimeout(() => setToastMessage(null), 3200);
            }}
            className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-2.5 py-1.5 text-xs font-bold transition whitespace-nowrap shrink-0 shadow-2xs ${
              isHandsFreeMode
                ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)] ring-1 ring-[var(--ai)]/30'
                : 'border-[var(--line)] bg-[var(--paper-50)] text-[var(--sumi-muted)] hover:border-[var(--ai)]'
            }`}
            title={isHandsFreeMode ? 'Đang bật đàm thoại 2 chiều liên tục (Tự động nghe và gửi)' : 'Bấm để bật chế độ tự động đàm thoại không cần dùng chuột'}
          >
            {isHandsFreeMode ? (
              <PhoneCallIcon className="w-3.5 h-3.5 animate-pulse text-[var(--ai)]" />
            ) : (
              <HandIcon className="w-3.5 h-3.5 text-[var(--sumi-muted)]" />
            )}
            <span className="hidden sm:inline">Rảnh tay</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${isHandsFreeMode ? 'bg-[var(--ai)] text-[var(--on-ai)]' : 'bg-slate-200 text-slate-600'}`}>
              {isHandsFreeMode ? 'BẬT' : 'TẮT'}
            </span>
          </button>


          {/* Toggle Cột Trái: Nhiệm vụ */}
          <button
            type="button"
            onClick={() => {
              const nextState = !isLeftOpen;
              if (nextState && window.innerWidth < 1280 && isRightOpen) {
                setIsRightOpen(false);
              }
              setIsLeftOpen(nextState);
            }}
            className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              isLeftOpen
                ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)]'
                : 'border-[var(--line)] bg-white text-[var(--sumi-muted)] hover:border-[var(--ai)]'
            }`}
            title="Ẩn/Hiện Danh sách nhiệm vụ kịch bản"
            aria-label={`Nhiệm vụ (${completedMissionsCount}/${totalMissionsCount})`}
            aria-expanded={isLeftOpen}
          >
            <ListTodoIcon className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Nhiệm vụ</span>
            <span className="text-[10px] font-bold opacity-80">
              ({completedMissionsCount}/{totalMissionsCount})
            </span>
          </button>

          {/* Dropdown Menu Cài đặt hỗ trợ (Dịch, Furigana, Giọng đọc AI, Tốc độ) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(!isSettingsOpen)}
              className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                isSettingsOpen
                  ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)]'
                  : 'border-[var(--line)] bg-white text-[var(--sumi-muted)] hover:border-[var(--ai)]'
              }`}
              title="Cài đặt hỗ trợ (Dịch, Furigana, Giọng đọc AI)"
            >
              <SettingsIcon className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Cài đặt</span>
              {(showTranslation || showFurigana || autoPlayAudio) && (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--ai)]" />
              )}
            </button>


            {/* Popover Dropdown Panel */}
            {isSettingsOpen && (
              <div
                ref={settingsRef}
                className="jx-practice-settings absolute right-0 top-full mt-2 z-[200] w-80 rounded-3xl border border-stone-200 bg-white p-5 shadow-[0_20px_50px_rgba(0,0,0,0.18)] ring-1 ring-black/5 animate-fade-in text-xs space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
                  <span className="font-bold text-[var(--sumi)] text-sm font-sans">Cài đặt hỗ trợ luyện tập</span>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--sumi-faint)] transition hover:bg-[var(--line)] hover:text-[var(--sumi)] active:scale-95 font-bold"
                  >
                    ✕
                  </button>
                </div>

                {/* Toggle Giọng AI */}
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-[var(--sumi)]">Tự động phát giọng AI</p>
                    <p className="text-[11px] text-[var(--sumi-faint)]">Phát âm ngay khi AI trả lời</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (autoPlayAudio) {
                        scenarioVoiceService.stopAllAudio();
                        setIsPlayingAiSpeech(false);
                        setPlayingMessageId(null);
                      }
                      setAutoPlayAudio((prev) => {
                        const next = !prev;
                        setPracticePref('autoPlay', next);
                        return next;
                      });
                    }}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      autoPlayAudio ? 'bg-[var(--ai)]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        autoPlayAudio ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>


                {/* Tốc độ đọc AI */}
                <div className="border-t border-[var(--line)] pt-2.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-semibold text-[var(--sumi)]">Tốc độ đọc của AI</span>
                    <span className="font-bold text-[var(--ai)]">{speechRate}x</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[0.85, 1.0, 1.15].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => {
                          setSpeechRate(rate);
                          scenarioVoiceService.setSpeechRate(rate, session?.level || session?.jlptLevel);
                        }}
                        className={`rounded-xl py-1 text-center font-bold text-xs transition active:scale-95 ${
                          speechRate === rate
                            ? 'bg-[var(--ai)] text-white shadow-xs'
                            : 'bg-[var(--paper-100)] text-[var(--sumi-muted)] hover:bg-[var(--line)]'
                        }`}
                      >
                        {rate === 0.85 ? '0.85x Chậm' : rate === 1.0 ? '1.0x Chuẩn' : '1.15x Nhanh'}
                      </button>
                    ))}
                  </div>
                </div>


                {/* Nút mở cài đặt giọng đọc AI */}
                <div className="border-t border-[var(--line)] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      scenarioVoiceService.stopAllAudio();
                      setIsPlayingAiSpeech(false);
                      setPlayingMessageId(null);
                      setIsVoiceModalOpen(true);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--paper-100)] py-2 text-xs font-bold text-[var(--ai)] transition hover:bg-[var(--ai-soft)] hover:border-[var(--ai)] active:scale-98"
                  >
                                        <span>Đổi nhân vật & giọng đọc AI</span>
                  </button>
                </div>
              </div>
            )}
          </div>


          {/* End Session Button: Biến thành màu XANH LÁ khi đã hoàn thành 100% nhiệm vụ */}
          {isAllMissionsCompleted ? (
            <button
              type="button"
              onClick={() => setShowEndModal(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-2.5 sm:px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 animate-pulse whitespace-nowrap"
              title={
                session.isNaturallyConcluded
                  ? 'Kịch bản đã hoàn thành trọn vẹn và kết thúc tự nhiên! Bấm để hoàn thành.'
                  : 'Bạn đã hoàn thành toàn bộ nhiệm vụ! Bấm để hoàn thành phiên.'
              }
            >
              <span>✓</span>
              <span className="hidden sm:inline">Hoàn thành phiên</span>
              <span className="sm:hidden">Xong</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowEndModal(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 whitespace-nowrap"
            >
              <span className="hidden sm:inline">Kết thúc sớm</span>
              <span className="sm:hidden">Kết thúc</span>
            </button>
          )}
        </div>
      </header>


      {/* BODY WORKSPACE (3-COLUMN LAYOUT) */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* ============================================================ */}
        {/* 1. LEFT SIDEBAR: Sổ tay Chiến thuật (Missions & Cheat Sheet) */}
        {/* ============================================================ */}
        <PracticePanel mobile={mobile} open={isLeftOpen} label="Nhiệm vụ" onDismiss={() => setIsLeftOpen(false)}>
        <aside
          className={`shrink-0 border-r border-[var(--line)] bg-[var(--paper-50)] washi-parchment relative flex flex-col z-10 overflow-hidden transition-all duration-300 ease-in-out ${
            isLeftOpen
              ? 'w-72 lg:w-80 opacity-100 shadow-md'
              : 'w-0 border-r-0 opacity-0 pointer-events-none'
          }`}
        >
          {/* Lớp hoa văn sóng biển Seigaiha mờ truyền thống */}
          <div className="pointer-events-none absolute inset-0 -z-0 opacity-25 seigaiha-subtle" />

          <div className="w-72 lg:w-80 flex flex-col h-full shrink-0 relative z-10">
            {/* Header sidebar */}
            <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3 bg-white/90 backdrop-blur-xs">
              <div>
                <h2 className="text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--ai)] font-mono">
                  Sổ tay tình huống
                </h2>
                <p className="text-xs font-bold text-[var(--sumi)] mt-0.5">
                  <span>Mốc hoàn thành: </span>
                  <span className="text-[var(--ai)] font-mono font-black">{completedMissionsCount}</span>
                  <span className="text-[var(--sumi-faint)] font-mono">/{totalMissionsCount}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLeftOpen(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] px-2.5 py-1 text-xs font-semibold text-[var(--sumi-faint)] hover:bg-[var(--paper-100)] hover:text-[var(--ai)] transition active:scale-95 tactile-press cursor-pointer"
                title="Thu gọn danh sách nhiệm vụ"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>Thu gọn</span>
              </button>
            </div>


            {/* Progress bar */}
            <div className="px-4 py-3 border-b border-[var(--line)] bg-white/80">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--paper-200)]">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${progressPercent}%`,
                    background: progressPercent >= 100
                      ? 'linear-gradient(90deg, var(--score-good), var(--success))'
                      : 'linear-gradient(90deg, var(--ai), var(--nami))',
                  }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[10px] font-semibold text-[var(--sumi-faint)]">
                <span>Khởi đầu</span>
                <span className={progressPercent >= 100 ? 'text-[var(--score-good)] font-bold' : 'text-[var(--ai)]'}>
                  {progressPercent}%
                </span>
                <span>Đích mốc</span>
              </div>
            </div>


            {/* Tab selector: Nhiệm vụ vs Kiến thức trọng tâm */}
            <div className="flex border-b border-[var(--line)] bg-[var(--paper-50)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setSidebarTab('missions')}
                className={`flex-1 py-2.5 font-semibold transition tactile-press ${
                  sidebarTab === 'missions'
                    ? 'border-b-2 border-[var(--ai)] bg-white text-[var(--ai)]'
                    : 'text-[var(--sumi-faint)] hover:text-[var(--sumi)]'
                }`}
              >
                Nhiệm vụ ({(session?.missions || []).length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('knowledge')}
                className={`flex-1 py-2.5 font-semibold transition tactile-press ${
                  sidebarTab === 'knowledge'
                    ? 'border-b-2 border-[var(--ai)] bg-white text-[var(--ai)]'
                    : 'text-[var(--sumi-faint)] hover:text-[var(--sumi)]'
                }`}
              >
                Kiến thức trọng tâm
              </button>
            </div>


            {/* Content list */}
            <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-3">
              {sidebarTab === 'missions' ? (
                // DANH SÁCH NHIỆM VỤ TỰ ĐỘNG TICK (STEPPER CHIẾN THUẬT)
                <div className="quest-stepper-container space-y-2.5">
                  {(session?.missions || []).map((mission: RoleplayMissionDto, idx, arr) => {
                    const isRecentlyDone = Array.isArray(recentlyCompletedMissionIds) &&
                      recentlyCompletedMissionIds.some((id) => id === mission.missionId || id === mission.id || id === mission.order);
                    const hasNext = idx < arr.length - 1;
                    return (
                    <div
                      key={mission.missionId ?? mission.id ?? mission.order}
                      className={`group quest-stepper-item flex items-start gap-3 rounded-2xl border p-3 transition-all duration-300 tactile-hover ${
                        isRecentlyDone
                          ? 'border-emerald-500 bg-emerald-50/90 ring-2 ring-emerald-400 ring-offset-2 scale-[1.02] shadow-md animate-pulse-glow'
                          : mission.isCompleted
                          ? 'border-emerald-200 bg-emerald-50/60 shadow-xs'
                          : 'border-[var(--line)] bg-white/90 hover:bg-white hover:border-[var(--ai)]/50 shadow-2xs'
                      }`}
                    >
                      {hasNext && (
                        <div className={`quest-stepper-connector ${mission.isCompleted ? 'completed' : ''}`} />
                      )}
                      {/* Trạng thái icon: Con dấu slot RPG */}
                      <span
                        className={`quest-slot transition-transform ${
                          mission.isCompleted
                            ? 'completed'
                            : ''
                        }`}
                      >
                        {mission.isCompleted ? '✓' : mission.order}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <p
                            className={`text-xs font-semibold leading-snug ${
                              mission.isCompleted ? 'text-emerald-900 font-bold' : 'text-[var(--sumi)]'
                            }`}
                          >
                            {mission.content}
                          </p>
                          {mission.isCompleted && (
                            <span className="shrink-0 text-[10px] font-bold text-emerald-600">
                              {isRecentlyDone ? 'Vừa đạt!' : 'Đã đạt'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              ) : (
                // KIẾN THỨC TRỌNG TÂM: TINH GỌN CHUẨN SCENARIO DETAILS
                <div className="space-y-3 text-xs">
                  {/* Sub-tab Selector for Cheatsheet */}
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--paper-200)]/70 p-1 border border-[var(--line)] text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setKnowledgeSubTab('vocab')}
                      className={`py-1.5 px-2 rounded-lg transition-all ${
                        knowledgeSubTab === 'vocab'
                          ? 'bg-white text-[var(--ai)] shadow-xs font-bold'
                          : 'text-[var(--sumi-faint)] hover:text-[var(--sumi)]'
                      }`}
                    >
                      Từ vựng ({(session?.targetVocabularies ?? []).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setKnowledgeSubTab('grammar')}
                      className={`py-1.5 px-2 rounded-lg transition-all ${
                        knowledgeSubTab === 'grammar'
                          ? 'bg-white text-[var(--ai)] shadow-xs font-bold'
                          : 'text-[var(--sumi-faint)] hover:text-[var(--sumi)]'
                      }`}
                    >
                      Ngữ pháp ({(session?.targetGrammars ?? []).length})
                    </button>
                  </div>

                  {/* Link nhanh sang Kho Flashcard Đã Lưu */}
                  <Link
                    to="/flashcards/bookmarks?level=All&type=All"
                    className="flex items-center justify-between rounded-xl border border-amber-300/80 bg-amber-50/90 hover:bg-amber-100/80 px-3 py-2 text-[11px] font-bold text-amber-950 shadow-2xs transition"
                  >
                    <span className="flex items-center gap-1.5">
                      <BookmarkIcon className="w-3.5 h-3.5 text-amber-700" />
                      <span>Kho Flashcard Đã Lưu</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-800">
                      <span>Mở xem</span>
                      <ArrowRightIcon className="w-3 h-3" />
                    </span>
                  </Link>

                  {/* Tab Content: Vocabularies */}
                  {knowledgeSubTab === 'vocab' && (
                    <div className="space-y-2.5">
                      {(session?.targetVocabularies ?? []).length === 0 ? (
                        <p className="py-4 text-center text-xs text-[var(--sumi-faint)]">
                          Chưa có từ vựng cho cấp độ này.
                        </p>
                      ) : (
                        (session?.targetVocabularies ?? []).filter(Boolean).map((v) => {
                          const vMeaning = v?.meaning || '';
                          const posMatch = vMeaning.match(/\[(.*?)\]/);
                          const parts = vMeaning.split('•').map((p) => p.trim());
                          const mainMeaning = cleanPedagogicMeaning(vMeaning);
                          const example = parts.length > 2 ? parts.slice(2).join(' • ') : null;

                          return (
                            <div
                              key={v.id}
                              className="rounded-xl border border-[var(--line)]/60 bg-white p-3 hover:bg-[var(--paper-100)]/50 transition-colors shadow-2xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <ruby className="text-sm font-bold text-[var(--sumi)] font-jp">
                                    {v.word}
                                    {v.reading && <rt className="text-[10px] text-[var(--ai)] font-normal">{v.reading}</rt>}
                                  </ruby>
                                  {posMatch && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[var(--paper-200)] text-[var(--sumi-muted)]">
                                      {posMatch[1]}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void scenarioVoiceService.playAiSpeech(v.word, 2)}
                                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--paper-50)] text-xs text-[var(--ai)] shadow-2xs transition hover:bg-[var(--ai)] hover:text-white active:scale-90 cursor-pointer"
                                    title="Nghe phát âm chuẩn Tokyo"
                                    aria-label={`Nghe phát âm ${v.word}`}
                                  >
                                    <VolumeIcon className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCheatVocabBookmark(v)}
                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--paper-50)] text-xs transition active:scale-90 cursor-pointer ${
                                      practiceBookmarkedVocabIds.has(v.id)
                                        ? 'text-amber-600 font-bold border-amber-300 bg-amber-50'
                                        : 'text-slate-400 hover:text-amber-600'
                                    }`}
                                    title={practiceBookmarkedVocabIds.has(v.id) ? 'Đã lưu vào Flashcard (Bấm để bỏ lưu)' : 'Lưu vào Flashcard'}
                                  >
                                    {practiceBookmarkedVocabIds.has(v.id) ? '★' : '☆'}
                                  </button>
                                </div>
                              </div>
                              <p className="mt-1 text-xs text-[var(--sumi)] font-medium leading-relaxed">
                                {mainMeaning}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* Tab Content: Grammars */}
                  {knowledgeSubTab === 'grammar' && (
                    <div className="space-y-2.5">
                      {(session?.targetGrammars ?? []).length === 0 ? (
                        <p className="py-4 text-center text-xs text-[var(--sumi-faint)]">
                          Chưa có cấu trúc ngữ pháp cho cấp độ này.
                        </p>
                      ) : (
                        (session?.targetGrammars ?? []).map((g) => {
                          const formulaMatch = g.meaning.match(/\[(.*?)\]/);
                          const cleanMeaning = cleanPedagogicMeaning(g.meaning);

                          return (
                            <div
                              key={g.id}
                              className="rounded-xl border border-[var(--line)]/60 bg-white p-3 space-y-1 hover:bg-[var(--paper-100)]/50 transition-colors shadow-2xs"
                            >
                              <div className="flex items-center gap-2 flex-wrap justify-between">
                                <p className="font-bold font-mono text-xs text-[var(--ai)]">
                                  {g.pattern}
                                </p>
                                <div className="flex items-center gap-1 shrink-0">
                                  {formulaMatch && (
                                    <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[var(--ai-soft)] text-[var(--ai)] font-medium">
                                      {formulaMatch[1]}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCheatGrammarBookmark(g)}
                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--paper-50)] text-xs transition active:scale-90 cursor-pointer ${
                                      practiceBookmarkedGrammarIds.has(g.id)
                                        ? 'text-amber-600 font-bold border-amber-300 bg-amber-50'
                                        : 'text-slate-400 hover:text-amber-600'
                                    }`}
                                    title={practiceBookmarkedGrammarIds.has(g.id) ? 'Đã lưu vào Flashcard (Bấm để bỏ lưu)' : 'Lưu vào Flashcard'}
                                  >
                                    {practiceBookmarkedGrammarIds.has(g.id) ? '★' : '☆'}
                                  </button>
                                </div>
                              </div>
                              <p className="text-xs text-[var(--sumi)] font-medium leading-relaxed">
                                {cleanMeaning}
                              </p>
                              {g.exampleSentence && (
                                <div className="mt-1.5 rounded-lg bg-[var(--paper-50)] p-2 text-[11px] italic text-[var(--sumi)] border border-[var(--line)]/40 font-jp">
                                  <span className="not-italic text-[10px] font-bold text-[var(--sumi-faint)] block font-sans">
                                    Ví dụ mẫu:
                                  </span>
                                  {g.exampleSentence}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </aside>
        </PracticePanel>


        {/* Nút Dock mở rộng Cột Trái khi đang bị thu gọn (Hiệu ứng bookmark thanh mảnh, không đè chữ) */}
        {!mobile && <button
          type="button"
          onClick={() => setIsLeftOpen(true)}
          className={`absolute top-4 left-0 z-30 flex items-center justify-center w-7 h-10 rounded-r-lg border border-l-0 border-[var(--line-strong)] bg-white/95 text-[var(--ai)] shadow-sm hover:bg-[var(--ai-soft)] hover:w-8 transition-all duration-200 ${
            !isLeftOpen
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : '-translate-x-full opacity-0 pointer-events-none'
          }`}
          title={`Mở rộng danh sách nhiệm vụ (${completedMissionsCount}/${totalMissionsCount})`}
        >
          <ListTodoIcon className="w-3.5 h-3.5" />
        </button>}


        {/* ============================================================ */}
        {/* 2. CENTER COLUMN: Japanese Roleplay Stage & Dialogue Stream   */}
        {/* ============================================================ */}
        <main
          className="relative flex flex-1 flex-col overflow-hidden washi-parchment transition-colors duration-500"
          style={scenarioTheme.bgStyle}
        >
          {/* Lớp nền giấy Washi sạch và thoáng đãng (Quiet by Default) */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(30,58,138,0.03),transparent_70%)]" />

          {/* ============================================================ */}
          {/* HERO CONVERSATION CANVAS (NO STATIC BANNER, PURE GAME FLOW)   */}
          {/* ============================================================ */}
          <div
            ref={chatContainerRef}
            onScroll={handleDialogueScroll}
            className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar p-3 sm:p-5 md:p-6"
          >
            <div className="mx-auto w-full max-w-[840px] space-y-4">
              {/* M3: Micro-Celebration Banner for Newly Completed Mission */}
              {celebratingMission && (
                <div className={`relative overflow-hidden rounded-2xl p-3.5 shadow-lg border text-white transition-all duration-500 animate-slide-up select-none font-sans ${
                  celebratingMission.isAll
                    ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 border-amber-300 ring-2 ring-amber-300/60'
                    : 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 border-emerald-400'
                }`}>
                  {/* Micro Confetti Drops (16 GPU-accelerated CSS dots) */}
                  <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    {[...Array(16)].map((_, i) => (
                      <span
                        key={i}
                        className="absolute w-1.5 h-1.5 rounded-full opacity-90 animate-[confettiDrop_2s_ease-out_forwards]"
                        style={{
                          left: `${(i * 6.25) + (Math.sin(i) * 3)}%`,
                          top: '-6px',
                          backgroundColor: ['var(--sora)', 'var(--ai)', 'var(--score-good)', 'var(--shu)', 'var(--n3)', 'var(--credit-coin)'][i % 6],
                          animationDelay: `${(i % 5) * 80}ms`,
                          animationDuration: `${1.4 + (i % 3) * 0.4}s`
                        }}
                      />
                    ))}
                  </div>

                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-2xl shrink-0 animate-bounce">
                        {celebratingMission.isAll ? 'Hoàn thành' : 'Mục tiêu'}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black uppercase tracking-wider text-amber-200">
                            {celebratingMission.isAll ? 'HOÀN THÀNH TẤT CẢ MỤC TIÊU!' : 'MỤC TIÊU ĐẠT ĐƯỢC!'}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-black/25 text-white/95 font-mono">
                            {celebratingMission.count}/{celebratingMission.total}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-white truncate mt-0.5">
                          "{celebratingMission.title}"
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCelebratingMission(null)}
                      className="shrink-0 text-white/80 hover:text-white text-xs font-bold p-1 rounded-lg hover:bg-black/20 transition cursor-pointer"
                      title="Đóng thông báo"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              {/* Message List */}
              {session.messages.map((msg: RoleplayMessageDto) => {
                const isAi = msg.sender === 'Ai';
                const isSelected = selectedMessageId === msg.id;

                return (
                  <React.Fragment key={msg.id}>
                    <div
                      className={`flex items-start gap-3 transition-all duration-300 animate-slide-up ${isAi ? '' : 'justify-end'}`}
                    >
                      {/* Living Avatar chính của nhân vật đối thoại: Hiển thị cử động miệng, chớp mắt, biểu cảm */}
                      {isAi && (
                        <div className="shrink-0 pt-0.5">
                          <LivingAvatar
                            size="sm"
                            avatarState={playingMessageId === msg.id && isAiAudioActuallyPlaying ? 'speaking' : isBowing ? 'bowing' : 'idle'}
                            personaName={session.aiPersona}
                            personaRole={session.recommendedAiVoiceName?.split('(')[0].trim()}
                            scenarioTitle={session.scenarioTitle}
                            archetype={(session.sceneType as any) || undefined}
                            currentViseme={playingMessageId === msg.id && isAiAudioActuallyPlaying ? currentViseme : 'closed'}
                            isAizuchiActive={isLearnerUttering && isAi && msg.id === session.messages[session.messages.length - 1]?.id}
                            hideLabel
                          />
                        </div>
                      )}


                      {/* Chat Bubble (Clean Wabi-Sabi Card & Japanese Ink Calligraphy - Landing Page Mirroring) */}
                      <div
                        onClick={() => {
                          if (!isAi) {
                            setSelectedMessageId(msg.id);
                          }
                        }}
                        className={`group relative max-w-[85%] sm:max-w-[78%] rounded-2xl p-3.5 sm:p-4 transition duration-200 ${
                          isAi
                            ? 'bubble-ai rounded-tl-[4px] border border-[#E5DFD5] bg-[#FAF8F5] text-[#1E293B] shadow-xs hover:shadow-sm'
                            : `bubble-user rounded-tr-[4px] bg-[#E8EFF6] text-[#0F172A] cursor-pointer border border-[#CADBEA] shadow-xs ${
                                isSelected ? 'ring-2 ring-[var(--ai)]/50 shadow-sm' : 'hover:bg-[#E1EAF3]'
                              }`
                        }`}
                      >
                        {/* Header in bubble */}
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center text-[10px] font-bold tracking-wide ${
                                isAi ? 'text-[#5B6170]' : 'text-[#5B6170]'
                              }`}
                            >
                              <span>{isAi ? session.aiPersona : 'Bạn'}</span>
                            </span>
                          </div>

                          {/* Status chip for User message if warning/error */}
                          {!isAi && msg.linguisticFeedback && getFeedbackStatus(msg.linguisticFeedback) !== 'good' && (
                            <div className="flex items-center gap-1">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold shadow-2xs ${
                                  getFeedbackStatus(msg.linguisticFeedback) === 'warning'
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-rose-500 text-white'
                                }`}
                                title="Bấm để xem phân tích ngữ pháp chi tiết"
                              >
                                {getFeedbackStatus(msg.linguisticFeedback) === 'warning'
                                  ? 'Lưu ý'
                                  : 'Cần sửa'}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Japanese text (with per-sentence furigana toggle & 100% HTML leak protection & Typewriter Streaming) */}
                        {isAi && streamingAiMessageId === msg.id ? (
                          <p className="jc-jp text-[15px] sm:text-base font-medium leading-[1.85] tracking-normal min-h-[1.75rem] text-[#1E2C48] font-jp">
                            <TypewriterText
                              text={sanitizeDisplayJapanese(msg.japaneseText)}
                              baseSpeedMs={20}
                              onComplete={() => setStreamingAiMessageId(null)}
                            />
                          </p>
                        ) : isFuriActiveForMsg(msg.id) ? (
                          <div
                            className="jc-jp text-[15px] sm:text-base font-medium leading-[2.05] tracking-normal min-h-[1.75rem] text-[#1E2C48] font-jp"
                            dangerouslySetInnerHTML={{ __html: getResolvedMessageFurigana(msg) }}
                          />
                        ) : (
                          <p className="jc-jp text-[15px] sm:text-base font-medium leading-[1.85] tracking-normal min-h-[1.75rem] text-[#1E2C48] font-jp">
                            {sanitizeDisplayJapanese(msg.japaneseText || msg.furiganaHtml || '')}
                          </p>
                        )}

                        {/* Vietnamese translation (Fade-in mượt mà sau khi câu tiếng Nhật chạy hoặc khi xem lại) */}
                        {revealedAiTranslationIds.has(msg.id) && msg.vietnameseMeaning && (msg.vietnameseMeaning || '').trim() !== (msg.japaneseText || '').trim() && (
                          <div
                            className={`mt-2 border-t pt-1.5 text-[13px] leading-relaxed transition-all duration-500 ease-out ${
                              isAi ? 'border-[#E2D7C5]/70 text-[#5B6170]' : 'border-[#BED6EE]/60 text-[#5B6170]'
                            } ${
                              isAi && streamingAiMessageId === msg.id
                                ? 'opacity-0 translate-y-1 pointer-events-none'
                                : 'opacity-100 translate-y-0'
                            }`}
                          >
                            <p>{msg.vietnameseMeaning}</p>
                          </div>
                        )}

                        {/* Gợi ý văn phong & thể văn nếu có phát hiện lệch vai vế: Nút trigger tinh gọn, không dot tròn */}
                        {!isAi && msg.linguisticFeedback?.sumiInk?.hasStain && (
                          <div className="mt-2 pt-1.5 border-t border-[#CADBEA]/60">
                            <SumiInkPill
                              feedback={msg.linguisticFeedback.sumiInk}
                              isExpanded={expandedSumiInkMsgIds.has(msg.id)}
                              onToggle={() => toggleSumiInkMsg(msg.id)}
                            />
                          </div>
                        )}

                        {/* Tinh giản Pro UI: Hàng công cụ tối giản 1 dòng cho câu thoại của học viên chuẩn Wabi-Sabi */}
                        {!isAi && (
                          <div className="mt-2.5 flex items-center justify-between gap-1.5 pt-2 border-t border-[#CADBEA]/60 text-[10px]">
                            {/* Trái: Độ rõ phát âm */}
                            <div className="flex items-center gap-2 min-w-0">
                              {msg.linguisticFeedback?.speechDelivery?.isTextInput ? (
                                <span className="text-[#5B6170] text-[10px] shrink-0 font-medium">
                                  Gõ phím
                                </span>
                              ) : msg.linguisticFeedback?.speechDelivery?.pronunciationClarityScore != null ? (
                                <span className="font-mono text-[var(--ai)] font-bold text-[11px] shrink-0">
                                  {msg.linguisticFeedback.speechDelivery.pronunciationClarityScore}% rõ
                                </span>
                              ) : null}
                            </div>

                            {/* Phải: Các nút hành động trực diện phong cách Zen */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              {/* Nút bật/tắt furigana: Chỉ hiển thị khi câu có chữ Hán Kanji */}
                              {Boolean(msg.japaneseText && /[\u4E00-\u9FAF]/.test(msg.japaneseText)) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleFuriForMessage(msg.id);
                                  }}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition cursor-pointer active:scale-95 ${
                                    isFuriActiveForMsg(msg.id)
                                      ? 'border border-[var(--ai)] bg-[var(--ai)] text-white font-bold shadow-xs'
                                      : 'border border-[#CADBEA] bg-white/80 text-[#1E293B] font-medium hover:bg-white hover:border-[var(--ai)] hover:text-[var(--ai)] shadow-2xs'
                                  }`}
                                  title={isFuriActiveForMsg(msg.id) ? "Ẩn phiên âm Furigana" : "Hiện phiên âm Furigana"}
                                >
                                  <span>{isFuriActiveForMsg(msg.id) ? "Ẩn Furi" : "Furi"}</span>
                                </button>
                              )}

                              {/* Nút Xem phân tích đánh giá */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedMessageId(msg.id);
                                  setIsRightOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#CADBEA] bg-white/80 px-2 py-0.5 text-[11px] font-medium text-[#1E293B] hover:bg-white hover:border-[var(--ai)] hover:text-[var(--ai)] transition cursor-pointer active:scale-95 shadow-2xs"
                                title="Xem chi tiết phân tích ngữ pháp & phát âm"
                              >
                                <LightbulbIcon className="w-3.5 h-3.5 text-amber-500" />
                                <span>Đánh giá</span>
                              </button>

                              {/* Nút nghe lại giọng bạn */}
                              {(msg.userAudioUrl || userAudioMapRef.current.get(msg.id)) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const url = msg.userAudioUrl || userAudioMapRef.current.get(msg.id);
                                    if (url) handlePlayUserAudio(msg.id, url);
                                  }}
                                  className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-medium transition cursor-pointer active:scale-95 shadow-2xs ${
                                    playingUserAudioId === msg.id
                                      ? 'border border-emerald-600 bg-emerald-600 text-white font-bold'
                                      : 'border border-[#BED6EE] bg-white/80 text-[#1E2C48] hover:bg-white hover:border-[var(--ai)]'
                                  }`}
                                  title="Nghe lại bản thu âm giọng bạn"
                                >
                                  <span>{playingUserAudioId === msg.id ? 'Đang phát...' : 'Giọng bạn'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* AI Audio button with Soundwave equalizer & Per-sentence Controls */}
                        {isAi && (
                          <div
                            className={`mt-2 flex items-center gap-1.5 transition-all duration-500 ease-out ${
                              streamingAiMessageId === msg.id ? 'opacity-40 pointer-events-none' : 'opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePlayMessageAudio(msg.id, msg.japaneseText);
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition active:scale-95 shadow-2xs ${
                                playingMessageId === msg.id && isPlayingAiSpeech
                                  ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)] font-bold shadow-xs'
                                  : 'border-[#E2D7C5] bg-[#F4EFE6] text-[#5B6170] hover:bg-white hover:text-[var(--ai)] hover:border-[var(--ai)]'
                              }`}
                              title="Nghe phát âm tiếng Nhật của AI"
                            >
                              {playingMessageId === msg.id && isPlayingAiSpeech ? (
                                <span className="flex items-center gap-1.5 text-[var(--ai)]">
                                  <span className="flex items-end gap-0.5 h-3.5">
                                    <span className="w-1 bg-[var(--ai)] rounded-full animate-[pulse_0.5s_ease-in-out_infinite] h-3" />
                                    <span className="w-1 bg-[var(--ai)] rounded-full animate-[pulse_0.7s_ease-in-out_infinite_0.15s] h-2" />
                                    <span className="w-1 bg-[var(--ai)] rounded-full animate-[pulse_0.4s_ease-in-out_infinite_0.3s] h-3.5" />
                                    <span className="w-1 bg-[var(--ai)] rounded-full animate-[pulse_0.6s_ease-in-out_infinite_0.1s] h-2.5" />
                                  </span>
                                  <span className="text-[11px] font-bold">
                                    {isAiAudioActuallyPlaying ? 'Đang phát...' : 'Đang tạo giọng...'}
                                  </span>
                                </span>
                              ) : (
                                <span>Nghe lại</span>
                              )}
                            </button>

                            {/* Nút dịch câu thoại AI */}
                            {msg.vietnameseMeaning && (msg.vietnameseMeaning || '').trim() !== (msg.japaneseText || '').trim() && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleAiTranslationPeek(msg.id);
                                }}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 shadow-2xs cursor-pointer ${
                                  revealedAiTranslationIds.has(msg.id)
                                    ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)] font-bold'
                                    : 'border-[#E2D7C5] bg-[#F4EFE6] text-[#5B6170] hover:bg-white hover:text-[var(--ai)] hover:border-[var(--ai)]'
                                }`}
                                title={
                                  revealedAiTranslationIds.has(msg.id)
                                    ? "Ẩn dịch tiếng Việt câu này"
                                    : unlockedTranslationMsgIdsRef.current.has(msg.id)
                                      ? "Xem lại dịch câu này (Đã mở khóa, 0đ)"
                                      : sessionTranslationPeeksUsed === 0
                                        ? "Xem dịch tiếng Việt câu này (Miễn phí lần đầu 0đ)"
                                        : "Xem dịch tiếng Việt câu này (-5đ Tự chủ)"
                                }
                              >
                                <span>{revealedAiTranslationIds.has(msg.id) ? "Ẩn dịch" : "Dịch"}</span>
                              </button>
                            )}

                            {/* Nút bật/tắt furigana câu thoại AI */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFuriForMessage(msg.id);
                              }}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 shadow-2xs cursor-pointer ${
                                isFuriActiveForMsg(msg.id)
                                  ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)] font-bold'
                                  : 'border-[#E2D7C5] bg-[#F4EFE6] text-[#5B6170] hover:bg-white hover:text-[var(--ai)] hover:border-[var(--ai)]'
                              }`}
                              title={isFuriActiveForMsg(msg.id) ? "Ẩn phiên âm Furigana câu này" : "Hiện phiên âm Furigana câu này"}
                            >
                              <span>{isFuriActiveForMsg(msg.id) ? "Ẩn Furi" : "Furi"}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bong bóng tin nhắn Trợ lý Sensei (Co-pilot Whisper Bubble) tách biệt, không làm phình to bong bóng của người học */}
                    {!isAi && expandedSumiInkMsgIds.has(msg.id) && msg.linguisticFeedback?.sumiInk && (
                      <SumiInkWhisperBubble
                        feedback={msg.linguisticFeedback.sumiInk}
                        onApplyText={(text) => {
                          invalidateVoiceRecording();
                          setIsVoiceDraftLocked(false);
                          setInputText(text);
                          inputTextRef.current = text;
                          setToastMessage('Đã nạp mẫu câu gợi ý vào ô nhập!');
                        }}
                        onClose={() => toggleSumiInkMsg(msg.id)}
                      />
                    )}
                  </React.Fragment>
                );
              })}


              {/* Typing indicator when AI is generating (Warm Wabi-Sabi Paper match) */}
              {isSending && (
                <div className="flex items-start gap-3 animate-fade-in">
                  <div className="shrink-0 pt-0.5">
                    <LivingAvatar
                      size="sm"
                      avatarState="thinking"
                      personaName={session.aiPersona}
                      personaRole={session.recommendedAiVoiceName?.split('(')[0].trim()}
                      scenarioTitle={session.scenarioTitle}
                      archetype={(session.sceneType as any) || undefined}
                      currentViseme="closed"
                      isAizuchiActive={false}
                      hideLabel
                    />
                  </div>
                  <div className="rounded-2xl rounded-tl-[4px] border border-[#E2D7C5] bg-[#FAF6EE] p-3.5 shadow-xs text-xs text-[#5B6170] flex items-center gap-3">
                    <span className="flex gap-1">
                      <span className="h-2 w-2 rounded-full bg-[var(--ai)] animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="h-2 w-2 rounded-full bg-[var(--ai)] animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="h-2 w-2 rounded-full bg-[var(--ai)] animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                    <span className="font-semibold text-[#1E2C48]">{session.aiPersona}</span>
                    <span>{session.aiPersona || 'AI'} đang suy nghĩ...</span>
                  </div>
                </div>
              )}


              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Scroll-Adaptive Floating Game Action HUD (Nút tròn tối giản cuộn về lượt mới nhất) */}
          {isScrolledUp && (
            <button
              type="button"
              onClick={() => scrollToBottom()}
              className="absolute bottom-24 right-6 sm:right-10 z-30 inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/95 text-slate-700 shadow-md border border-[var(--line-strong)] backdrop-blur-xs hover:bg-[var(--paper-100)] hover:scale-105 active:scale-95 transition-all cursor-pointer animate-fade-in"
              title="Cuộn xuống lượt đối thoại mới nhất"
              aria-label="Cuộn xuống lượt đối thoại mới nhất"
            >
              <svg
                className="w-5 h-5 text-slate-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 5v14" />
                <path d="m19 12-7 7-7-7" />
              </svg>
            </button>
          )}


          {/* HINT BAR & INPUT BAR */}
          <footer className="jx-practice-composer shrink-0 border-t border-[var(--line)] bg-[var(--paper-50)] px-3 py-2 md:px-4 md:py-2.5 z-10 shadow-sm">
            <div className="mx-auto w-full max-w-[760px] space-y-1.5">
              {/* Mic Permission / Error Warning */}
              {micError && (
                <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 animate-fade-in shadow-xs">
                  <div className="flex items-center gap-2">
                                        <span>{micError} Hãy cho phép trình duyệt truy cập micro để luyện nói.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMicError(null)}
                    className="text-red-500 hover:text-red-800 font-bold"
                  >
                    ✕
                  </button>
                </div>
              )}


              {/* HỘP GỢI Ý DUY NHẤT: Shimmer Loading hoặc GraduatedHintCard 3 CẤP */}
              {isLoadingHint && !hint && !isSending ? (
                <div
                  role="status"
                  aria-label="Đang tải gợi ý"
                  className="w-full rounded-2xl border border-[#DFD2B8] bg-[#FAF6EE]/95 p-3.5 shadow-xs space-y-2.5 animate-pulse"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-4 w-28 rounded-md bg-[#E6DAC2]" />
                    <div className="h-5 w-48 rounded-lg bg-[#E6DAC2]" />
                  </div>
                  <div className="h-4 w-3/4 rounded-md bg-[#EFE7D6] ml-7" />
                  <div className="h-11 w-full rounded-xl bg-white/80 border border-[#E6DAC2]" />
                </div>
              ) : hint && !isSending ? (
                isBlindMode ? (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 text-center text-xs font-bold text-amber-900 shadow-2xs flex items-center justify-center gap-2 animate-fade-in">
                    <SparkIcon className="w-4 h-4 text-amber-500" />
                    <span>Chế độ phản xạ nhanh: Gợi ý tạm khóa để bạn tự bật lời. Hãy tự tin nói theo ý mình!</span>
                  </div>
                ) : (
                <GraduatedHintCard
                  missionTitle={session?.missions?.find((m) => !m.isCompleted)?.content || 'Nhiệm vụ tiếp theo'}
                  keywords={
                    hint.keywords && hint.keywords.length > 0
                      ? hint.keywords
                      : session?.targetVocabularies?.map((v) => v.word).filter((w) => containsJapanese(w))
                  }
                  clozeSentence={hint.clozeSentence}
                  fullJapaneseSample={hint.suggestedJapaneseText || hint.japaneseSuggestion || ''}
                  furiganaHtml={hint.furiganaHtml || (hint as any).suggestedFuriganaHtml}
                  vietnameseMeaning={hint.suggestedVietnameseMeaning || hint.vietnameseMeaning}
                  lockedTier={hintLevelUsedRef.current}
                  isFirstUseInSession={isFirstHintInSession}
                  onUseHint={(sentence, tier) => {
                    invalidateVoiceRecording();
                    setIsVoiceDraftLocked(false);
                    hintLevelUsedRef.current = Math.max(hintLevelUsedRef.current, tier);
                    setAppliedHintTier(tier);
                    triggerFloatingDeduction(tier);
                    if (tier === 1 || tier === 2) {
                      setInputText((prev) => {
                        const trimmed = prev.trim();
                        if (!trimmed) return sentence;
                        if (trimmed.includes(sentence)) return prev;
                        return `${trimmed} ${sentence}`;
                      });
                    } else {
                      setInputText(sentence);
                    }
                    latestTranscriptRef.current = sentence;
                    markLearnerUttering();
                    const isFirstTime = isFirstHintInSession;
                    const penalty = tier === 1
                      ? (isFirstTime ? 0 : 10)
                      : tier === 2
                        ? (isFirstTime ? 15 : 30)
                        : (isFirstTime ? 40 : 60);
                    const expectedMax = Math.max(20, 100 - penalty);
                    notifyDeduction(penalty, `Đã nạp gợi ý Cấp ${tier} vào ô nhập (Tự chủ tối đa: ${expectedMax}/100đ${isFirstTime ? ' - Ưu đãi lần đầu' : ''})`);
                  }}
                  onTierChange={(tier) => {
                    hintLevelUsedRef.current = Math.max(hintLevelUsedRef.current, tier);
                    setAppliedHintTier(tier);
                    triggerFloatingDeduction(tier);
                  }}
                  onPlaySampleAudio={(textToPlay) => {
                    const text = textToPlay || hint.suggestedJapaneseText || hint.japaneseSuggestion;
                    if (text) void scenarioVoiceService.playAiSpeech(text, learnerVoiceId || 2);
                  }}
                  onClose={clearAllAssistance}
                  />
                )
              ) : showProactiveHint && !isSending && !session?.isNaturallyConcluded && !isAllMissionsCompleted ? (
                <div className="flex items-center justify-between gap-3 rounded-full border border-[var(--ai)]/20 bg-gradient-to-r from-[var(--ai-soft)] via-white to-sky-50/70 px-4 py-1.5 shadow-xs animate-fadeIn text-xs select-none">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-[var(--sumi)] truncate">
                      {session.aiPersona || 'AI'} đang chờ bạn — cần gợi ý đối đáp không?
                    </span>
                    <span className="text-[10px] font-bold text-amber-700 bg-amber-100 border border-amber-300 rounded-full px-2 py-0.5 shrink-0">
                      {isFirstHintInSession ? 'Lần đầu: 0đ Tự chủ' : '-10đ Tự chủ'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleGetInstantHint()}
                      className="px-3 py-1 rounded-full bg-[var(--ai)] text-white text-[11px] font-bold hover:bg-[var(--ai-hover)] transition shadow-2xs cursor-pointer active:scale-95 flex items-center gap-1"
                    >
                      <span>{isFirstHintInSession ? 'Xem gợi ý (Lần đầu: 0đ)' : 'Xem gợi ý (-10đ)'}</span>
                      <ArrowRightIcon className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={clearAllAssistance}
                      className="text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
                      title="Đóng"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ) : null}


              {/* Input Row */}
              {/* Applied Assistance Feedback Banner - Chỉ hiện gọn 1 dòng khi hộp Gợi ý đang đóng để không đẩy footer lên cao */}
              {!hint && !isLoadingHint && (turnPeekPenalty > 0 || turnTranslationPeekCount > 0 || appliedHintTier !== null) && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#FAF6EE] border border-[#DFD2B8] text-[11px] text-[var(--sumi)] shadow-2xs font-sans animate-fade-in">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {appliedHintTier !== null && (
                      <span className="font-bold text-[#6E4D1B] bg-[#EFE6D4] border border-[#DCCCB0] px-2 py-0.5 rounded-md">
                        Gợi ý Cấp {appliedHintTier}
                      </span>
                    )}
                    {turnPeekPenalty > 0 ? (
                      <span className="font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
                        Xem dịch: -{turnPeekPenalty}đ Tự chủ (Từ lần 2: -5đ/lần, tối đa -20đ)
                      </span>
                    ) : turnTranslationPeekCount > 0 ? (
                      <span className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        Xem dịch: Lần 1 miễn phí (0đ) · Lần 2+: -5đ/lần (tối đa -20đ)
                      </span>
                    ) : null}
                    <span>
                      Tự chủ tối đa: <strong>{currentTurnMaxAutonomy}/100đ</strong>
                      <span className="text-[10px] text-[var(--sumi-muted)] ml-1">
                        {isFirstHintInSession && appliedHintTier !== null ? '(Ưu đãi lần đầu)' : '(Cập nhật thời gian thực)'}
                      </span>
                    </span>
                    {appliedHintTier !== null && (
                      <span className="text-[10px] text-[var(--sumi-faint)]">(Tính theo cấp gợi ý cao nhất đã mở)</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedHintTier(null);
                      if (turnPeekPenalty === 0) setTurnTranslationPeekCount(0);
                    }}
                    className="text-[var(--sumi-muted)] hover:text-[var(--sumi)] font-bold text-xs p-0.5 cursor-pointer"
                    title="Ẩn thông báo"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Input Row or Session Completed Banner */}
              {session?.status === 'Completed' || session?.status === 'Abandoned' ? (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-3xl bg-emerald-50/90 border border-emerald-300 text-xs shadow-xs font-sans">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><CheckCircleIcon className="w-5 h-5" /></div>
                    <div>
                      <p className="font-bold text-emerald-950 text-sm">
                        Phiên luyện tập đã hoàn thành!
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        Toàn bộ lượt thoại và chỉ số năng lực đã được lưu lại an toàn. Bạn có thể xem bảng kết quả chi tiết.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigate(
                        resolveCompletedResultPath({
                          resultId: session.resultId,
                          sessionId: session.sessionId ?? session.id,
                          routeSessionId: sessionId,
                          returnUrl,
                        })
                      );
                    }}
                    className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition active:scale-95 cursor-pointer"
                  >
                    <span>Xem kết quả đánh giá</span>
                    <ArrowRightIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : isAllMissionsCompleted || session?.isNaturallyConcluded ? (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-3xl bg-gradient-to-r from-emerald-50 via-white to-teal-50/80 border-2 border-emerald-400/80 text-xs shadow-sm font-sans animate-fade-in">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                      <CheckCircleIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-extrabold text-emerald-950 text-sm">
                          Đã hoàn thành 100% mục tiêu kịch bản ({completedMissionsCount}/{totalMissionsCount})!
                        </p>
                        <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Sẵn sàng tổng kết
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        Phiên hội thoại đã hoàn tất mục tiêu. Hãy bấm <strong>Hoàn thành & Xem kết quả</strong> để lưu điểm và nhận phân tích chi tiết.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      onClick={() => void handleConfirmEnd()}
                      disabled={isEnding}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition active:scale-95 cursor-pointer"
                    >
                      <span>{isEnding ? 'Đang tổng kết...' : 'Hoàn thành & Xem kết quả'}</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : isOutOfCredits ? (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-3xl bg-rose-50/95 border border-rose-200 text-xs shadow-xs font-sans">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center shrink-0">
                      <AlertCircleIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-rose-950 text-sm">
                        {session?.hasActiveSubscription && session?.isSubscriptionQuotaExhausted
                          ? 'Đã hết hạn mức token Gói tháng và không còn xu dự phòng (0 xu)'
                          : 'Bạn chưa đủ Credit để trò chuyện với AI (0 xu)'}
                      </p>
                      <p className="text-[11px] text-rose-800 leading-relaxed mt-0.5">
                        {quotaBlockedMessage ||
                          session?.creditWarningMessage ||
                          'Mặc dù bước khởi tạo kịch bản là miễn phí, mỗi lượt trò chuyện với AI đều có tính phí. Vui lòng nạp thêm Credit hoặc đăng ký Gói hội viên để bắt đầu hội thoại.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                    <Link
                      to="/credits"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl bg-[var(--ai)] hover:bg-[var(--ai-hover)] text-white font-bold text-xs shadow-xs transition active:scale-95"
                    >
                      <span>Nạp Credit</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      to="/subscription"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl border border-rose-300 bg-white hover:bg-rose-100/60 text-rose-900 font-bold text-xs transition active:scale-95"
                    >
                      <span>Gói hội viên</span>
                    </Link>
                  </div>
                </div>
              ) : (
              <div className="space-y-2">
              {lowCreditWarningMessage && (
                <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-300/90 bg-amber-50/95 px-3.5 py-2 text-xs text-amber-950 shadow-2xs font-sans">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircleIcon className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="font-semibold leading-snug">{lowCreditWarningMessage}</span>
                  </div>
                  <Link
                    to="/credits"
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white transition active:scale-95"
                  >
                    <span>Nạp thêm</span>
                    <ArrowRightIcon className="w-3 h-3" />
                  </Link>
                </div>
              )}
              <form onSubmit={handleSendMessage} className="jx-roleplay-input-row flex items-center gap-2">
                {/* Button xin Hint (Tức thì < 5ms) */}
                <button
                  type="button"
                  onClick={() => handleGetInstantHint()}
                  disabled={isSending || isOutOfCredits || Boolean(session?.isNaturallyConcluded)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--ai)] transition hover:bg-[var(--ai-soft)] hover:border-[var(--ai)] active:scale-95 cursor-pointer shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Xin AI gợi ý 3 cấp độ (Từ khóa / Khung câu / Câu mẫu)"
                >
                  {isLoadingHint ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--ai)]/20 border-t-[var(--ai)]" />
                  ) : (
                    <span className="flex items-center gap-1.5"><LightbulbIcon className="w-3.5 h-3.5 text-[var(--ai)]" /><span>Gợi ý</span></span>
                  )}
                </button>


                {/* Button Micro thu âm (Khóa nếu đang có văn bản gõ tay hoặc bản ghi âm nháp chưa gửi) */}
                <div className="relative inline-flex shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={
                      isSending ||
                      isProcessingStt ||
                      isOutOfCredits ||
                      isVoiceDraftLocked ||
                      (!isVoiceDraftLocked && !isRecordingMic && inputText.trim().length > 0)
                    }
                    className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all shadow-2xs cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed overflow-hidden ${
                      isProcessingStt
                        ? 'border border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)] min-w-[105px]'
                        : isRecordingMic
                        ? 'border border-rose-500 bg-rose-600 text-white ring-4 ring-rose-400/25 shadow-md min-w-[96px] animate-pulse'
                        : 'border border-[var(--ai)]/30 bg-[var(--ai-soft)]/70 text-[var(--ai)] hover:bg-[var(--ai)] hover:text-white active:scale-95 min-w-[84px]'
                    }`}
                    title={
                      isVoiceDraftLocked
                        ? 'Đã có bản thu âm. Bấm Xóa bản ghi để thu âm lại hoặc bấm Gửi.'
                        : !isRecordingMic && inputText.trim().length > 0
                        ? 'Xóa văn bản đã nhập để chuyển sang thu âm bằng micro.'
                        : isProcessingStt
                        ? 'Đang nhận diện giọng nói...'
                        : isRecordingMic
                        ? 'Đang bật mic (Bấm để dừng)'
                        : isWhisperEngineOnline
                        ? 'Nói tiếng Nhật (Hỗ trợ Whisper STT)'
                        : 'Bấm để nói tiếng Nhật bằng micro'
                    }
                  >
                    {/* Thanh đếm im lặng thông minh bên trong button (cập nhật trực tiếp via DOM ref, không re-render) */}
                    {isRecordingMic && isHandsFreeMode && (
                      <span
                        ref={silenceBarRef}
                        className="absolute bottom-0 left-0 h-1 bg-white/70 transition-all duration-75 ease-linear rounded-full pointer-events-none"
                        style={{ width: '0%' }}
                      />
                    )}

                    {isProcessingStt ? (
                      <span className="flex items-center gap-1.5">
                        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-[var(--ai)]/30 border-t-[var(--ai)]" />
                        <span className="text-[11px] font-semibold whitespace-nowrap">Nhận diện...</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <svg className="w-3.5 h-3.5 shrink-0 text-current" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                        </svg>
                        <span className="whitespace-nowrap flex items-center gap-1.5">
                          <span ref={recordingTimerSpanRef}>{isRecordingMic ? '0.0s' : 'Nói'}</span>
                          {!isRecordingMic && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${isWhisperEngineOnline ? 'bg-emerald-500 shadow-xs' : 'bg-amber-400'}`}
                              title={isWhisperEngineOnline ? 'Whisper STT (Local Engine) đang hoạt động' : 'Web Speech API (Trình duyệt)'}
                            />
                          )}
                        </span>
                      </span>
                    )}
                  </button>
                </div>


                {/* Text input riêng biệt với viền tròn bao quanh (khóa sửa tay nếu đang giữ bản ghi âm voice) */}
                <div className={`jx-roleplay-message-field flex-1 flex items-center min-w-0 rounded-full border border-[var(--line-strong)] bg-white px-3.5 py-1.5 shadow-2xs transition ${
                  isRecordingMic
                    ? 'bg-rose-50/60 ring-1 ring-rose-300 border-rose-300'
                    : isVoiceDraftLocked
                    ? 'bg-emerald-50/50 border-emerald-300'
                    : 'focus-within:border-[var(--ai)] focus-within:ring-2 focus-within:ring-[var(--ai)]/15'
                }`}>
                  {isVoiceDraftLocked && (
                    <span className="shrink-0 mr-1.5 inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Bản thu âm
                    </span>
                  )}
                  <input
                    ref={inputRef}
                    type="text"
                    aria-label="Nhập câu trả lời bằng tiếng Nhật"
                    value={inputText}
                    readOnly={isVoiceDraftLocked}
                    onChange={(e) => {
                      if (isVoiceDraftLocked) return;
                      const nextValue = e.target.value;
                      inputEpochRef.current += 1;
                      inputTextRef.current = nextValue;
                      if (nextValue.trim().length > 0 && deadlockTimerRef.current) {
                        clearTimeout(deadlockTimerRef.current);
                        deadlockTimerRef.current = null;
                      }
                      invalidateVoiceRecording();
                      setInputText(nextValue);
                    }}
                    onPaste={(e) => {
                      if (isVoiceDraftLocked) {
                        e.preventDefault();
                        return;
                      }
                      inputEpochRef.current += 1;
                      invalidateVoiceRecording();
                    }}
                    onCompositionStart={() => setIsComposing(true)}
                    onCompositionEnd={() => setIsComposing(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (isComposing || (e.nativeEvent as any).isComposing) {
                          return;
                        }
                      }
                    }}
                    placeholder={isRecordingMic ? recordingPlaceholder : replyPlaceholder}
                    disabled={isSending || isOutOfCredits}
                    className={`flex-1 min-w-0 border-0 bg-transparent px-1 py-1 text-sm font-jp text-[var(--sumi)] outline-none ring-0 focus:outline-none focus:ring-0 transition ${
                      isVoiceDraftLocked ? 'cursor-default select-none text-slate-700' : ''
                    }`}
                  />

                  {/* Nút Xóa bản ghi âm / Xóa văn bản */}
                  {(isVoiceDraftLocked || (!isRecordingMic && inputText.length > 0)) && (
                    <button
                      type="button"
                      onClick={handleClearVoiceDraft}
                      className="inline-flex shrink-0 items-center justify-center rounded-full bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 px-2 py-1 text-[11px] font-bold transition cursor-pointer ml-1"
                      title={isVoiceDraftLocked ? 'Xóa bản ghi âm để nói lại hoặc chuyển sang gõ phím' : 'Xóa văn bản đã nhập'}
                    >
                      ✕
                    </button>
                  )}

                  {/* Nút nghe đọc mẫu câu học viên vừa gõ trước khi gửi (compact icon) */}
                  {inputText.trim() && (
                    <button
                      type="button"
                      onClick={() => handlePlayLearnerSample(inputText)}
                      className="inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--ai-soft)] p-1.5 text-xs font-bold text-[var(--ai)] hover:bg-[var(--paper-200)] active:scale-95 transition cursor-pointer ml-1"
                      title="Nghe phát âm chuẩn câu bạn vừa nhập trước khi gửi"
                    >
                      {isPlayingLearnerSample && playingLearnerText === inputText ? (
                        <span className="flex items-end gap-0.5 h-3">
                          <span className="w-1 bg-[var(--ai)] rounded-full animate-[pulse_0.5s_ease-in-out_infinite] h-3" />
                          <span className="w-1 bg-[var(--ai)] rounded-full animate-[pulse_0.7s_ease-in-out_infinite_0.15s] h-2" />
                          <span className="w-1 bg-[var(--ai)] rounded-full animate-[pulse_0.4s_ease-in-out_infinite_0.3s] h-3.5" />
                        </span>
                      ) : (
                        <VolumeIcon className="w-3.5 h-3.5 text-[var(--ai)]" />
                      )}
                    </button>
                  )}
                </div>

                {/* Send Button */}
                <button
                  type="submit"
                  disabled={!inputText.trim() || isSending || isOutOfCredits}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--ai)] px-4 sm:px-5 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition hover:bg-[var(--ai-hover)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer active:scale-95 tactile-press"
                >
                  {isSending ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  ) : (
                    <>
                      <span>Gửi</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </form>
              </div>
              )}


              <div className="flex items-center justify-between text-[11px] text-[var(--sumi-faint)]">
                <span>Mẹo: Bạn có thể nhấp vào câu nói của mình để xem đánh giá ngôn ngữ chi tiết.</span>
                <span className="hidden sm:inline">JLPT {session.level || session.jlptLevel}</span>
              </div>
            </div>
          </footer>
        </main>


        {/* ============================================================ */}
        {/* 3. RIGHT SIDEBAR: Linguistic Feedback Panel                 */}
        {/* ============================================================ */}
        <PracticePanel mobile={mobile} open={isRightOpen} label="Đánh giá lượt nói" onDismiss={() => setIsRightOpen(false)}>
        <aside
          className={`shrink-0 border-l border-[var(--line)] bg-[var(--paper-50)] flex flex-col z-10 overflow-hidden transition-all duration-300 ease-in-out ${
            isRightOpen
              ? 'w-72 lg:w-80 max-w-[30vw] opacity-100 shadow-sm'
              : 'w-0 border-l-0 opacity-0 pointer-events-none'
          }`}
        >
          <div className="w-72 lg:w-80 flex flex-col h-full shrink-0">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--line)] bg-white/60 backdrop-blur-xs px-4 py-3">
              <div className="flex items-center gap-2">
                                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--sumi)] font-sans">
                  Đánh giá lượt nói
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsRightOpen(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] px-2.5 py-1 text-xs font-semibold text-[var(--sumi-muted)] hover:bg-[var(--paper-100)] hover:text-[var(--ai)] hover:border-[var(--line-strong)] active:scale-95 transition"
                title="Thu gọn bảng đánh giá"
              >
                <span>Thu gọn</span>
                <span>▶</span>
              </button>
            </div>


            {/* Content body */}
            <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4">
              {selectedMessage && selectedMessage.linguisticFeedback ? (
                <>
                  {/* Selected User Sentence */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-50)] p-3 text-xs">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                      Câu của bạn:
                    </p>
                    <p className="mt-1 font-bold text-sm text-[var(--ai)] break-words">
                      "{selectedMessage.japaneseText}"
                    </p>
                    {selectedMessage.vietnameseMeaning && (
                      <p className="mt-0.5 text-[var(--sumi-faint)] break-words">{selectedMessage.vietnameseMeaning}</p>
                    )}
                  </div>


                  {/* So sánh phát âm A/B (Giọng bạn vs Mẫu bản xứ) & Chỉ số lưu loát */}
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                                                <span>So sánh phát âm (A/B)</span>
                      </span>
                      {selectedMessage.linguisticFeedback.speechDelivery?.turnFluencyScore && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          Lưu loát: {selectedMessage.linguisticFeedback.speechDelivery.turnFluencyScore}/100
                        </span>
                      )}
                    </div>


                    <div className="flex flex-col gap-2 pt-1">
                      {/* Chỉ hiển thị player của học viên nếu lượt này THỰC SỰ có bản thu âm (nói bằng Mic) */}
                      {(() => {
                        const userAudio = selectedMessage.audioUrl || selectedMessage.userAudioUrl || userAudioMapRef.current.get(selectedMessage.id);
                        if (userAudio) {
                          return (
                            <AudioWaveformPlayer
                              audioUrl={userAudio}
                              label="Giọng bạn"
                              variant="user"
                              compact
                              className="w-full"
                            />
                          );
                        }
                        return (
                          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-500">
                                                        <span className="leading-tight">Lượt này nhập phím (không ghi âm). Hãy dùng nút Mic nói để nghe lại & so sánh phát âm.</span>
                          </div>
                        );
                      })()}


                      {/* Nghe giọng phát âm mẫu chuẩn Tokyo */}
                      <AudioWaveformPlayer
                        onPlayFallback={() => handlePlayLearnerSample(selectedMessage.japaneseText)}
                        onSeekFallback={(ratio, time) => {
                          scenarioVoiceService.seekAiSpeech(
                            selectedMessage.japaneseText,
                            ratio,
                            time,
                            learnerVoiceId,
                            () => {
                              setIsPlayingLearnerSample(false);
                              setPlayingLearnerText(null);
                            },
                            speechRate,
                            () => {
                              setIsPlayingLearnerSample(true);
                            }
                          );
                        }}
                        isFallbackPlaying={isPlayingLearnerSample && playingLearnerText === selectedMessage.japaneseText}
                        fallbackDuration={Math.max(1.4, Number(((selectedMessage.japaneseText.length * 0.22) / speechRate).toFixed(1)))}
                        label="Mẫu Tokyo"
                        variant="model"
                        compact
                        className="w-full"
                      />
                    </div>


                    {/* Delivery Assessment Chips */}
                    {selectedMessage.linguisticFeedback.speechDelivery && (
                      <div className="pt-2 border-t border-indigo-100/70 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-indigo-900 font-medium">
                          {selectedMessage.linguisticFeedback.speechDelivery.isTextInput ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700">
                              Nhập bàn phím
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Nói qua micro
                            </span>
                          )}
                        </div>
                        {selectedMessage.linguisticFeedback.speechDelivery.paceAssessment && (
                          <div className="flex items-center gap-1.5 text-[11px] text-indigo-900 font-medium">
                            <SparkIcon className="w-3 h-3 text-indigo-500" />
                            <span>{selectedMessage.linguisticFeedback.speechDelivery.paceAssessment}</span>
                          </div>
                        )}
                        {selectedMessage.linguisticFeedback.speechDelivery.latencyAssessment && (
                          <div className="flex items-center gap-1.5 text-[11px] text-indigo-900 font-medium">
                                                        <span>{selectedMessage.linguisticFeedback.speechDelivery.latencyAssessment}</span>
                          </div>
                        )}
                        {typeof selectedMessage.linguisticFeedback.speechDelivery.speechConfidence === 'number' && (
                          <div className="flex items-center gap-1.5 text-[11px] text-indigo-900 font-medium">
                            <span>Độ rõ giọng nói: {Math.round(selectedMessage.linguisticFeedback.speechDelivery.speechConfidence * 100)}%</span>
                          </div>
                        )}
                        {selectedMessage.linguisticFeedback.speechDelivery.pronunciationIssues &&
                          selectedMessage.linguisticFeedback.speechDelivery.pronunciationIssues.length > 0 && (
                            <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50/90 px-2.5 py-1.5 text-[11px] text-amber-900 space-y-0.5">
                              <p className="font-bold text-[10px] uppercase tracking-wider text-amber-800">
                                Điểm cần chú ý về phát âm
                              </p>
                              {selectedMessage.linguisticFeedback.speechDelivery.pronunciationIssues.map((issue, idx) => (
                                <p key={idx} className="leading-snug">• {issue}</p>
                              ))}
                            </div>
                          )}
                        {selectedMessage.linguisticFeedback.speechDelivery.moraRate != null && (
                          <div className="flex items-center gap-2 text-[11px] text-indigo-900 font-medium">
                            <span>Nhịp điệu:</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              selectedMessage.linguisticFeedback.speechDelivery.moraRate < 3.8
                                ? "bg-sky-100 text-sky-800"
                                : selectedMessage.linguisticFeedback.speechDelivery.moraRate <= 7.0
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-purple-100 text-purple-800"
                            }`}>
                              <span className="h-1.5 w-1.5 rounded-full bg-current" />
                              {selectedMessage.linguisticFeedback.speechDelivery.moraRate < 3.8
                                ? "Chậm"
                                : selectedMessage.linguisticFeedback.speechDelivery.moraRate <= 7.0
                                ? "Vừa phải"
                                : "Nhanh"}
                            </span>
                          </div>
                        )}
                        {selectedMessage.linguisticFeedback.speechDelivery.turnAutonomyScore != null && (
                          <div className="mt-1 pt-1.5 border-t border-indigo-100/60 flex flex-col gap-0.5">
                            <div className="flex items-center justify-between text-[11px] font-bold">
                              <span className="flex items-center gap-1 text-slate-700">
                                                                <span>Độ tự chủ lượt này:</span>
                              </span>
                              <span className={selectedMessage.linguisticFeedback.speechDelivery.turnAutonomyScore >= 95 ? 'text-emerald-700' : 'text-amber-700'}>
                                {selectedMessage.linguisticFeedback.speechDelivery.turnAutonomyScore}/100
                              </span>
                            </div>
                            {selectedMessage.linguisticFeedback.speechDelivery.autonomyAssessment && (
                              <span className="text-[10px] text-slate-500 italic">
                                {selectedMessage.linguisticFeedback.speechDelivery.autonomyAssessment}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>


                  {/* Tóm tắt ngắn gọn trạng thái lượt nói (giữ tối giản trong lúc luyện, chi tiết ngữ pháp xem tại Kết quả phiên per #155) */}
                  {selectedMessage.linguisticFeedback.summary && (
                    <div
                      className={`rounded-xl border p-3 text-xs shadow-2xs ${
                        getFeedbackStatus(selectedMessage.linguisticFeedback) === 'error'
                          ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                          : getFeedbackStatus(selectedMessage.linguisticFeedback) === 'warning'
                          ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                          : 'border-[var(--line)] bg-white text-[var(--sumi)]'
                      }`}
                    >
                      <span className="font-bold leading-relaxed block">
                        {selectedMessage.linguisticFeedback.summary}
                      </span>
                    </div>
                  )}

                  {/* Natural Alternative (Chỉ hiển thị khi khác với câu của người học; chỉ khen bản xứ khi status === 'good') */}
                  {selectedMessage.linguisticFeedback.naturalAlternative &&
                   selectedMessage.linguisticFeedback.naturalAlternative.replace(/[\s。、！？.!?]/g, '') !==
                     (selectedMessage.japaneseText || '').replace(/[\s。、！？.!?]/g, '') ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                        <span>Cách diễn đạt tự nhiên hơn</span>
                      </div>
                      <p className="mt-1.5 font-bold text-sm text-[var(--sumi)] break-words font-jp">
                        {selectedMessage.linguisticFeedback.naturalAlternative.replace(/ごちそうさました/g, 'ごちそうさまでした')}
                      </p>
                    </div>
                  ) : getFeedbackStatus(selectedMessage.linguisticFeedback) === 'good' ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-xs text-emerald-900 font-semibold flex items-center gap-2">
                      <CheckCircleIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Câu nói của bạn đã tự nhiên như người bản xứ!</span>
                    </div>
                  ) : null}

                  {/* Flow-Preserving Subtext (#155 Q1 In-turn Minimalism) */}
                  <div className="rounded-xl border border-dashed border-[var(--line)] p-2.5 text-center bg-white/60 text-[11px] text-[var(--sumi-faint)] leading-relaxed shadow-2xs">
                    Chi tiết phân tích ngữ pháp, trợ từ &amp; từ vựng được lưu giữ đầy đủ tại trang <strong className="text-[var(--ai)]">Kết quả phiên</strong>.
                  </div>


                  {/* Hành động thiết thực: Nghe phát âm & Sao chép câu bản xứ */}
                  <div className="pt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const textToPlay = stripRubyToPlainJapanese(
                          selectedMessage.linguisticFeedback?.naturalAlternative ||
                          selectedMessage.japaneseText
                        );
                        setIsPlayingAlternativeAudio(true);
                        void scenarioVoiceService.playAiSpeech(
                          textToPlay,
                          selectedVoiceId,
                          () => setIsPlayingAlternativeAudio(false),
                          speechRate
                        );
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition shadow-2xs ${
                        isPlayingAlternativeAudio
                          ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)]'
                          : 'border-[var(--line)] bg-white text-[var(--sumi-muted)] hover:border-[var(--ai)] hover:text-[var(--ai)]'
                      }`}
                      title="Nghe giọng AI đọc câu gợi ý chuẩn bản xứ này"
                    >
                                            <span>{isPlayingAlternativeAudio ? 'Đang đọc...' : 'Nghe câu mẫu'}</span>
                    </button>


                    <button
                      type="button"
                      onClick={() => {
                        const textToCopy =
                          selectedMessage.linguisticFeedback?.naturalAlternative ||
                          selectedMessage.japaneseText;
                        void navigator.clipboard.writeText(textToCopy);
                        setCopiedFeedbackText(true);
                        setToastMessage('Đã sao chép câu mẫu vào bộ nhớ tạm!');
                        setTimeout(() => {
                          setCopiedFeedbackText(false);
                          setToastMessage(null);
                        }, 2500);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold shadow-2xs transition ${
                        copiedFeedbackText
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[var(--ai)] text-white hover:bg-[var(--ai-hover)]'
                      }`}
                      title="Sao chép câu bản xứ vào clipboard để ghi chú hoặc tra từ điển"
                    >
                      <span>{copiedFeedbackText ? '✓' : ''}</span>
                      <span>{copiedFeedbackText ? 'Đã sao chép' : 'Chép câu mẫu'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[var(--sumi-faint)] py-12">
                                    <p className="font-semibold text-[var(--sumi)]">Chưa chọn lượt nói</p>
                  <p className="mt-1 max-w-[220px]">
                    Nhấp vào một câu nói bất kỳ của bạn trong dòng chat để xem đánh giá ngôn ngữ chi tiết.
                  </p>
                </div>
              )}
            </div>
          </div>
        </aside>
        </PracticePanel>
      </div>


      {/* ============================================================ */}
      {/* 4. MODAL XÁC NHẬN KẾT THÚC PHIÊN                             */}
      {/* ============================================================ */}
      {showEndModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-3xl bg-[var(--paper-50)] border border-[var(--line)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-xs ${
                  isAllMissionsCompleted
                    ? 'bg-emerald-100 text-emerald-600'
                    : 'bg-amber-100 text-amber-600'
                }`}
              >
                {isAllMissionsCompleted ? (
                  <CheckCircleIcon className="w-5 h-5 text-emerald-600" />
                ) : (
                  <AlertCircleIcon className="w-5 h-5 text-amber-600" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--sumi)] font-sans">
                  {isAllMissionsCompleted ? 'Hoàn thành phiên luyện tập' : 'Kết thúc phiên sớm?'}
                </h3>
                <p className="text-xs text-[var(--sumi-faint)]">
                  Kịch bản: {session.scenarioTitle} (JLPT {session.level || session.jlptLevel})
                </p>
              </div>
            </div>


            <div className="rounded-2xl bg-white p-3.5 text-xs space-y-1.5 border border-[var(--line)] shadow-2xs">
              <div className="flex justify-between">
                <span className="text-[var(--sumi-faint)]">Tiến độ nhiệm vụ:</span>
                <span className="font-bold text-[var(--ai)]">
                  {completedMissionsCount} / {totalMissionsCount} hoàn thành
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--sumi-faint)]">Số lượt hội thoại:</span>
                <span className="font-medium text-[var(--sumi)]">{session.messages.length} lượt</span>
              </div>
              {session.isNaturallyConcluded ? (
                <p className="mt-2 text-emerald-700 font-semibold text-[11px]">
                  Cuộc hội thoại đã kết thúc trọn vẹn và tự nhiên (+Điểm ấn tượng)!
                </p>
              ) : isAllMissionsCompleted ? (
                <p className="mt-2 text-emerald-700 font-semibold text-[11px]">
                  Bạn đã hoàn thành 100% nhiệm vụ! Có thể nói lời chào tạm biệt để cộng thêm điểm ấn tượng hoặc hoàn thành ngay.
                </p>
              ) : null}
            </div>


            <p className="text-xs text-[var(--sumi-muted)] leading-relaxed">
              {isAllMissionsCompleted
                ? 'Bạn đã hoàn thành đầy đủ các nhiệm vụ của kịch bản. Bấm "Xác nhận kết thúc" để lưu kết quả và xem đánh giá tổng kết.'
                : isAdmin
                ? 'Nếu bạn kết thúc sớm, phiên kiểm thử kịch bản sẽ dừng lại tại đây và chuyển sang trang kết quả đánh giá.'
                : 'Nếu bạn kết thúc sớm khi chưa hoàn thành hết nhiệm vụ, phiên luyện tập sẽ dừng lại tại đây và credit đã trừ sẽ không được hoàn trả.'}
            </p>


            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowEndModal(false)}
                disabled={isEnding}
                className="rounded-2xl border border-[var(--line)] bg-white px-4 py-2 text-xs font-semibold text-[var(--sumi-muted)] hover:bg-[var(--paper-100)] active:scale-95 transition"
              >
                Tiếp tục nói chuyện
              </button>
              <button
                type="button"
                onClick={handleConfirmEnd}
                disabled={isEnding}
                className={`rounded-2xl px-5 py-2 text-xs font-bold text-white transition active:scale-95 ${
                  isAllMissionsCompleted
                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-sm'
                    : 'bg-red-600 hover:bg-red-700 shadow-sm'
                }`}
              >
                {isEnding ? 'Đang kết thúc...' : 'Xác nhận kết thúc'}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ============================================================ */}
      {/* 5. MODAL XÁC NHẬN TẠM DỪNG VÀ RỜI PHÒNG                      */}
      {/* ============================================================ */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-3xl bg-[var(--paper-50)] border border-[var(--line)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl text-xl bg-[var(--ai-soft)] text-[var(--ai)] shadow-xs">
                <svg className="w-5 h-5 text-[var(--ai)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="6" y="4" width="4" height="16" />
                  <rect x="14" y="4" width="4" height="16" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--sumi)] font-sans">Tạm dừng phiên luyện tập?</h3>
                <p className="text-xs text-[var(--sumi-faint)]">
                  Kịch bản: {session?.scenarioTitle} (JLPT {session?.level || session?.jlptLevel})
                </p>
              </div>
            </div>


            <div className="rounded-2xl bg-white p-3.5 text-xs space-y-1.5 border border-[var(--line)] shadow-2xs">
              <div className="flex justify-between">
                <span className="text-[var(--sumi-faint)]">Tiến độ hiện tại:</span>
                <span className="font-bold text-[var(--ai)]">
                  {completedMissionsCount} / {totalMissionsCount} nhiệm vụ đã xong
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--sumi-faint)]">Số lượt đã nói:</span>
                <span className="font-medium text-[var(--sumi)]">{session?.messages.length ?? 0} lượt</span>
              </div>
            </div>


            <p className="text-xs text-[var(--sumi-muted)] leading-relaxed">
              Tiến độ bài học và toàn bộ hội thoại của bạn đã được <strong>tự động lưu</strong>. Bạn có thể quay lại tiếp tục luyện tập bất cứ lúc nào từ trang kịch bản mà không bị mất dữ liệu.
            </p>


            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="rounded-2xl border border-[var(--line)] bg-white px-4 py-2 text-xs font-semibold text-[var(--sumi-muted)] hover:bg-[var(--paper-100)] active:scale-95 transition"
              >
                Ở lại luyện tiếp
              </button>
              <button
                type="button"
                onClick={handleConfirmLeave}
                className="rounded-2xl bg-[var(--ai)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--ai-hover)] shadow-sm active:scale-95 transition"
              >
                Tạm dừng & Rời phòng
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ============================================================ */}
      {/* 6. MODAL CÀI ĐẶT GIỌNG ĐỌC AI                               */}
      {/* ============================================================ */}
      <AiVoiceSettingsModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        selectedVoiceId={selectedVoiceId}
        recommendedVoiceId={session?.recommendedAiVoiceId}
        availableVoices={availableVoices}
        onSave={(newVoiceId) => {
          setSelectedVoiceId(newVoiceId);
          localStorage.setItem('jcap_voicevox_selected_id', newVoiceId.toString());
          setIsVoiceModalOpen(false);
          setToastMessage('Đã cập nhật giọng đọc AI thành công!');
          setTimeout(() => setToastMessage(null), 3000);
        }}
      />


      {/* ============================================================ */}
      {/* 7. LOADING OVERLAY KHI HOÀN TẤT PHIÊN ĐÀM THOẠI             */}
      {/* Loading Overlay khi đang hoàn tất phiên & tổng hợp kết quả */}
      {isEnding && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-sm text-white select-none animate-fadeIn">
          <div className="w-14 h-14 rounded-full border-4 border-white/20 border-t-white animate-spin mb-4 shadow-xl" />
          <h3 className="text-base font-bold font-sans">Đang hoàn tất phiên luyện tập...</h3>
          <p className="text-xs text-white/80 mt-1 font-sans">Hệ thống đang tổng hợp điểm số và phân tích năng lực Kaiwa của bạn</p>
        </div>
      )}

      {/* ============================================================ */}
      {/* Game-like Floating Score Deduction Pill */}
      {floatingDeduction && (
        <div
          key={floatingDeduction.id}
          className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-[100] px-4 py-1.5 rounded-full bg-rose-600/95 text-white font-extrabold text-xs shadow-lg animate-float-deduct flex items-center gap-1.5 border border-rose-300 select-none"
        >
          <SparkIcon className="w-3 h-3" />
          <span>{floatingDeduction.text}</span>
        </div>
      )}

      {/* Hanabi Sparkle Particle Burst on Perfect Turn / High Combo */}
      <HanabiSparkleBurst
        active={showSparkleBurst}
        text={sparkleText}
        onComplete={() => setShowSparkleBurst(false)}
      />
    </div>
  );
};

export const RoleplayPracticeView: React.FC = () => (
  <ErrorBoundary fallbackTitle="Khôi phục phòng luyện tập">
    <RoleplayPracticeViewInternal />
  </ErrorBoundary>
);
