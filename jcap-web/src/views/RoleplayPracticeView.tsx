import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import { Icon, JlptBadge, SegmentedControl, Switch, type Jlpt } from '../components/jcap';
import { useTheme } from '../contexts/ThemeContext';
import '../components/roleplay/room/room.css';
import { RoomAvatar } from '../components/roleplay/room/RoomAvatar';
import { RoomToast, type RoomToastData } from '../components/roleplay/room/RoomToast';
import { AiLine, MyLine, Presence, type PresenceState } from '../components/roleplay/room/ChatMessages';
import { NotesPage, verdictOf, type MissionItem, type NotesTab } from '../components/roleplay/room/NotesPage';
import { RoomHintCard, type HintTier } from '../components/roleplay/room/RoomHintCard';
import { EndSessionModal, FinishingOverlay, PauseModal, VoiceModal, regionLabelOf, voiceNameOf } from '../components/roleplay/room/RoomModals';
import { RoomErrorBoundary, RoomLoadError, RoomLoading, roomRootProps } from '../components/roleplay/room/RoomStates';
import { usePracticeViewport } from '../hooks/usePracticeViewport';
import { useRoleplaySessionSync } from '../hooks/useRoleplaySessionSync';
import { roleplayService } from '../services/roleplayService';
import { roleplayResultService } from '../services/roleplayResultService';
import { scenarioVoiceService } from '../services/scenarioVoiceService';
import { flashcardService } from '../services/flashcardService';
import { creditService } from '../services/creditService';
import type { UserQuota } from '../types/credit';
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
import type { AvatarState, MouthViseme } from '../components/roleplay/LivingAvatar';
import { sanitizeDisplayJapanese, containsJapanese, extractJapaneseKeywords, deriveJapaneseCloze, isWhisperHallucination, cleanFuriganaHtml, cleanPedagogicMeaning, generateClientFuriganaHtml, alignFuriganaWithOriginal, stripRubyToPlainJapanese } from '../utils/japaneseSanitizer';
import { getPracticePrefs, setPracticePref } from '../utils/practicePrefs';
import {
  getScenarioThemePalette,
  getFeedbackStatus,
  buildDynamicStageProps,
} from '../utils/roleplayPracticeHelpers';
import { ukiyoSound, detectScenarioTheme, type AmbientTheme } from '../utils/ukiyoSoundEngine';
import { useAuth } from '../contexts/AuthContext';
import type {
  RoleplaySessionDetailsDto,
  RoleplayMessageDto,
  RoleplayMissionDto,
  RoleplayHintDto,
  LinguisticFeedbackDto,
} from '../types/roleplay';


import { countJapaneseMora } from '../utils/moraPhonetics';
export { countJapaneseMora };

const RoleplayPracticeViewInternal: React.FC = () => {
  const { mobile, room } = usePracticeViewport();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { themeFor } = useTheme();
  const roomTheme = themeFor('room');
  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const { sessionId: rawSessionId } = useParams<{ sessionId: string }>();
  const sessionId = Number(rawSessionId);


  // Dữ liệu chính của session
  const [session, setSession] = useState<RoleplaySessionDetailsDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorNotFound, setLoadErrorNotFound] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Bảng màu bối cảnh Nhật Bản truyền thống (Nippon Colors - 3% nhẹ nhàng theo chủ đề)
  const scenarioTheme = useMemo(
    () => getScenarioThemePalette(session?.scenarioCode, session?.scenarioTitle, session?.sceneType),
    [session?.scenarioCode, session?.scenarioTitle, session?.sceneType]
  );


  // Toggles hiển thị
  const [showTranslation, setShowTranslation] = useState(() => getPracticePrefs().translation);
  const [showFurigana, setShowFurigana] = useState(() => getPracticePrefs().furigana);
  // Furigana bật/tắt chung cho cả cuộc hội thoại (nút 「ふ」 ở cụm công cụ đầu trang), lưu vào tuỳ chọn luyện tập
  const toggleFurigana = useCallback(() => {
    setShowFurigana((prev) => {
      setPracticePref('furigana', !prev);
      return !prev;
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
    allowAutoUseExtraCredits: session?.allowAutoUseExtraCredits,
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
  const [micError, setMicError] = useState<'denied' | 'no-device' | 'unsupported' | 'network' | null>(null);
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
        const whole = Math.floor(elapsedSec);
        const formatted = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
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
      session?.status === 'Completed' || session?.status === 'Abandoned' ||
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
  // Thứ tự ưu tiên: Giọng đổi tay riêng phiên -> Giọng tự gán theo Persona -> Setting chung (fallback 2)
  const [selectedVoiceId, setSelectedVoiceId] = useState<number>(() => scenarioVoiceService.getSelectedVoiceId());
  const selectedVoiceIdRef = useRef<number>(selectedVoiceId);
  const manualVoiceOverrideRef = useRef<number | null>(null);
  useEffect(() => {
    selectedVoiceIdRef.current = selectedVoiceId;
  }, [selectedVoiceId]);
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
        setIsCreditPopoverOpen(false);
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

  // Popover Hạn mức & Credit (góc trên bên phải phòng hội thoại)
  const [isCreditPopoverOpen, setIsCreditPopoverOpen] = useState(false);
  const creditPopoverRef = useRef<HTMLDivElement>(null);
  const [roomQuota, setRoomQuota] = useState<UserQuota | null>(null);
  const [isUpdatingAutoUseInRoom, setIsUpdatingAutoUseInRoom] = useState(false);
  const [leaveModalMode, setLeaveModalMode] = useState<'scenarios' | 'credits'>('scenarios');
  const [leaveModalReason, setLeaveModalReason] = useState<string | null>(null);

  const loadRoomQuota = useCallback(async () => {
    if (isAdmin) return;
    try {
      const res = await creditService.getQuota();
      if (res.success && res.data) {
        setRoomQuota(res.data);
      }
    } catch {
      // bỏ qua lỗi mạng tạm thời
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadRoomQuota();
  }, [loadRoomQuota, session?.messages?.length]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setIsSettingsOpen(false);
      }
      if (creditPopoverRef.current && !creditPopoverRef.current.contains(e.target as Node)) {
        setIsCreditPopoverOpen(false);
      }
    };
    if (isSettingsOpen || isCreditPopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isSettingsOpen, isCreditPopoverOpen]);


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

  // Thông báo nổi có kiểu (HANDOFF 9o): tự đóng sau 3s, lỗi giữ đến khi đóng
  const [toast, setToast] = useState<RoomToastData | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((t: Omit<RoomToastData, 'id'>) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ ...t, id: Date.now() });
    toastTimerRef.current = t.tone === 'danger' ? null : setTimeout(() => setToast(null), 3000);
  }, []);
  const closeToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);
  // Các thông báo chữ cũ: hiện dạng info; gọi với null không làm gì (toast tự đóng)
  const setToastMessage = useCallback((msg: string | null) => {
    if (msg) showToast({ tone: 'info', title: msg });
  }, [showToast]);

  // Chip trừ điểm Tự chủ hiện ngay trên nút vừa bấm (~1.6s), không hiện khi miễn phí
  const [floatingDeduction, setFloatingDeduction] = useState<{ text: string; id: number; anchor: string } | null>(null);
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
  const notifyDeduction = useCallback((penalty: number, _label: string, anchor = 'hint') => {
    maxDeductedPenaltyInTurnRef.current = Math.max(maxDeductedPenaltyInTurnRef.current, penalty);
    if (penalty <= 0) return;
    const id = Date.now();
    setFloatingDeduction({ text: `-${penalty}đ Tự chủ`, id, anchor });
    setTimeout(() => {
      setFloatingDeduction((prev) => (prev?.id === id ? null : prev));
    }, 1600);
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
        notifyDeduction(0, 'Xem dịch câu AI: Miễn phí lần đầu trong phiên (0đ Tự chủ)', `vi-${messageId}`);
      } else {
        setTurnPeekPenalty((prevPenalty) => {
          const newPenalty = Math.min(20, prevPenalty + 5);
          notifyDeduction(newPenalty - prevPenalty, `Xem dịch câu AI: -${newPenalty}đ Tự chủ cho lượt nói này`, `vi-${messageId}`);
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
  const [endError, setEndError] = useState(false);
  const [missionMarkers, setMissionMarkers] = useState<Record<number, string[]>>({});
  const [notesTab, setNotesTab] = useState<NotesTab>('notes');
  const [mobilePage, setMobilePage] = useState<'chat' | 'notes'>('chat');
  const [showEndModal, setShowEndModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [isEnding, setIsEnding] = useState(false);


  // Flashcard Bookmark Integration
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
      showToast({
        tone: 'danger',
        title: 'Không lưu được vào Flashcard',
        sub: 'Kiểm tra kết nối rồi thử lại.',
        actionLabel: 'Thử lại',
        onAction: () => {
          closeToast();
          void handleToggleBookmark(type, item);
        },
      });
    } else {
      const isSaved = res.data?.isBookmarked ?? !isBookmarked;
      if (isSaved) {
        showToast({
          tone: 'success',
          title: `Đã lưu 「${item.text}」 vào Flashcard`,
          sub: 'Ôn lại trong mục Thẻ đã lưu.',
          actionLabel: 'Xem ngay',
          onAction: () => navigate('/flashcards/bookmarks?level=All&type=All'),
        });
      } else {
        showToast({ tone: 'success', title: `Đã bỏ lưu 「${item.text}」 khỏi Flashcard`, sub: 'Bấm Lưu để thêm lại bất cứ lúc nào.' });
      }
    }
    void itemLabel;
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
  const [sttNotice, setSttNotice] = useState<'unclear' | 'noise' | null>(null);
  const [reflexCountdown, setReflexCountdown] = useState<number | null>(null);

  const triggerFloatingDeduction = useCallback((tier: number, anchor = 'hint') => {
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

    notifyDeduction(penalty, label, anchor);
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
  const lastSpeechActivityAtRef = useRef<number>(0);
  const isVadSpeakingRef = useRef<boolean>(false);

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

  // Dừng thu âm micro ngay lập tức và hủy mọi sự kiện STT nền
  const stopSpeechRecognition = async (
    options?: boolean | { forImmediateSend?: boolean; discardAudio?: boolean }
  ) => {
    const forImmediateSend = typeof options === 'boolean' ? options : Boolean(options?.forImmediateSend);
    const discardAudio = typeof options === 'object' && options !== null ? Boolean(options.discardAudio) : false;

    recordingEpochRef.current += 1;
    isRecordingMicRef.current = false;
    isVadSpeakingRef.current = false;
    setIsRecordingMic(false);
    scenarioVoiceService.stopRmsVad();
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
            setSttNotice('unclear');
            setTimeout(() => setSttNotice(null), 4500);
          }
        }
      }
    } catch (err) {
      console.warn('[Scenario STT] Lỗi xử lý Whisper:', err);
    } finally {
      setIsProcessingStt(false);
    }
  };


  // Nhận diện giọng đọc hiệu lực cho AI:
  // Ưu tiên: Đổi tay trong phòng (riêng phiên) -> Multi-role theo prefix -> Tự gán theo Persona -> Setting chung (fallback)
  const getEffectiveAiVoiceId = (): number => {
    if (manualVoiceOverrideRef.current !== null && manualVoiceOverrideRef.current >= 0) {
      return manualVoiceOverrideRef.current;
    }
    if (typeof session?.recommendedAiVoiceId === 'number' && session.recommendedAiVoiceId > 0) {
      return session.recommendedAiVoiceId;
    }
    return selectedVoiceIdRef.current ?? selectedVoiceId;
  };

  // Nhận diện giọng đọc theo vai khi kịch bản có nhiều nhân vật (Multi-role Voice Mapping)
  const getSpeakerVoiceId = (messageText: string): number => {
    if (manualVoiceOverrideRef.current !== null && manualVoiceOverrideRef.current >= 0) {
      return manualVoiceOverrideRef.current;
    }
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
    return getEffectiveAiVoiceId();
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
      // Dừng giọng AI giữa chừng thì onEnd không chạy: Rảnh tay tự mở micro ở đây
      scheduleHandsFreeListen(300);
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
            scheduleHandsFreeListen(450);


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
                const voiceId = getEffectiveAiVoiceId();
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
        setLoadErrorNotFound(true);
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
          allowAutoUseExtraCredits: res.data.allowAutoUseExtraCredits,
          isSubscriptionQuotaExhausted: res.data.isSubscriptionQuotaExhausted,
          remainingSubscriptionQuota: res.data.remainingSubscriptionQuota,
          creditBalance: res.data.creditBalance ?? user?.creditBalance,
          isQuotaBlocked: false,
        });
        if (!initialAllowed && res.data.status !== 'Completed') {
          const msg =
            res.data.creditWarningMessage ||
            'Bạn chưa có đủ Credit (cần tối thiểu 5 xu). Vui lòng nạp thêm Credit hoặc đăng ký Gói tháng để bắt đầu hội thoại.';
          setQuotaBlockedMessage(msg);
        } else {
          const initWarn = resolveRoleplayCreditWarning({
            isAdmin,
            hasActiveSubscription: res.data.hasActiveSubscription,
            allowAutoUseExtraCredits: res.data.allowAutoUseExtraCredits,
            isSubscriptionQuotaExhausted: res.data.isSubscriptionQuotaExhausted,
            remainingSubscriptionQuota: res.data.remainingSubscriptionQuota,
            creditBalance: res.data.creditBalance ?? user?.creditBalance,
            serverWarningMessage: res.data.creditWarningMessage,
          });
          void initWarn;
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


        // Thứ tự ưu tiên giọng đọc: Đổi tay riêng phiên (localStorage theo sessionId) -> Persona kịch bản -> Setting chung
        const sessionOverride = scenarioVoiceService.getSessionVoiceOverride(res.data.sessionId);
        let initialAiVoiceId = scenarioVoiceService.getSelectedVoiceId();
        if (sessionOverride !== null) {
          manualVoiceOverrideRef.current = sessionOverride;
          initialAiVoiceId = sessionOverride;
        } else if (res.data.recommendedAiVoiceId && res.data.recommendedAiVoiceId > 0) {
          manualVoiceOverrideRef.current = null;
          initialAiVoiceId = res.data.recommendedAiVoiceId;
        } else {
          manualVoiceOverrideRef.current = null;
        }
        selectedVoiceIdRef.current = initialAiVoiceId;
        setSelectedVoiceId(initialAiVoiceId);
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
          void scenarioVoiceService.prefetchAudio(openingAiMsg.japaneseText, initialAiVoiceId);
        }
        if (
          !hasPlayedOpeningRef.current &&
          autoPlayAudioRef.current &&
          hasNoUserMessages &&
          openingAiMsg?.japaneseText
        ) {
          hasPlayedOpeningRef.current = true;
          handlePlayMessageAudio(openingAiMsg.id, openingAiMsg.japaneseText, undefined, undefined, initialAiVoiceId, adaptiveRate);
        } else if (
          isHandsFreeModeRef.current &&
          res.data.status !== 'Completed' &&
          !res.data.isNaturallyConcluded &&
          res.data.messages[res.data.messages.length - 1]?.sender === 'Ai'
        ) {
          // Vào lại phiên đang dở (câu mở đầu không phát lại): Rảnh tay vẫn mở micro chờ câu trả lời
          scheduleHandsFreeListen(800);
        }
      } else {
        setLoadError(res.message || 'Không thể tải dữ liệu phiên luyện tập.');
        // Dịch vụ không trả mã HTTP: máy chủ báo lỗi tra phiên bằng 404 kèm lời nhắn,
        // còn lỗi mạng hoặc lỗi 5xx có lời nhắn mặc định riêng của dịch vụ.
        const msg = res.message || '';
        const isConnectionError = !msg || msg.startsWith('Không thể kết nối') || /\(5\d\d\)/.test(msg);
        setLoadErrorNotFound(!isConnectionError);
      }


      setIsLoading(false);
    };


    void fetchSession();


    return () => {
      isMounted = false;
      ukiyoSound.stopAmbientSound();
    };
  }, [sessionId, reloadKey]);

  useRoleplaySessionSync(
    sessionId,
    session?.revision,
    !isLoading && !isSending && !isEnding && session?.status === 'Active' &&
      (session.sessionId ?? session.id) === sessionId,
    (updated) => {
      if (isSendingRef.current || isEnding || !session || (updated.sessionId ?? updated.id) !== sessionId) return;

      // Keep local audio and formatting for messages already rendered on this device.
      const localMessages = new Map(session.messages.map(message => [message.id, message]));
      const latestFeedback = [...updated.messages].reverse().find(message =>
        message.sender === 'User' && message.linguisticFeedback && !localMessages.has(message.id));
      setSession({ ...updated, messages: updated.messages.length
        ? updated.messages.map(message => localMessages.get(message.id) ?? message)
        : session.messages });
      if (latestFeedback) setSelectedMessageId(latestFeedback.id);

      if (!isAdmin && typeof updated.creditBalance === 'number' && updated.creditBalance !== session.creditBalance) {
        creditService.updateLocalCreditBalance(updated.creditBalance);
      }
      if (canSendRoleplayTurn({ ...updated, isAdmin, isQuotaBlocked: false })) {
        setIsQuotaBlocked(false);
        setQuotaBlockedMessage(null);
      }
      if (updated.status !== 'Active') {
        sessionConcludedRef.current = true;
        setShowEndModal(false);
        if (isRecordingMicRef.current) void stopSpeechRecognition({ discardAudio: true });
      }
    },
  );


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
          const voiceId = manualVoiceOverrideRef.current ?? session?.recommendedAiVoiceId ?? selectedVoiceIdRef.current;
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
    return buildDynamicStageProps(session, activeMission, theme);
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
    if (!trimmed || isSendingRef.current || isSending || session?.status !== 'Active') return;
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
            allowAutoUseExtraCredits: turn.allowAutoUseExtraCredits ?? session?.allowAutoUseExtraCredits,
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
              allowAutoUseExtraCredits: turn.allowAutoUseExtraCredits ?? session?.allowAutoUseExtraCredits,
              isSubscriptionQuotaExhausted: turn.isSubscriptionQuotaExhausted ?? session?.isSubscriptionQuotaExhausted,
              remainingSubscriptionQuota:
                turn.remainingSubscriptionQuota !== undefined
                  ? turn.remainingSubscriptionQuota
                  : session?.remainingSubscriptionQuota,
              creditBalance: turn.creditBalance,
              serverWarningMessage: turn.creditWarningMessage,
            });
            void postTurnWarn;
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
            allowAutoUseExtraCredits: turn.allowAutoUseExtraCredits ?? prev.allowAutoUseExtraCredits,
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
            if (turn.aiMessage?.id && completedNames.length > 0) {
              const markerId = turn.aiMessage.id;
              setMissionMarkers((prev) => ({ ...prev, [markerId]: completedNames }));
            }
          }

          // Không tự động bung pop-up Eki-Stamp khi nói xong câu thoại cuối;
          // Học viên vẫn có thể tự do đọc lại transcript, nghe lại audio và chỉ mở bảng pop-up khi tự bấm nút 'Hoàn thành phiên'
          if (turn.allMissionsCompleted && !turn.isNaturallyConcluded) {
            showToast({
              tone: 'info',
              title: 'Bạn đã hoàn thành toàn bộ nhiệm vụ',
              sub: 'Bấm Hoàn thành phiên để lưu kết quả và xem đánh giá.',
              actionLabel: 'Hoàn thành phiên',
              onAction: () => {
                closeToast();
                setShowEndModal(true);
              },
            });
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
        } else {
          // Tắt tự động phát giọng AI thì không có onEnd: Rảnh tay mở micro ngay sau khi hiện câu AI
          scheduleHandsFreeListen(600);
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
        showToast({ tone: 'danger', title: 'Chưa gửi được câu trả lời', sub: res.message || 'Câu vẫn nằm trong ô nhập. Kiểm tra kết nối rồi bấm Gửi lại.' });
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
    isVadSpeakingRef.current = false;
    setIsRecordingMic(false);
    scenarioVoiceService.stopRmsVad();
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
        setSttNotice('noise');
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
        setSttNotice('unclear');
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
    triggerFloatingDeduction(1, 'hint');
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
      showToast({ tone: 'danger', title: 'Không lấy được gợi ý lúc này', sub: 'Chưa trừ điểm Tự chủ. Kiểm tra kết nối rồi thử lại.' });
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
    if (session?.status !== 'Active' || isEnding) return;
    setIsEnding(true);
    setEndError(false);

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
      console.warn('[Roleplay] Không lưu được kết quả phiên:', res.message);
      setShowEndModal(false);
      setEndError(true);
      setIsEnding(false);
    }
  };


  const openLeaveToScenarios = () => {
    setIsCreditPopoverOpen(false);
    setLeaveModalMode('scenarios');
    setLeaveModalReason(null);
    setShowLeaveModal(true);
  };

  const openLeaveToCredits = (reason?: string) => {
    setIsCreditPopoverOpen(false);
    setLeaveModalMode('credits');
    setLeaveModalReason(
      reason ||
        'Tiến độ và hội thoại đã được tự động lưu. Bạn có muốn tạm dừng phiên luyện tập để sang trang mua gói / nạp thêm Credit không?',
    );
    setShowLeaveModal(true);
  };

  // 6. Tạm dừng và rời phòng (giữ nguyên trạng thái Active, không hoàn tất phiên)
  const handleConfirmLeave = () => {
    setShowLeaveModal(false);
    if (leaveModalMode === 'credits') {
      navigate('/credits');
      return;
    }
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
      showToast({ tone: 'danger', title: 'Không bắt đầu lại được phiên', sub: res.message || 'Kiểm tra kết nối rồi thử lại.' });
      setIsLoading(false);
    }
  };


  // 7. Voice Handlers (Scenario Voice Integration)


  /**
   * Rảnh tay: hẹn mở micro sau delayMs. Mọi chỗ tự mở micro đều đi qua đây để cùng một bộ điều kiện:
   * đang bật Rảnh tay, phiên chưa xong, không gửi, còn Credit, micro chưa bật, AI không nói, ô nhập đang trống.
   */
  const scheduleHandsFreeListen = (delayMs = 450) => {
    if (!isHandsFreeModeRef.current) return;
    if (handsFreeAutoListenTimeoutRef.current) clearTimeout(handsFreeAutoListenTimeoutRef.current);
    handsFreeAutoListenTimeoutRef.current = setTimeout(() => {
      handsFreeAutoListenTimeoutRef.current = null;
      if (!isHandsFreeModeRef.current || sessionConcludedRef.current || isSendingRef.current || isOutOfCreditsRef.current) return;
      if (isRecordingMicRef.current || isPlayingAiSpeechRef.current) return;
      if (inputTextRef.current.trim()) return;
      startSpeechRecognition();
    }, delayMs);
  };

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
        lastSpeechActivityAtRef.current = Date.now();
        if (!micStartedAtRef.current) {
          micStartedAtRef.current = Date.now();
        }
        // Bật Web Audio RMS VAD thật trên chính stream mic đang mở để phát hiện tiếng nói tức thì
        scenarioVoiceService.startRmsVad({
          onSpeechFrame: () => {
            if (recordingEpochRef.current !== recEpoch || !isRecordingMicRef.current) return;
            isVadSpeakingRef.current = true;
            lastSpeechActivityAtRef.current = Date.now();
            if (deadlockTimerRef.current) {
              clearTimeout(deadlockTimerRef.current);
              deadlockTimerRef.current = null;
            }
            if (idleTimerRef.current) {
              clearTimeout(idleTimerRef.current);
              idleTimerRef.current = null;
            }
          },
          onSilenceFrame: () => {
            if (recordingEpochRef.current !== recEpoch) return;
            isVadSpeakingRef.current = false;
          },
        });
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
            lastSpeechActivityAtRef.current = Date.now();
            setInputText(cleanTranscript);
            markLearnerUttering();


            // Adaptive Silence Ring kết hợp RMS VAD thật: CHỈ tự động nộp câu khi đang bật chế độ Rảnh tay (Hands-Free)
            if (silenceIntervalRef.current) {
              clearInterval(silenceIntervalRef.current);
              silenceIntervalRef.current = null;
            }
            if (isHandsFreeModeRef.current) {
              const currentLvl = (session?.level || session?.jlptLevel || 'N5').trim().toUpperCase();
              const silenceTimeoutMs = currentLvl === 'N5' ? 2800 : currentLvl === 'N4' ? 2200 : 1800;
              const intervalStep = 60;
              silenceIntervalRef.current = setInterval(() => {
                if (recordingEpochRef.current !== recEpoch || !isRecordingMicRef.current) {
                  if (silenceIntervalRef.current) {
                    clearInterval(silenceIntervalRef.current);
                    silenceIntervalRef.current = null;
                  }
                  return;
                }
                // Nếu RMS VAD vẫn nghe thấy năng lượng giọng nói thật, giữ thanh chờ đầy và reset mốc hoạt động
                if (isVadSpeakingRef.current) {
                  lastSpeechActivityAtRef.current = Date.now();
                  if (silenceBarRef.current) {
                    silenceBarRef.current.style.width = '100%';
                  }
                  return;
                }
                const elapsed = Math.max(0, Date.now() - lastSpeechActivityAtRef.current);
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

                  // Đọc ref mới nhất để tránh stale closure state inputText
                  const currentSnapshot = (latestTranscriptRef.current || inputTextRef.current || '').trim();
                  const isShortFiller = currentSnapshot.length < 2 || /^(あの|ええと|えっと|あのー|えー|その|うーん)$/.test(currentSnapshot);
                  if (isShortFiller && isRecordingMicRef.current) {
                    // Không return bỏ mặc gây treo vô hạn: đặt lại fallback 18s để chờ tiếp câu trọn vẹn
                    if (handsFreeFallbackTimerRef.current) clearTimeout(handsFreeFallbackTimerRef.current);
                    handsFreeFallbackTimerRef.current = setTimeout(() => {
                      if (isRecordingMicRef.current && !isSendingRef.current && !isOutOfCreditsRef.current) {
                        void handleAutoSubmitVoiceTurn();
                      }
                    }, 18000);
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
          if (err.error === 'not-allowed' || err.error === 'service-not-allowed') {
            setMicError('denied');
          } else if (err.error === 'network') {
            setMicError('network');
          } else if (err.error === 'audio-capture') {
            setMicError('no-device');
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


          // Nếu người dùng vẫn đang ở trạng thái thu âm CÙNG epoch hiện tại, trì hoãn 120ms rồi tái kích hoạt an toàn (chống InvalidStateError & tránh tự bật lại sau khi đã nộp)
          if (recordingEpochRef.current === recEpoch && isRecordingMicRef.current && !isSendingRef.current && !isPlayingAiSpeechRef.current) {
            setTimeout(() => {
              if (recordingEpochRef.current === recEpoch && isRecordingMicRef.current && recognitionRef.current) {
                try {
                  recognitionRef.current.start();
                } catch {
                  // Bỏ qua lỗi nếu engine Chrome đang trong quá trình chuyển trạng thái
                }
              }
            }, 120);
          } else if (recordingEpochRef.current === recEpoch) {
            setIsRecordingMic(false);
            isRecordingMicRef.current = false;
            scenarioVoiceService.stopRmsVad();
          }
        },
      });


      if (!recognition) {
        setMicError('unsupported');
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
    return <RoomLoading theme={roomTheme} />;
  }


  if (loadError || !session) {
    const errorBackTarget = resolveErrorBackTarget(returnUrl);
    return (
      <RoomLoadError
        theme={roomTheme}
        notFound={loadErrorNotFound}
        backLabel={returnUrl ? 'Quay lại Bản đồ Khám phá' : 'Quay lại trang kịch bản'}
        onBack={() => navigate(errorBackTarget.path)}
        onRetry={() => setReloadKey((k) => k + 1)}
      />
    );
  }


  // ================= Dữ liệu hiển thị của phòng (sổ hai trang, HANDOFF 9o) =================
  const persona = session.aiPersona || 'AI';
  const levelRaw = (session.level || session.jlptLevel || 'N5').toUpperCase();
  const jlpt = (['N5', 'N4', 'N3'].includes(levelRaw) ? levelRaw : 'N5') as Jlpt;
  const messages = session.messages;
  const userMessages = messages.filter((m) => m.sender === 'User');
  const lastAiMessageId = [...messages].reverse().find((m) => m.sender === 'Ai')?.id ?? null;
  const lastMessage = messages[messages.length - 1];
  const pendingUserMessageId = isSending && lastMessage?.sender === 'User' ? lastMessage.id : null;
  const evalMessage = selectedMessage ?? (userMessages.length > 0 ? userMessages[userMessages.length - 1] : null);
  const isSessionClosed = session.status === 'Completed' || session.status === 'Abandoned';
  const canFinish = isAllMissionsCompleted || Boolean(session.isNaturallyConcluded);
  const micBlocked = micError === 'denied' || micError === 'no-device' || micError === 'unsupported';

  const firstOpenIdx = session.missions.findIndex((m) => !m?.isCompleted);
  const missionItems: MissionItem[] = session.missions.map((m, i) => ({
    key: String(m.missionId ?? m.id ?? `${m.order}-${i}`),
    label: m.content,
    status: m.isCompleted ? 'done' : i === firstOpenIdx ? 'current' : 'todo',
    just: Boolean(m.isCompleted) && recentlyCompletedMissionIds.some((id) => id === m.missionId || id === m.id || id === m.order),
  }));

  const fixes = userMessages
    .map((m, i) => ({ m, no: i + 1 }))
    .filter(({ m }) => m.linguisticFeedback && verdictOf(m) !== 'good')
    .map(({ m, no }) => {
      const tone = verdictOf(m);
      const stain = m.linguisticFeedback?.sumiInk;
      const severe = stain?.stainType === 'TameguchiSlip' || stain?.stainType === 'error';
      const tag = stain?.hasStain ? (severe ? 'Thể văn (Lệch vai vế)' : 'Văn phong (Sắc thái)') : tone === 'bad' ? 'Cần sửa' : 'Chưa tự nhiên';
      return { messageId: m.id, no, tone, tag, text: sanitizeDisplayJapanese(m.japaneseText || '') };
    });

  const currentVoice = availableVoices.find((v) => v.id === selectedVoiceId) ?? null;
  const flashFor = (anchor: string) =>
    floatingDeduction && floatingDeduction.anchor === anchor ? (
      <span key={floatingDeduction.id} className="so-flash" role="status">
        {floatingDeduction.text}
      </span>
    ) : null;

  const translationCostFor = (msgId: number): string => {
    if (unlockedTranslationMsgIdsRef.current.has(msgId)) return '0đ';
    if (sessionTranslationPeeksUsed === 0) return 'Miễn phí';
    return turnPeekPenalty >= 20 ? '0đ' : '-5đ';
  };

  const getUserAudioUrl = (m: RoleplayMessageDto) => m.userAudioUrl || m.audioUrl || userAudioMapRef.current.get(m.id) || null;

  const pickMessage = (id: number) => {
    setSelectedMessageId(id);
    setNotesTab('eval');
    if (mobile) setMobilePage('notes');
  };

  const loadLineIntoInput = (text: string) => {
    invalidateVoiceRecording();
    setIsVoiceDraftLocked(false);
    setInputText(text);
    inputTextRef.current = text;
    showToast({ tone: 'success', title: 'Đã nạp câu vào ô nhập', sub: 'Sửa lại nếu cần rồi bấm Gửi.' });
    if (mobile) setMobilePage('chat');
  };

  const toggleHandsFree = () => {
    const next = !isHandsFreeMode;
    setIsHandsFreeMode(next);
    isHandsFreeModeRef.current = next;
    if (next) {
      // Bật khi AI đã nói xong: mở micro luôn, không đợi lượt AI kế tiếp
      scheduleHandsFreeListen(300);
    } else if (handsFreeAutoListenTimeoutRef.current) {
      clearTimeout(handsFreeAutoListenTimeoutRef.current);
      handsFreeAutoListenTimeoutRef.current = null;
    }
    showToast(
      next
        ? { tone: 'success', title: 'Đã bật Rảnh tay', sub: `Micro tự bật sau khi ${persona} nói xong.` }
        : { tone: 'info', title: 'Đã chuyển sang bấm để nói', sub: 'Bấm Nói mỗi khi muốn trả lời.' },
    );
  };

  const toggleAutoPlay = (next: boolean) => {
    if (!next) {
      scenarioVoiceService.stopAllAudio();
      setIsPlayingAiSpeech(false);
      setPlayingMessageId(null);
    }
    setAutoPlayAudio(next);
    setPracticePref('autoPlay', next);
  };

  const toggleAmbient = (next: boolean) => {
    setIsAmbientOn(next);
    if (next) ukiyoSound.startAmbientSound(detectScenarioTheme(session.scenarioTitle, session.aiPersona));
    else ukiyoSound.stopAmbientSound();
  };

  const playNatural = (text: string) => {
    const plain = stripRubyToPlainJapanese(text);
    setIsPlayingAlternativeAudio(true);
    void scenarioVoiceService.playAiSpeech(plain, selectedVoiceId, () => setIsPlayingAlternativeAudio(false), speechRate);
  };

  const copyNatural = (text: string) => {
    void navigator.clipboard?.writeText(stripRubyToPlainJapanese(text));
    showToast({ tone: 'success', title: 'Đã sao chép câu mẫu', sub: 'Dán vào ô nhập để nói lại câu này.' });
  };

  const revealHintTier = (tier: HintTier) => {
    hintLevelUsedRef.current = Math.max(hintLevelUsedRef.current, tier);
    setAppliedHintTier((prev) => Math.max(prev ?? 0, tier));
    triggerFloatingDeduction(tier, `tier-${tier}`);
  };

  const applyHintText = (sentence: string, tier: HintTier) => {
    if (!sentence) return;
    invalidateVoiceRecording();
    setIsVoiceDraftLocked(false);
    hintLevelUsedRef.current = Math.max(hintLevelUsedRef.current, tier);
    setAppliedHintTier((prev) => Math.max(prev ?? 0, tier));
    triggerFloatingDeduction(tier, `tier-${tier}`);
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
    showToast(
      tier === 2
        ? { tone: 'success', title: 'Đã chèn từ vào ô nhập', sub: 'Ghép thành câu rồi bấm Gửi.' }
        : { tone: 'success', title: 'Đã nạp câu vào ô nhập', sub: 'Sửa lại nếu cần rồi bấm Gửi.' },
    );
  };

  const retryMic = () => {
    setMicError(null);
    setSttNotice(null);
    if (!isRecordingMic) handleToggleMic();
  };

  const presenceState: PresenceState = isSending ? 'think' : isAiAudioActuallyPlaying ? 'talk' : isBowing ? 'bow' : 'idle';
  const showPresence = !isSessionClosed && !isAllMissionsCompleted && !session.isNaturallyConcluded && messages.length > 0;
  const reflexLeft = isBlindMode && reflexCountdown !== null ? Math.max(0, reflexCountdown) : null;
  const subQuotaExhausted =
    Boolean(session.isSubscriptionQuotaExhausted) ||
    (typeof session.remainingSubscriptionQuota === 'number' && session.remainingSubscriptionQuota <= 0);
  const quotaCopy = (() => {
    const bal = effectiveCreditBalance ?? 0;
    if (session.hasActiveSubscription && subQuotaExhausted && !session.allowAutoUseExtraCredits) {
      return {
        t: 'Đã hết hạn mức của Gói tháng. Tự dùng Credit dự phòng đang tắt.',
        s: 'Nạp Credit hoặc xem Gói hội viên để luyện tiếp. Tiến độ buổi này đã được lưu.',
      };
    }
    if (session.hasActiveSubscription && subQuotaExhausted) {
      return {
        t: 'Đã hết hạn mức của Gói tháng và ví Credit dự phòng đã về 0.',
        s: 'Hãy nạp thêm Credit hoặc chờ hạn mức hồi phục để luyện tiếp. Tiến độ buổi này đã được lưu.',
      };
    }
    return {
      t: `Bạn đã hết Credit để trò chuyện với AI (${bal} Credit)`,
      s: 'Hãy nạp thêm Credit (tối thiểu 5 Credit cho phiên mới) hoặc đăng ký Gói tháng. Tiến độ buổi này đã được lưu.',
    };
  })();
  const lowCreditLine = (() => {
    if (!lowCreditWarningMessage || isAdmin) return null;
    if (session.hasActiveSubscription && !subQuotaExhausted) {
      return { b: 'Sắp hết hạn mức Gói tháng.', s: 'Nạp thêm Credit dự phòng để không bị gián đoạn giữa buổi.' };
    }
    return { b: 'Sắp hết Credit.', s: `Còn ${effectiveCreditBalance ?? 0} Credit, nạp thêm để không bị gián đoạn giữa buổi.` };
  })();
  const micLine = (() => {
    switch (micError) {
      case 'denied':
        return { tone: 'danger', icon: 'mic_off', b: 'Trình duyệt đang chặn micro.', s: 'Bấm biểu tượng ổ khoá cạnh thanh địa chỉ, cho phép Micro rồi thử lại. Bạn vẫn có thể gõ phím.' };
      case 'no-device':
        return { tone: 'danger', icon: 'mic_off', b: 'Không tìm thấy micro.', s: 'Kiểm tra tai nghe hoặc micro đã cắm chưa rồi thử lại. Bạn vẫn có thể gõ phím.' };
      case 'unsupported':
        return { tone: 'danger', icon: 'mic_off', b: 'Trình duyệt này chưa hỗ trợ thu âm.', s: 'Hãy mở bằng Chrome, Edge hoặc Safari bản mới, hoặc gõ phím.' };
      case 'network':
        return { tone: 'danger', icon: 'wifi_off', b: 'Không kết nối được máy chủ nhận diện giọng nói.', s: 'Kiểm tra mạng rồi bấm Nói lại, hoặc gõ phím.' };
      default:
        break;
    }
    if (sttNotice === 'unclear') {
      return { tone: 'warning', icon: 'hearing_disabled', b: 'Chưa nghe rõ câu vừa nói.', s: 'Nói to và gần micro hơn rồi thử lại. Lượt này chưa bị trừ.' };
    }
    if (sttNotice === 'noise') {
      return { tone: 'warning', icon: 'graphic_eq', b: 'Âm thanh bị nhiễu.', s: 'Câu chưa được gửi và chưa trừ lượt thoại. Tìm chỗ yên tĩnh hơn rồi nói lại.' };
    }
    return null;
  })();
  const supportParts: string[] = [];
  if (appliedHintTier !== null) supportParts.push(`Gợi ý cấp ${appliedHintTier}`);
  if (turnTranslationPeekCount > 0) {
    supportParts.push(`Xem dịch ${turnTranslationPeekCount} lần (${turnPeekPenalty > 0 ? `-${turnPeekPenalty}đ` : 'miễn phí'})`);
  }
  const hintOpen = Boolean(hint) || isLoadingHint;
  const hintMission = activeMission?.content || session.missions.find((m) => !m.isCompleted)?.content || '';
  const recordedSeconds = lastRecordedDurationSecondsRef.current;
  const draftAudioUrl = lastRecordedAudioUrlRef.current;
  const typedText = !isVoiceDraftLocked && !isRecordingMic && inputText.trim().length > 0;
  const micLockedByText = !isVoiceDraftLocked && !isRecordingMic && inputText.trim().length > 0;
  const mmss = (sec: number | null | undefined) => {
    const s = Math.max(0, Math.round(sec ?? 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  const sceneHeader = (
    <header className="so-scene">
      <button type="button" className="so-icb" aria-label="Rời phòng" title="Rời phòng" onClick={openLeaveToScenarios}>
        <Icon name="arrow_back" size={20} />
      </button>
      <div className="so-tt">
        <p className="t">
          <span className="nm">{session.scenarioTitle}</span>
          <JlptBadge level={jlpt} size="sm" />
        </p>
        <p className="s">Trò chuyện với {persona}</p>
      </div>
    </header>
  );

  const reflexBadge =
    reflexLeft !== null ? (
      <span className="so-reflex" role="timer" aria-label={`Còn ${reflexLeft} giây`}>
        <Icon name="timer" size={16} />
        <b className="tn">{mmss(reflexLeft)}</b>
        <i style={{ width: `${reflexLeft * 10}%` }} />
      </span>
    ) : null;

  const endButton = !isSessionClosed ? (
    <button type="button" className={`so-end${canFinish ? ' ok' : ''}`} onClick={() => setShowEndModal(true)}>
      <Icon name={canFinish ? 'check_circle' : 'logout'} size={18} />
      <span>{canFinish ? 'Hoàn thành phiên' : 'Kết thúc'}</span>
    </button>
  ) : null;

  return (
    <div ref={room} {...roomRootProps(roomTheme)}>
      {/* Thanh trên (chỉ điện thoại) */}
      <header className="so-top">
        <div className="so-tl">
          <button type="button" className="so-icb" aria-label="Rời phòng" title="Rời phòng" onClick={openLeaveToScenarios}>
            <Icon name="arrow_back" size={20} />
          </button>
          <div className="so-tt">
            <p className="t">
              <span className="nm">{session.scenarioTitle}</span>
              <JlptBadge level={jlpt} size="sm" />
            </p>
          </div>
        </div>
        <div className="so-tr">
          {reflexBadge}
          {endButton}
        </div>
      </header>
      <div className="so-mswitch">
        <SegmentedControl
          ariaLabel="Trang sổ"
          size="sm"
          block
          value={mobilePage}
          onChange={(v) => setMobilePage(v as 'chat' | 'notes')}
          options={[
            { value: 'chat', label: 'Hội thoại', icon: 'forum' },
            { value: 'notes', label: `Ghi chép ${completedMissionsCount}/${totalMissionsCount}`, icon: 'edit_note' },
          ]}
        />
      </div>

      <div className="so-desk">
        <div className={`so-book pg-${mobilePage}`}>
          {/* ================= Trang hội thoại ================= */}
          <section className="so-page chat" aria-label="Trang hội thoại">
            <header className="so-ph">
              <span className="k" lang="ja">
                会話
              </span>
              <b>Hội thoại</b>
              {comboCount >= 2 && (
                <span key={comboCount} className="so-stat streak bump" title="Chuỗi câu nói tốt liên tiếp">
                  <Icon name="local_fire_department" size={16} />
                  <b className="tn">{comboCount}</b> chuỗi
                </span>
              )}
              <span className="sp" />
              <div className="so-tools">
                <button type="button" className="so-gb" aria-pressed={isHandsFreeMode} onClick={toggleHandsFree} title="Micro tự bật sau khi AI nói xong">
                  <Icon name="hearing" size={18} />
                  <span>Rảnh tay</span>
                </button>
                <button
                  type="button"
                  className="so-gb so-furi"
                  lang="ja"
                  aria-pressed={showFurigana}
                  aria-label={showFurigana ? 'Ẩn furigana' : 'Hiện furigana'}
                  title={showFurigana ? 'Ẩn furigana' : 'Hiện furigana'}
                  onClick={toggleFurigana}
                >
                  ふ
                </button>
                <span className="so-setw" ref={settingsRef}>
                  <button
                    type="button"
                    className="so-gb"
                    aria-expanded={isSettingsOpen}
                    aria-haspopup="dialog"
                    aria-label="Cài đặt hỗ trợ luyện tập"
                    title="Cài đặt"
                    onClick={() => setIsSettingsOpen((v) => !v)}
                  >
                    <Icon name="tune" size={18} />
                  </button>
                  {isSettingsOpen && (
                    <div className="so-pop" role="dialog" aria-label="Cài đặt hỗ trợ luyện tập">
                      <div className="so-pop-h">
                        <p className="h">Cài đặt hỗ trợ luyện tập</p>
                        <button type="button" className="so-icb sm" aria-label="Đóng cài đặt" onClick={() => setIsSettingsOpen(false)}>
                          <Icon name="close" size={18} />
                        </button>
                      </div>
                      <div className="so-opt">
                        <span className="oi">
                          <Icon name="volume_up" size={18} />
                        </span>
                        <div className="ot">
                          <p className="t">Tự động phát giọng AI</p>
                          <p className="d">{persona} nói xong mỗi lượt sẽ tự đọc to</p>
                        </div>
                        <Switch checked={autoPlayAudio} onChange={toggleAutoPlay} />
                      </div>
                      <div className="so-opt col">
                        <div className="so-opt-r">
                          <span className="oi">
                            <Icon name="speed" size={18} />
                          </span>
                          <div className="ot">
                            <p className="t">Tốc độ đọc của AI</p>
                            <p className="d">Chậm lại khi câu dài hoặc từ mới nhiều</p>
                          </div>
                        </div>
                        <SegmentedControl
                          ariaLabel="Tốc độ đọc"
                          size="sm"
                          block
                          value={String(speechRate)}
                          onChange={(v) => {
                            const rate = Number(v);
                            setSpeechRate(rate);
                            scenarioVoiceService.setSpeechRate(rate, session.level || session.jlptLevel);
                          }}
                          options={[
                            { value: '0.85', label: '0.85x Chậm' },
                            { value: '1', label: '1.0x Chuẩn' },
                            { value: '1.15', label: '1.15x Nhanh' },
                          ]}
                        />
                      </div>
                      <div className="so-opt">
                        <span className="oi">
                          <Icon name="music_note" size={18} />
                        </span>
                        <div className="ot">
                          <p className="t">Âm thanh nền</p>
                          <p className="d">Âm thanh nền nhẹ theo bối cảnh kịch bản</p>
                        </div>
                        <Switch checked={isAmbientOn} onChange={toggleAmbient} />
                      </div>
                      <button
                        type="button"
                        className="so-opt so-vrow"
                        onClick={() => {
                          setIsSettingsOpen(false);
                          scenarioVoiceService.stopAllAudio();
                          setIsPlayingAiSpeech(false);
                          setPlayingMessageId(null);
                          setIsVoiceModalOpen(true);
                        }}
                      >
                        <span className="oa">
                          <RoomAvatar className="ava" />
                        </span>
                        <div className="ot">
                          <p className="t">Nhân vật và giọng đọc</p>
                          <p className="d">
                            {persona}
                            {currentVoice ? ` · ${voiceNameOf(currentVoice)} (${regionLabelOf(currentVoice.region)})` : ''}
                          </p>
                        </div>
                        <span className="go">
                          Đổi
                          <Icon name="chevron_right" size={18} />
                        </span>
                      </button>
                    </div>
                  )}
                </span>
                {isAdmin ? (
                  <span className="so-stat credit admin" title="Admin không bị trừ Credit">
                    <Icon name="science" size={16} />
                    <span>Kiểm thử · miễn Credit</span>
                  </span>
                ) : (() => {
                  const hasActiveSub = Boolean(roomQuota?.hasActiveSubscription ?? session?.hasActiveSubscription);
                  const fiveHourRem = hasActiveSub ? Math.max(0, Math.min(100, Math.round(roomQuota?.fiveHourRemainingPercent ?? 0))) : 0;
                  const weeklyRem = hasActiveSub ? Math.max(0, Math.min(100, Math.round(roomQuota?.weeklyRemainingPercent ?? 0))) : 0;
                  const primaryRem = hasActiveSub ? Math.min(fiveHourRem, weeklyRem) : 0;
                  const currentExtra = roomQuota?.extraCreditBalance ?? effectiveCreditBalance ?? 0;
                  const currentAutoUse = roomQuota?.allowAutoUseExtraCredits ?? Boolean(session?.allowAutoUseExtraCredits);
                  const canEnableAutoUse = hasActiveSub && currentExtra >= 5;

                  const ringRadius = 7;
                  const ringCircumference = 2 * Math.PI * ringRadius;
                  const ringDashOffset = ringCircumference * (1 - primaryRem / 100);
                  const ringColor =
                    primaryRem <= 10
                      ? 'var(--danger)'
                      : primaryRem <= 20
                      ? 'var(--warning)'
                      : 'var(--success)';

                  const handleToggleAutoUseInRoom = async (checked: boolean) => {
                    if (isUpdatingAutoUseInRoom) return;
                    if (checked && !canEnableAutoUse) {
                      const reason = !hasActiveSub
                        ? 'Tính năng tự dùng Credit khi hết dung lượng gói chỉ áp dụng khi bạn đang có gói hội viên tháng và tối thiểu 5 Credit dự phòng. Tiến độ đã được lưu — bạn có muốn tạm dừng để sang trang mua gói / nạp Credit không?'
                        : `Bạn cần có tối thiểu 5 Credit dự phòng để bật tính năng này (hiện có ${currentExtra} Credit). Tiến độ đã được lưu — bạn có muốn tạm dừng để sang trang nạp Credit không?`;
                      openLeaveToCredits(reason);
                      return;
                    }

                    setIsUpdatingAutoUseInRoom(true);
                    try {
                      const res = await creditService.updateAutoUseExtraCredits(checked);
                      if (res.success && res.data) {
                        const nextVal = res.data.allowAutoUseExtraCredits;
                        const nextBal = res.data.extraCreditBalance;
                        setRoomQuota((prev) =>
                          prev
                            ? { ...prev, allowAutoUseExtraCredits: nextVal, extraCreditBalance: nextBal }
                            : prev,
                        );
                        setSession((prev) =>
                          prev
                            ? { ...prev, allowAutoUseExtraCredits: nextVal, creditBalance: nextBal }
                            : prev,
                        );
                        showToast({
                          tone: 'success',
                          title: nextVal ? 'Đã bật tự dùng Credit dự phòng' : 'Đã tắt tự dùng Credit dự phòng',
                          sub: nextVal
                            ? 'Khi hết hạn mức gói tháng, hệ thống sẽ tự trừ Credit nạp thêm để không gián đoạn.'
                            : 'Khi hết hạn mức gói tháng, buổi luyện sẽ tạm dừng chờ hồi phục.',
                        });
                      } else {
                        openLeaveToCredits(
                          `${res.message || 'Bạn chưa đủ điều kiện bật tính năng này (cần gói tháng và tối thiểu 5 Credit).'} Tiến độ đã được lưu — bạn có muốn tạm dừng để sang trang nạp Credit không?`,
                        );
                      }
                    } catch {
                      showToast({
                        tone: 'danger',
                        title: 'Không thể cập nhật cài đặt',
                        sub: 'Vui lòng thử lại sau giây lát.',
                      });
                    } finally {
                      setIsUpdatingAutoUseInRoom(false);
                    }
                  };

                  const showSubWarningDot = hasActiveSub && primaryRem <= 20;
                  const showCreditWarningDot = !hasActiveSub && currentExtra <= 5;
                  const isSubEmpty = hasActiveSub && primaryRem <= 0;
                  const isCreditEmpty = !hasActiveSub && currentExtra <= 0;
                  const creditPillToneColor = isCreditEmpty
                    ? 'var(--danger)'
                    : showCreditWarningDot
                    ? 'var(--warning)'
                    : undefined;

                  return (
                    <span className="so-setw" ref={creditPopoverRef}>
                      <button
                        type="button"
                        className={`so-stat credit${isOutOfCredits || isSubEmpty || isCreditEmpty ? ' low' : lowCreditWarningMessage || showSubWarningDot || showCreditWarningDot ? ' warn' : ''}`}
                        aria-expanded={isCreditPopoverOpen}
                        title={
                          hasActiveSub
                            ? showSubWarningDot
                              ? `Cảnh báo: chỉ còn ${primaryRem}% hạn mức gói tháng · bấm để xem chi tiết`
                              : `Còn ${primaryRem}% hạn mức gói tháng · bấm để xem chi tiết`
                            : showCreditWarningDot
                            ? `Cảnh báo: chỉ còn ${currentExtra} Credit · bấm để xem chi tiết`
                            : 'Credit còn lại · bấm để xem chi tiết'
                        }
                        onClick={() => {
                          setIsSettingsOpen(false);
                          setIsCreditPopoverOpen((prev) => {
                            const next = !prev;
                            if (next) void loadRoomQuota();
                            return next;
                          });
                        }}
                      >
                        {hasActiveSub ? (
                          <>
                            <b className="tn" style={{ color: primaryRem <= 20 ? ringColor : undefined }}>
                              {primaryRem}%
                            </b>
                            <span className="u" style={{ color: primaryRem <= 20 ? ringColor : undefined }}>
                              còn lại
                            </span>
                            <span
                              style={{
                                position: 'relative',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 18,
                                height: 18,
                                flexShrink: 0,
                              }}
                            >
                              <svg
                                width="18"
                                height="18"
                                viewBox="0 0 18 18"
                                aria-hidden="true"
                                style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}
                              >
                                <circle
                                  cx="9"
                                  cy="9"
                                  r={ringRadius}
                                  fill="none"
                                  stroke="var(--line)"
                                  strokeWidth="2.4"
                                />
                                {primaryRem > 0 && (
                                  <circle
                                    cx="9"
                                    cy="9"
                                    r={ringRadius}
                                    fill="none"
                                    stroke={ringColor}
                                    strokeWidth="2.4"
                                    strokeLinecap="round"
                                    strokeDasharray={ringCircumference}
                                    strokeDashoffset={ringDashOffset}
                                  />
                                )}
                              </svg>
                              {showSubWarningDot && (
                                <span
                                  aria-label="Sắp hết hạn mức"
                                  style={{
                                    position: 'absolute',
                                    top: -4,
                                    right: -4,
                                    width: 12,
                                    height: 12,
                                    borderRadius: '999px',
                                    background: '#dc2626',
                                    color: '#ffffff',
                                    fontSize: 9,
                                    fontWeight: 800,
                                    lineHeight: 1,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.28)',
                                  }}
                                >
                                  !
                                </span>
                              )}
                            </span>
                          </>
                        ) : (
                          <>
                            <span
                              style={{
                                position: 'relative',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 16,
                                height: 16,
                                flexShrink: 0,
                              }}
                            >
                              <Icon name="toll" size={16} />
                              {showCreditWarningDot && (
                                <span
                                  aria-label="Sắp hết Credit"
                                  style={{
                                    position: 'absolute',
                                    top: -5,
                                    right: -5,
                                    width: 12,
                                    height: 12,
                                    borderRadius: '999px',
                                    background: '#dc2626',
                                    color: '#ffffff',
                                    fontSize: 9,
                                    fontWeight: 800,
                                    lineHeight: 1,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.28)',
                                  }}
                                >
                                  !
                                </span>
                              )}
                            </span>
                            <b className="tn" style={{ color: creditPillToneColor }}>
                              {currentExtra}
                            </b>
                            <span className="u" style={{ color: creditPillToneColor }}>
                              Credit
                            </span>
                          </>
                        )}
                      </button>

                      {isCreditPopoverOpen && (
                        <div
                          className="so-pop"
                          role="dialog"
                          aria-label="Hạn mức gói và Credit"
                          style={{ width: 320 }}
                        >
                          <div className="so-pop-h">
                            <span>Hạn mức &amp; Credit</span>
                            <button
                              type="button"
                              className="so-icb sm"
                              aria-label="Đóng"
                              onClick={() => setIsCreditPopoverOpen(false)}
                            >
                              <Icon name="close" size={18} />
                            </button>
                          </div>

                          {hasActiveSub && (
                            <div className="so-opt col" style={{ gap: 10 }}>
                              <div className="so-opt-r" style={{ justifyContent: 'space-between', width: '100%' }}>
                                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--sumi)' }}>
                                  {roomQuota?.planName || 'Gói hội viên tháng'}
                                </span>
                                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--success)' }}>
                                  Đang hoạt động
                                </span>
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                                    <span style={{ fontWeight: 600, color: 'var(--sumi)' }}>5 giờ</span>
                                    <span style={{ color: 'var(--sumi-muted)', fontVariantNumeric: 'tabular-nums' }}>
                                      {fiveHourRem}% còn lại
                                    </span>
                                  </div>
                                  <div className={`jx-um-bar ${fiveHourRem <= 0 ? 'is-empty' : fiveHourRem <= 20 ? 'is-low' : ''}`}>
                                    <i style={{ width: `${fiveHourRem}%` }} />
                                  </div>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                                    <span style={{ fontWeight: 600, color: 'var(--sumi)' }}>Tuần này</span>
                                    <span style={{ color: 'var(--sumi-muted)', fontVariantNumeric: 'tabular-nums' }}>
                                      {weeklyRem}% còn lại
                                    </span>
                                  </div>
                                  <div className={`jx-um-bar ${weeklyRem <= 0 ? 'is-empty' : weeklyRem <= 20 ? 'is-low' : ''}`}>
                                    <i style={{ width: `${weeklyRem}%` }} />
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          <div className="so-opt" style={{ justifyContent: 'space-between' }}>
                            <span className="oi">
                              <Icon name="toll" size={18} />
                            </span>
                            <div className="ot">
                              <p className="t">Credit nạp thêm</p>
                              <p className="d">Dùng vĩnh viễn khi hết hạn mức gói</p>
                            </div>
                            <b className="tn" style={{ fontSize: 14, color: 'var(--credit)', whiteSpace: 'nowrap' }}>
                              {currentExtra.toLocaleString('vi-VN')} Credit
                            </b>
                          </div>

                          <div className="so-opt">
                            <span className="oi">
                              <Icon name="autorenew" size={18} />
                            </span>
                            <div className="ot">
                              <p className="t">Tự dùng Credit khi hết gói</p>
                              <p className="d">Yêu cầu có gói tháng &amp; tối thiểu 5 Credit</p>
                            </div>
                            <Switch
                              checked={currentAutoUse}
                              disabled={isUpdatingAutoUseInRoom}
                              onChange={(checked) => void handleToggleAutoUseInRoom(checked)}
                            />
                          </div>

                          <div style={{ padding: '4px 12px 10px' }}>
                            <button
                              type="button"
                              className="so-btn pri"
                              style={{ width: '100%', justifyContent: 'center' }}
                              onClick={() => openLeaveToCredits()}
                            >
                              <Icon name="add" size={16} />
                              <span>Mua gói / Nạp thêm Credit</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </span>
                  );
                })()}
              </div>
              {reflexBadge}
              {endButton}
            </header>

            <div ref={chatContainerRef} onScroll={handleDialogueScroll} className="so-chat">
              <div className="so-chat-in">
                {messages.map((msg: RoleplayMessageDto) => {
                  const isAi = msg.sender === 'Ai';
                  const plain = sanitizeDisplayJapanese(msg.japaneseText || msg.furiganaHtml || '');
                  const furiOn = showFurigana;
                  const resolvedRuby = /[一-龯]/.test(msg.japaneseText || '') ? getResolvedMessageFurigana(msg) : '';
                  // Chỉ hiện nút Furi khi thật sự dựng được furigana cho câu
                  const hasKanji = resolvedRuby.includes('<ruby>');
                  const rubyHtml = hasKanji ? resolvedRuby : null;
                  if (isAi) {
                    const translation =
                      msg.vietnameseMeaning && msg.vietnameseMeaning.trim() !== (msg.japaneseText || '').trim() ? msg.vietnameseMeaning : null;
                    const isThis = playingMessageId === msg.id && isPlayingAiSpeech;
                    return (
                      <React.Fragment key={msg.id}>
                        <AiLine
                          persona={persona}
                          plain={plain}
                          rubyHtml={rubyHtml}
                          isLast={msg.id === lastAiMessageId}
                          isTyping={streamingAiMessageId === msg.id}
                          onTypingDone={() => setStreamingAiMessageId((cur) => (cur === msg.id ? null : cur))}
                          translation={translation}
                          showTranslation={revealedAiTranslationIds.has(msg.id)}
                          translationCost={translationCostFor(msg.id)}
                          translationFlash={flashFor(`vi-${msg.id}`)}
                          furiOn={furiOn}
                          tts={isThis ? (isAiAudioActuallyPlaying ? 'play' : 'gen') : 'idle'}
                          onListen={() => handlePlayMessageAudio(msg.id, msg.japaneseText)}
                          onToggleTranslation={() => toggleAiTranslationPeek(msg.id)}
                        />
                        {(missionMarkers[msg.id] ?? []).map((name) => (
                          <p key={name} className="ht-sys">
                            <Icon name="check_circle" size={18} />
                            Đã đạt: {name}
                          </p>
                        ))}
                      </React.Fragment>
                    );
                  }
                  const sd = msg.linguisticFeedback?.speechDelivery;
                  const clarity =
                    sd?.pronunciationClarityScore != null
                      ? Math.round(sd.pronunciationClarityScore)
                      : typeof sd?.speechConfidence === 'number'
                        ? Math.round(sd.speechConfidence * 100)
                        : null;
                  const audioUrl = getUserAudioUrl(msg);
                  const stain = msg.linguisticFeedback?.sumiInk;
                  return (
                    <MyLine
                      key={msg.id}
                      plain={plain}
                      rubyHtml={rubyHtml}
                      selected={evalMessage?.id === msg.id && (notesTab === 'eval' || selectedMessageId === msg.id)}
                      pending={pendingUserMessageId === msg.id}
                      verdict={msg.linguisticFeedback ? verdictOf(msg) : null}
                      isTyped={Boolean(sd?.isTextInput) || (!sd && !audioUrl)}
                      clarity={clarity}
                      furiOn={furiOn}
                      hasUserAudio={Boolean(audioUrl)}
                      userAudioPlaying={playingUserAudioId === msg.id}
                      sensei={stain?.hasStain ? stain : null}
                      senseiOpen={expandedSumiInkMsgIds.has(msg.id)}
                      onPick={() => pickMessage(msg.id)}
                      onPlayUserAudio={() => audioUrl && handlePlayUserAudio(msg.id, audioUrl)}
                      onToggleSensei={() => toggleSumiInkMsg(msg.id)}
                      onLoadLine={loadLineIntoInput}
                    />
                  );
                })}
                {showPresence && <Presence persona={persona} state={presenceState} />}
                <div ref={messagesEndRef} />
              </div>
            </div>

            <div className="so-dock">
              {isScrolledUp && (
                <button type="button" className="so-jump" aria-label="Xuống lượt mới nhất" onClick={() => scrollToBottom()}>
                  <Icon name="arrow_downward" size={20} />
                </button>
              )}

              {isSessionClosed ? (
                <div className="so-block">
                  <span className="okc" aria-hidden="true">
                    <Icon name={session.status === 'Abandoned' ? 'swap_horiz' : 'check'} size={20} />
                  </span>
                  <div className="tx">
                    <p className="t">
                      {session.status === 'Abandoned' ? 'Phiên luyện tập đã được thay thế' : 'Phiên luyện tập đã hoàn thành'}
                    </p>
                    <p className="s">
                      {session.status === 'Abandoned'
                        ? 'Quay về kịch bản để tiếp tục phiên đang mở.'
                        : 'Kết quả đã được chấm và lưu lại.'}
                    </p>
                  </div>
                  <div className="acts">
                    <button
                      type="button"
                      className="so-btn pri"
                      onClick={() => {
                        if (session.status === 'Abandoned') {
                          navigate(returnUrl || `/scenarios/${session.scenarioId}`);
                          return;
                        }
                        navigate(
                          resolveCompletedResultPath({
                            resultId: session.resultId,
                            sessionId: session.sessionId ?? session.id,
                            routeSessionId: sessionId,
                            returnUrl,
                          }),
                        );
                      }}
                    >
                      {session.status === 'Abandoned' ? 'Quay về kịch bản' : 'Xem kết quả đánh giá'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {endError && (
                    <p className="so-err-line danger" role="alert">
                      <Icon name="error" size={18} />
                      <span>
                        <b>Chưa lưu được kết quả phiên.</b> Hội thoại vẫn được giữ nguyên. Kiểm tra kết nối rồi thử lại.
                      </span>
                      <button type="button" className="so-btn sm" onClick={() => void handleConfirmEnd()} disabled={isEnding}>
                        Thử lại
                      </button>
                    </p>
                  )}

                  {session.isNaturallyConcluded ? (
                    <div className="so-done nat">
                      <span className="okc" aria-hidden="true">
                        <Icon name="waving_hand" size={20} />
                      </span>
                      <div className="tx">
                        <p className="t">Cuộc hội thoại đã khép lại tự nhiên</p>
                        <p className="s">
                          {persona} đã chào tạm biệt. Bạn đạt {completedMissionsCount}/{totalMissionsCount} mục tiêu, có thể kết thúc để xem kết quả.
                        </p>
                      </div>
                      <button type="button" className="so-btn ok" onClick={() => setShowEndModal(true)}>
                        Hoàn thành và xem kết quả
                      </button>
                    </div>
                  ) : isAllMissionsCompleted ? (
                    <div className="so-done">
                      <span className="okc" aria-hidden="true">
                        <Icon name="check" size={20} />
                      </span>
                      <div className="tx">
                        <p className="t">
                          Đã hoàn thành {completedMissionsCount}/{totalMissionsCount} mục tiêu
                        </p>
                        <p className="s">Bạn vẫn có thể nói lời chào tạm biệt để thêm điểm ấn tượng.</p>
                      </div>
                      <button type="button" className="so-btn ok" onClick={() => void handleConfirmEnd()} disabled={isEnding} aria-busy={isEnding}>
                        {isEnding && <span className="so-spin sm" aria-hidden="true" />}
                        {isEnding ? 'Đang tổng kết…' : 'Hoàn thành và xem kết quả'}
                      </button>
                    </div>
                  ) : null}

                  {isBlindMode && !canFinish && (
                    <p className="so-note">
                      <Icon name="lock" size={16} />
                      Chế độ phản xạ nhanh: gợi ý tạm khoá. Trả lời trong 10 giây.
                    </p>
                  )}

                  {hintOpen && !isSending && !isBlindMode && (
                    <RoomHintCard
                      mission={hintMission}
                      meaning={hint?.suggestedVietnameseMeaning || hint?.vietnameseMeaning}
                      keywords={
                        hint?.keywords && hint.keywords.length > 0
                          ? hint.keywords
                          : (session.targetVocabularies ?? []).map((v) => v.word).filter((w) => containsJapanese(w))
                      }
                      sample={hint?.suggestedJapaneseText || hint?.japaneseSuggestion || ''}
                      furiganaHtml={hint?.furiganaHtml || hint?.suggestedFuriganaHtml}
                      openedTier={Math.max(1, appliedHintTier ?? 0, hintLevelUsedRef.current)}
                      autonomyNow={currentTurnMaxAutonomy}
                      loading={isLoadingHint && !hint}
                      onReveal={revealHintTier}
                      onUse={applyHintText}
                      onListen={(text) => {
                        if (text) void scenarioVoiceService.playAiSpeech(stripRubyToPlainJapanese(text), learnerVoiceId || 2);
                      }}
                      onClose={clearAllAssistance}
                      flash={floatingDeduction?.anchor.startsWith('tier-') ? flashFor(floatingDeduction.anchor) : null}
                      flashTier={floatingDeduction?.anchor.startsWith('tier-') ? Number(floatingDeduction.anchor.slice(5)) : undefined}
                    />
                  )}

                  {showProactiveHint && !hintOpen && !isSending && !canFinish && !isBlindMode && (
                    <div className="so-pro" role="status">
                      <span className="pav">
                        <RoomAvatar />
                      </span>
                      <p>{persona} đang chờ bạn. Cần gợi ý đối đáp không?</p>
                      <button type="button" className="so-btn sm pri" onClick={() => void handleGetInstantHint()}>
                        <Icon name="lightbulb" size={16} />
                        {isFirstHintInSession ? 'Xem gợi ý (lần đầu 0đ)' : 'Xem gợi ý (-10đ)'}
                      </button>
                      <button type="button" className="so-icb sm" aria-label="Bỏ qua" onClick={clearAllAssistance}>
                        <Icon name="close" size={18} />
                      </button>
                    </div>
                  )}

                  {lowCreditLine && !isOutOfCredits && (
                    <p className="so-err-line warning">
                      <Icon name="toll" size={18} />
                      <span>
                        <b>{lowCreditLine.b}</b> {lowCreditLine.s}
                      </span>
                      <Link to="/credits" className="so-btn sm">
                        Nạp thêm
                      </Link>
                    </p>
                  )}

                  {micLine && (
                    <p className={`so-err-line ${micLine.tone}`} role="alert">
                      <Icon name={micLine.icon} size={18} />
                      <span>
                        <b>{micLine.b}</b> {micLine.s}
                      </span>
                      <button type="button" className="so-btn sm" onClick={retryMic}>
                        Thử lại
                      </button>
                    </p>
                  )}

                  {isOutOfCredits && !session.isNaturallyConcluded ? (
                    <div className="so-block">
                      <span className="ic">
                        <Icon name="toll" size={24} />
                      </span>
                      <div className="tx">
                        <p className="t">{quotaCopy.t}</p>
                        <p className="s">{quotaCopy.s}</p>
                      </div>
                      <div className="acts">
                        <Link to="/subscription" className="so-btn">
                          Gói hội viên
                        </Link>
                        <Link to="/credits" className="so-btn pri">
                          Nạp Credit
                        </Link>
                      </div>
                    </div>
                  ) : !session.isNaturallyConcluded ? (
                    <>
                      <form onSubmit={handleSendMessage} className={`ht-input${isRecordingMic ? ' rec' : ''}`}>
                        <span className="so-flw">
                          <button
                            type="button"
                            className="ht-hbtn"
                            aria-pressed={hintOpen}
                            disabled={isSending || isOutOfCredits || isBlindMode}
                            title={isBlindMode ? 'Gợi ý tạm khoá ở chế độ phản xạ nhanh' : 'Gợi ý 3 cấp: Từ khoá, Khung câu, Câu mẫu'}
                            onClick={() => (hintOpen ? clearAllAssistance() : void handleGetInstantHint())}
                          >
                            <Icon name="lightbulb" size={20} />
                            <span>Gợi ý</span>
                          </button>
                          {flashFor('hint')}
                        </span>

                        {isRecordingMic ? (
                          <>
                            <button type="button" className="so-recbtn" aria-label="Dừng thu" onClick={handleToggleMic}>
                              <Icon name="stop" size={20} />
                              <span className="tn" ref={recordingTimerSpanRef}>
                                0:00
                              </span>
                              <span className="wv" aria-hidden="true">
                                <i />
                                <i />
                                <i />
                                <i />
                                <i />
                                <i />
                                <i />
                              </span>
                            </button>
                            <div className="so-live">
                              {inputText.trim() ? (
                                <p className="lt" lang="ja" aria-live="polite">
                                  {inputText}
                                  <i className="cur" aria-hidden="true" />
                                </p>
                              ) : (
                                <p aria-live="polite">
                                  {isHandsFreeMode ? 'Đang nghe… ngừng nói một lúc thì câu tự gửi' : 'Đang nghe… bấm nút dừng khi nói xong'}
                                </p>
                              )}
                              {isHandsFreeMode && (
                                <span className="sil" aria-hidden="true">
                                  <span className="bar" ref={silenceBarRef} style={{ width: '0%' }} />
                                </span>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            {isProcessingStt ? (
                              <button type="button" className="ht-mic so-proc" aria-busy="true" disabled>
                                <span className="so-spin" aria-hidden="true" />
                                <span>Nhận diện…</span>
                              </button>
                            ) : micBlocked ? (
                              <button type="button" className="ht-mic off" disabled aria-label="Micro chưa dùng được">
                                <Icon name="mic_off" size={22} />
                                <span>Nói</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="ht-mic"
                                onClick={handleToggleMic}
                                disabled={isSending || isOutOfCredits || isVoiceDraftLocked || micLockedByText}
                                title={
                                  isVoiceDraftLocked || micLockedByText
                                    ? 'Xoá chữ hoặc bản thu để nói lại'
                                    : isWhisperEngineOnline
                                      ? 'Bấm để nói (nhận diện bằng máy chủ)'
                                      : 'Bấm để nói (nhận diện bằng trình duyệt)'
                                }
                                aria-label={isVoiceDraftLocked || micLockedByText ? 'Micro đang khoá: xoá chữ hoặc bản thu để nói lại' : 'Bấm để nói'}
                              >
                                <Icon name="mic" size={22} />
                                <span>Nói</span>
                                <i className={`eng${isWhisperEngineOnline ? '' : ' web'}`} aria-hidden="true" />
                              </button>
                            )}
                            <div className="so-field">
                              {isProcessingStt ? (
                                <span className="so-procx">Đang chuyển giọng nói thành chữ…</span>
                              ) : isVoiceDraftLocked ? (
                                <>
                                  <span className="so-draft">
                                    <Icon name="graphic_eq" size={16} />
                                    Bản thu âm
                                    {recordedSeconds != null && <b className="tn">{mmss(recordedSeconds)}</b>}
                                    {draftAudioUrl && (
                                      <button
                                        type="button"
                                        className="so-x"
                                        aria-label="Nghe bản thu"
                                        onClick={() => handlePlayUserAudio(-1, draftAudioUrl)}
                                      >
                                        <Icon name={playingUserAudioId === -1 ? 'stop' : 'play_arrow'} size={16} />
                                      </button>
                                    )}
                                    <button type="button" className="so-x" aria-label="Xoá bản thu" onClick={handleClearVoiceDraft}>
                                      <Icon name="close" size={16} />
                                    </button>
                                  </span>
                                  <span className="so-draft-tx" lang="ja">
                                    {inputText}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <input
                                    ref={inputRef}
                                    type="text"
                                    lang="ja"
                                    value={inputText}
                                    aria-label="Nhập câu trả lời bằng tiếng Nhật"
                                    onChange={(e) => {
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
                                    onPaste={() => {
                                      inputEpochRef.current += 1;
                                      invalidateVoiceRecording();
                                    }}
                                    onCompositionStart={() => setIsComposing(true)}
                                    onCompositionEnd={() => setIsComposing(false)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && (isComposing || (e.nativeEvent as KeyboardEvent).isComposing)) {
                                        return;
                                      }
                                    }}
                                    placeholder={mobile ? 'Trả lời bằng tiếng Nhật' : 'Nhập câu trả lời bằng tiếng Nhật hoặc bấm Nói'}
                                    disabled={isSending || isOutOfCredits}
                                  />
                                  {typedText && (
                                    <>
                                      <button
                                        type="button"
                                        className={`so-x${isPlayingLearnerSample && playingLearnerText === inputText ? ' on' : ''}`}
                                        aria-label="Nghe thử câu vừa nhập"
                                        title="Nghe thử câu vừa nhập"
                                        onClick={() => handlePlayLearnerSample(inputText)}
                                      >
                                        <Icon name={isPlayingLearnerSample && playingLearnerText === inputText ? 'stop' : 'volume_up'} size={18} />
                                      </button>
                                      <button type="button" className="so-x" aria-label="Xoá nội dung" title="Xoá nội dung" onClick={handleClearVoiceDraft}>
                                        <Icon name="close" size={18} />
                                      </button>
                                    </>
                                  )}
                                </>
                              )}
                            </div>
                          </>
                        )}

                        <button type="submit" className="ht-send" aria-label="Gửi" disabled={!inputText.trim() || isSending || isOutOfCredits}>
                          {isSending ? <span className="so-spin" aria-hidden="true" /> : <Icon name="send" size={20} />}
                          <span>Gửi</span>
                        </button>
                      </form>
                      {supportParts.length > 0 && !hintOpen && (
                        <p className="so-used2">
                          <Icon name="support" size={16} />
                          <span>Hỗ trợ đã dùng: {supportParts.join(' · ')}</span>
                          <span className="r">
                            Tự chủ tối đa <b className="tn">{currentTurnMaxAutonomy}</b>/100
                          </span>
                        </p>
                      )}
                    </>
                  ) : null}
                </>
              )}
            </div>
          </section>

          {/* ================= Trang ghi chép ================= */}
          <NotesPage
            scene={sceneHeader}
            tab={notesTab}
            onTabChange={setNotesTab}
            missions={missionItems}
            completedCount={completedMissionsCount}
            totalCount={totalMissionsCount}
            fixes={fixes}
            userMessages={userMessages.filter((m) => m.id !== pendingUserMessageId)}
            selected={evalMessage && evalMessage.id !== pendingUserMessageId ? evalMessage : null}
            onSelect={(id) => setSelectedMessageId(id)}
            getUserAudioUrl={getUserAudioUrl}
            playingUserAudioId={playingUserAudioId}
            onPlayUserAudio={handlePlayUserAudio}
            isSamplePlaying={(text) => isPlayingLearnerSample && playingLearnerText === text}
            onPlaySample={handlePlayLearnerSample}
            isNaturalPlaying={isPlayingAlternativeAudio}
            onPlayNatural={playNatural}
            onCopyNatural={copyNatural}
            vocabularies={(session.targetVocabularies ?? []).filter(Boolean)}
            grammars={(session.targetGrammars ?? []).filter(Boolean)}
            savedVocabIds={practiceBookmarkedVocabIds}
            savedGrammarIds={practiceBookmarkedGrammarIds}
            onToggleVocab={(v) => void handleToggleCheatVocabBookmark(v)}
            onToggleGrammar={(g) => void handleToggleCheatGrammarBookmark(g)}
            onSpeak={(text) => void scenarioVoiceService.playAiSpeech(stripRubyToPlainJapanese(text), 2)}
          />
        </div>
      </div>

      <EndSessionModal
        open={showEndModal}
        title={session.scenarioTitle}
        level={jlpt}
        done={completedMissionsCount}
        total={totalMissionsCount}
        turns={userMessages.length}
        allDone={isAllMissionsCompleted}
        naturallyConcluded={Boolean(session.isNaturallyConcluded)}
        isAdmin={isAdmin}
        busy={isEnding}
        onCancel={() => setShowEndModal(false)}
        onConfirm={() => void handleConfirmEnd()}
      />
      <PauseModal
        open={showLeaveModal}
        title={session.scenarioTitle}
        level={jlpt}
        done={completedMissionsCount}
        total={totalMissionsCount}
        turns={userMessages.length}
        description={leaveModalMode === 'credits' ? (leaveModalReason ?? undefined) : undefined}
        confirmLabel={leaveModalMode === 'credits' ? 'Tạm dừng & Nạp Credit' : undefined}
        onStay={() => setShowLeaveModal(false)}
        onLeave={handleConfirmLeave}
      />
      <VoiceModal
        open={isVoiceModalOpen}
        voices={availableVoices}
        selectedVoiceId={selectedVoiceId}
        recommendedVoiceId={session.recommendedAiVoiceId}
        onClose={() => setIsVoiceModalOpen(false)}
        onApply={(newVoiceId) => {
          manualVoiceOverrideRef.current = newVoiceId;
          selectedVoiceIdRef.current = newVoiceId;
          setSelectedVoiceId(newVoiceId);
          scenarioVoiceService.setSessionVoiceOverride(session.sessionId, newVoiceId);
          setIsVoiceModalOpen(false);
          showToast({ tone: 'success', title: 'Đã cập nhật giọng đọc AI', sub: `${persona} sẽ dùng giọng mới riêng cho phiên này.` });
        }}
      />
      <FinishingOverlay open={isEnding} />
      <RoomToast toast={toast} onClose={closeToast} />
    </div>
  );
};


export const RoleplayPracticeView: React.FC = () => {
  const { themeFor } = useTheme();
  const navigate = useNavigate();
  return (
    <RoomErrorBoundary theme={themeFor('room')} onBack={() => navigate('/scenarios')}>
      <RoleplayPracticeViewInternal />
    </RoomErrorBoundary>
  );
};
