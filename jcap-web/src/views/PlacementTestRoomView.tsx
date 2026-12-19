import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { Icon, Switch } from '../components/jcap';
import '../components/roleplay/room/room.css';
import { roomRootProps } from '../components/roleplay/room/RoomStates';
import { PracticeConfirmation } from '../components/jcap/PracticeConfirmation';
import { usePracticeViewport } from '../hooks/usePracticeViewport';
import { LivingAvatar } from '../components/roleplay/LivingAvatar';
import { TypewriterText } from '../components/roleplay/TypewriterText';
import {
  MicIcon,
  VolumeIcon,
  PhoneCallIcon,
  HandIcon,
  SettingsIcon,
  RefreshIcon,
  CheckCircleIcon,
  AlertCircleIcon,
} from '../components/common/Icons';
import { placementTestService } from '../services/placementTestService';
import { scenarioVoiceService } from '../services/scenarioVoiceService';
import type {
  HotelContextPackageDto,
  PlacementAssessmentMode,
  PlacementTestTurnMessageDto,
  PlacementTestCompleteResponseDto,
} from '../types/placementTest';

const getModeBadgeMeta = (mode?: PlacementAssessmentMode | string | null) => {
  if (mode === 'LevelUpReassessment') {
    return { label: 'Đánh giá nâng trình', cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200' };
  }
  if (mode === 'PracticeRetake') {
    return { label: 'Luyện lại', cls: 'bg-amber-100 text-amber-800 border border-amber-200' };
  }
  return { label: 'Đánh giá đầu vào', cls: 'bg-blue-100 text-blue-800 border border-blue-200' };
};

export const PlacementTestRoomView: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { refreshUser } = useAuth();
  const { themeFor } = useTheme();
  const roomTheme = themeFor('room');
  const [allowRetakeForTesting, setAllowRetakeForTesting] = useState(true);

  // 1. Trạng thái phiên kiểm tra
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  // 2. Dữ liệu hội thoại & Bối cảnh
  const [messages, setMessages] = useState<PlacementTestTurnMessageDto[]>([]);
  const [contextPackage, setContextPackage] = useState<HotelContextPackageDto | null>(null);

  // 3. Tiến trình sự kiện phiên kiểm tra
  const [currentEvent, setCurrentEvent] = useState<string>('EVT-01');
  const [assessmentMode, setAssessmentMode] = useState<PlacementAssessmentMode>('Initial');

  const [strikeWarning, setStrikeWarning] = useState<string | null>(null);
  const [isConcluded, setIsConcluded] = useState(false);
  const [finalResult, setFinalResult] = useState<PlacementTestCompleteResponseDto | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);

  // 4. State điều khiển hiển thị & Nhập liệu
  const [isHandsFreeMode, setIsHandsFreeMode] = useState(false);
  const [showTranslation, setShowTranslation] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isContextExpanded, setIsContextExpanded] = useState(true);
  const { mobile, room } = usePracticeViewport();
  const [pendingAction, setPendingAction] = useState<'restart' | 'finish' | null>(null);
  const [inputText, setInputText] = useState('');
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [playingMessageId, setPlayingMessageId] = useState<number | null>(null);
  const [synthesizingMessageId, setSynthesizingMessageId] = useState<number | null>(null);
  const [streamingAiMessageId, setStreamingAiMessageId] = useState<number | null>(null);

  const recognitionRef = useRef<any>(null);
  const isMicActiveRef = useRef(false);
  const usedVoiceInputRef = useRef(false);
  const micStartedAtRef = useRef<number>(0);
  const lastSpeechActivityAtRef = useRef<number>(0);
  const silenceCountdownIntervalRef = useRef<number | null>(null);
  const committedTranscriptRef = useRef<string>('');
  const currentSessionTranscriptRef = useRef<string>('');
  const micRestartCountRef = useRef(0);
  const [micSilenceProgress, setMicSilenceProgress] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const turnStartTimeRef = useRef<number>(Date.now());

  // Tự động cuộn xuống cuối khi có tin nhắn mới
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  // Khởi tạo hoặc tải phiên làm bài kiểm tra từ Backend
  const isMountedRef = useRef(true);
  const sessionRunIdRef = useRef(0);
  const speechTokenRef = useRef(0);
  const cancelActiveSpeechRef = useRef<(() => void) | null>(null);
  const isCompletingRef = useRef(false);
  const hasCompletedResultRef = useRef(false);

  const MIC_SILENCE_TIMEOUT_MS = 5000;

  const combineTranscriptParts = (committed: string, current: string) => {
    const a = committed.trim();
    const b = current.trim();
    if (!a) return b;
    if (!b) return a;
    return `${a} ${b}`;
  };

  const stopMicRecording = () => {
    isMicActiveRef.current = false;
    micRestartCountRef.current = 0;

    if (silenceCountdownIntervalRef.current !== null) {
      window.clearInterval(silenceCountdownIntervalRef.current);
      silenceCountdownIntervalRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onspeechstart = null;
        recognitionRef.current.onspeechend = null;
        recognitionRef.current.onsoundstart = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      recognitionRef.current = null;
    }

    if (isMountedRef.current) {
      setMicSilenceProgress(0);
      setIsRecordingMic(false);
    }
  };

  const refreshMicSilenceActivity = () => {
    if (!isMicActiveRef.current) return;
    lastSpeechActivityAtRef.current = Date.now();
    micRestartCountRef.current = 0;
    if (isMountedRef.current) {
      setMicSilenceProgress(0);
    }
  };

  const startSilenceCountdownTimer = () => {
    if (silenceCountdownIntervalRef.current !== null) {
      window.clearInterval(silenceCountdownIntervalRef.current);
    }
    silenceCountdownIntervalRef.current = window.setInterval(() => {
      if (!isMicActiveRef.current) {
        if (silenceCountdownIntervalRef.current !== null) {
          window.clearInterval(silenceCountdownIntervalRef.current);
          silenceCountdownIntervalRef.current = null;
        }
        return;
      }

      const elapsed = Date.now() - lastSpeechActivityAtRef.current;
      const progress = Math.min(1, Math.max(0, elapsed / MIC_SILENCE_TIMEOUT_MS));
      if (isMountedRef.current) {
        setMicSilenceProgress(progress);
      }

      if (elapsed >= MIC_SILENCE_TIMEOUT_MS) {
        stopMicRecording();
      }
    }, 50);
  };

  const startRecognitionInstance = (SpeechRecognitionCtor: any) => {
    if (!isMicActiveRef.current) return;

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'ja-JP';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      if (!isMicActiveRef.current) {
        try {
          recognition.stop();
        } catch {
          // ignore
        }
        return;
      }
      if (isMountedRef.current) {
        setIsRecordingMic(true);
      }
    };

    recognition.onspeechstart = () => {
      refreshMicSilenceActivity();
    };

    recognition.onspeechend = () => {
      refreshMicSilenceActivity();
    };

    recognition.onresult = (event: any) => {
      if (!isMicActiveRef.current) return;
      const transcript = Array.from(event.results)
        .map((result: any) => result[0]?.transcript || '')
        .join('')
        .trim();

      currentSessionTranscriptRef.current = transcript;
      if (transcript.length > 0) {
        usedVoiceInputRef.current = true;
        refreshMicSilenceActivity();
        setInputText(combineTranscriptParts(committedTranscriptRef.current, transcript));
      }
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed' ||
        event.error === 'audio-capture'
      ) {
        stopMicRecording();
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }

      if (currentSessionTranscriptRef.current.trim()) {
        committedTranscriptRef.current = combineTranscriptParts(
          committedTranscriptRef.current,
          currentSessionTranscriptRef.current
        );
        currentSessionTranscriptRef.current = '';
      }

      if (!isMicActiveRef.current) {
        return;
      }

      const remainingMs = MIC_SILENCE_TIMEOUT_MS - (Date.now() - lastSpeechActivityAtRef.current);
      if (remainingMs > 250 && micRestartCountRef.current < 8) {
        micRestartCountRef.current += 1;
        try {
          startRecognitionInstance(SpeechRecognitionCtor);
          return;
        } catch (restartErr) {
          console.warn('Cannot keep speech recognition open during hesitation:', restartErr);
        }
      }

      stopMicRecording();
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const loadPlacementSession = async (reset: boolean = false, requestedMode?: PlacementAssessmentMode) => {
    const runId = ++sessionRunIdRef.current;
    stopMicRecording();
    cancelActiveSpeechRef.current?.();
    scenarioVoiceService.stopAllAudio();
    setPlayingMessageId(null);
    setSynthesizingMessageId(null);
    setStreamingAiMessageId(null);
    isCompletingRef.current = false;
    hasCompletedResultRef.current = false;
    setIsLoading(true);
    setLoadError(null);
    setStrikeWarning(null);
    setIsConcluded(false);
    setFinalResult(null);
    setShowResultModal(false);

    try {
      const effectiveMode = requestedMode ?? (reset ? assessmentMode : undefined);
      const res = await placementTestService.startOrResume(reset, effectiveMode);
      if (!isMountedRef.current || sessionRunIdRef.current !== runId) return;

      if (res.success && res.data) {
        setSessionId(res.data.sessionId);
        setCurrentEvent(res.data.currentEvent || 'EVT-01');
        setAssessmentMode(res.data.assessmentMode ?? 'Initial');
        setContextPackage(res.data.contextPackage);
        const loadedMessages =
          res.data.messageHistory && res.data.messageHistory.length > 0
            ? res.data.messageHistory
            : res.data.openingMessage
            ? [res.data.openingMessage]
            : [];
        setMessages(loadedMessages);

        const openingToPlay =
          !res.data.isResumed && res.data.openingMessage
            ? res.data.openingMessage
            : loadedMessages.length === 1 && loadedMessages[0].sender === 'Ai'
            ? loadedMessages[0]
            : null;

        if (!res.data.isResumed && openingToPlay?.id) {
          setStreamingAiMessageId(openingToPlay.id);
        }
        turnStartTimeRef.current = Date.now();
        if (reset && searchParams.get('reset') === '1') {
          setSearchParams({}, { replace: true });
        }
        void refreshUser();

        // Tự động phát giọng đọc câu mồi đầu tiên của AI (truyền trực tiếp speakerId vì state contextPackage chưa kịp re-render)
        if (openingToPlay?.japaneseText) {
          void playAiSpeechWithLifecycle(
            openingToPlay.id,
            openingToPlay.japaneseText,
            res.data.contextPackage?.receptionistSpeakerId
          );
        }
      } else {
        setLoadError(res.message || 'Không thể tải phiên kiểm tra xếp lớp.');
      }
    } catch (err: any) {
      if (!isMountedRef.current || sessionRunIdRef.current !== runId) return;
      setLoadError(err.message || 'Lỗi kết nối máy chủ.');
    } finally {
      if (isMountedRef.current && sessionRunIdRef.current === runId) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    const shouldReset = searchParams.get('reset') === '1';
    const rawMode = searchParams.get('mode');
    const requestedMode: PlacementAssessmentMode | undefined =
      rawMode === 'LevelUpReassessment' || rawMode === 'PracticeRetake' ? rawMode : undefined;
    void placementTestService.getStatus().then((sRes) => {
      if (isMountedRef.current && sRes.success && sRes.data) {
        setAllowRetakeForTesting(sRes.data.allowRetakeForTesting ?? false);
      }
    });
    void loadPlacementSession(shouldReset, requestedMode);
    return () => {
      isMountedRef.current = false;
      sessionRunIdRef.current += 1;
      stopMicRecording();
    cancelActiveSpeechRef.current?.();
      scenarioVoiceService.stopAllAudio();
    };
  }, []);

  // Tổng hợp & tự động phát giọng đọc AI ở nền ngay khi sẵn sàng (không chặn hiển thị văn bản),
  // và resolve Promise khi âm thanh phát xong 100% (hoặc bị hủy/lỗi).
  const playAiSpeechWithLifecycle = (
    msgId: number,
    text: string,
    speakerIdOverride?: number
  ): Promise<void> => {
    stopMicRecording();
    cancelActiveSpeechRef.current?.();

    const token = ++speechTokenRef.current;
    const speakerId = speakerIdOverride ?? contextPackage?.receptionistSpeakerId;

    return new Promise<void>((resolve) => {
      let hasStartedPlayback = false;
      let hasFinished = false;
      let postStartFallbackTimer: number | null = null;
      let playbackEndSafetyTimer: number | null = null;

      const clearAllTimers = () => {
        if (postStartFallbackTimer !== null) {
          window.clearTimeout(postStartFallbackTimer);
          postStartFallbackTimer = null;
        }
        if (playbackEndSafetyTimer !== null) {
          window.clearTimeout(playbackEndSafetyTimer);
          playbackEndSafetyTimer = null;
        }
      };

      const ensurePlaybackEndSafetyTimer = () => {
        if (playbackEndSafetyTimer !== null || hasFinished) return;
        const estimatedMaxPlaybackMs = Math.min(75000, Math.max(20000, text.length * 550));
        playbackEndSafetyTimer = window.setTimeout(() => {
          finishNow();
        }, estimatedMaxPlaybackMs);
      };

      const finishNow = () => {
        if (hasFinished) return;
        hasFinished = true;
        clearAllTimers();
        if (cancelActiveSpeechRef.current === cancelCurrent) {
          cancelActiveSpeechRef.current = null;
        }
        if (isMountedRef.current && speechTokenRef.current === token) {
          setSynthesizingMessageId((prev) => (prev === msgId ? null : prev));
          setPlayingMessageId((prev) => (prev === msgId ? null : prev));
          if (!isMicActiveRef.current && !usedVoiceInputRef.current && !committedTranscriptRef.current.trim()) {
            turnStartTimeRef.current = Date.now();
          }
        }
        resolve();
      };

      const cancelCurrent = () => {
        finishNow();
      };
      cancelActiveSpeechRef.current = cancelCurrent;

      if (!text.trim()) {
        finishNow();
        return;
      }

      if (isMountedRef.current && speechTokenRef.current === token) {
        setPlayingMessageId(null);
        setSynthesizingMessageId(msgId);
      }

      scenarioVoiceService
        .playAiSpeechStreamed(
          text,
          speakerId,
          () => {
            finishNow();
          },
          undefined,
          () => {
            hasStartedPlayback = true;
            if (postStartFallbackTimer !== null) {
              window.clearTimeout(postStartFallbackTimer);
              postStartFallbackTimer = null;
            }
            if (isMountedRef.current && speechTokenRef.current === token) {
              setSynthesizingMessageId((prev) => (prev === msgId ? null : prev));
              setPlayingMessageId(msgId);
            }
            ensurePlaybackEndSafetyTimer();
          },
          undefined,
          35000
        )
        .then(() => {
          // Nếu trình duyệt chặn autoplay khiến onStart chưa bắn ngay, gỡ nhãn "Đang chuẩn bị giọng..." sau 1.5s
          if (!hasStartedPlayback && !hasFinished) {
            postStartFallbackTimer = window.setTimeout(() => {
              if (isMountedRef.current && speechTokenRef.current === token) {
                setSynthesizingMessageId((prev) => (prev === msgId ? null : prev));
              }
              ensurePlaybackEndSafetyTimer();
            }, 1500);
          }
        })
        .catch((err) => {
          console.warn('Playback error:', err);
          finishNow();
        });
    });
  };

  // Xử lý gửi tin nhắn của học viên lên Backend
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || isSending || isConcluded || !sessionId) return;

    const runId = sessionRunIdRef.current;
    const usedMicForTurn = isRecordingMic || isMicActiveRef.current || usedVoiceInputRef.current;
    const micDurationSec =
      usedMicForTurn && micStartedAtRef.current > 0
        ? Math.max(1.0, Number(((Date.now() - micStartedAtRef.current) / 1000).toFixed(1)))
        : 0;
    stopMicRecording();
    cancelActiveSpeechRef.current?.();
    scenarioVoiceService.stopAllAudio();
    usedVoiceInputRef.current = false;
    micStartedAtRef.current = 0;
    committedTranscriptRef.current = '';
    const userText = inputText.trim();
    setInputText('');
    setStreamingAiMessageId(null);
    setIsSending(true);
    setStrikeWarning(null);

    const latencySeconds = Math.max(0.5, (Date.now() - turnStartTimeRef.current) / 1000);

    // Optimistic UI: Tạo tạm tin nhắn người dùng hiển thị ngay lập tức
    const optimisticUserMsg: PlacementTestTurnMessageDto = {
      id: Date.now(),
      sender: 'User',
      japaneseText: userText,
      vietnameseMeaning: '',
      furiganaHtml: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const res = await placementTestService.sendMessage(sessionId, {
        message: userText,
        fallbackToTextInput: !usedMicForTurn,
        responseLatencySeconds: latencySeconds,
        speakingDurationSeconds: usedMicForTurn ? (micDurationSec || 3.0) : 0,
      });

      if (!isMountedRef.current || sessionRunIdRef.current !== runId) {
        if (isMountedRef.current) setIsSending(false);
        return;
      }

      if (res.success && res.data) {
        const turnData = res.data;

        // 1. Hiển thị NGAY LẬP TỨC cả bản dịch lượt nói học viên lẫn câu trả lời của AI (kèm hiệu ứng gõ chữ mượt như Scenario)
        setMessages((prev) => [...prev.slice(0, -1), turnData.userMessage, turnData.aiMessage]);
        if (turnData.aiMessage?.id) {
          setStreamingAiMessageId(turnData.aiMessage.id);
        }

        // Cập nhật trạng thái sự kiện hiện tại ngay khi nhận phản hồi
        setCurrentEvent(turnData.currentEvent);

        // Cảnh báo nếu học viên nói lạc đề hoặc vi phạm nguyên tắc
        if (turnData.isStrikeWarning && turnData.strikeWarningMessage) {
          setStrikeWarning(turnData.strikeWarningMessage);
        }

        setIsSending(false);
        turnStartTimeRef.current = Date.now();

        if (turnData.isConcluded) {
          setIsConcluded(true);
          void refreshUser();
        }

        // 2. Đường tiếng: tổng hợp VOICEVOX ở nền, xong lúc nào tự động phát lúc đó
        const aiText = turnData.aiMessage?.japaneseText || '';
        if (aiText) {
          void playAiSpeechWithLifecycle(turnData.aiMessage.id, aiText);
        }
      } else {
        setStrikeWarning(res.message || 'Lỗi xử lý phản hồi từ AI.');
        setIsSending(false);
      }
    } catch (err: any) {
      if (isMountedRef.current && sessionRunIdRef.current === runId) {
        setStrikeWarning(err.message || 'Lỗi gửi tin nhắn đến máy chủ.');
        setIsSending(false);
      }
    }
  };

  // Phát giọng đọc tiếng Nhật cho tin nhắn của AI
  const handlePlayAiSpeech = async (msgId: number, text: string) => {
    if (playingMessageId === msgId) {
      cancelActiveSpeechRef.current?.();
      scenarioVoiceService.stopAllAudio();
      return;
    }
    await playAiSpeechWithLifecycle(msgId, text);
  };

  // Toggle Micro thu âm (Web Speech API - giữ mở 5s sau âm thanh cuối để người học ngập ngừng)
  const handleToggleMic = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('Trình duyệt của bạn chưa hỗ trợ nhận diện giọng nói Web Speech API. Vui lòng nhập bằng bàn phím.');
      return;
    }

    if (isRecordingMic || isMicActiveRef.current) {
      stopMicRecording();
      return;
    }

    // Ngắt âm thanh AI đang tổng hợp/phát để không dội ngược vào micro
    cancelActiveSpeechRef.current?.();
    scenarioVoiceService.stopAllAudio();

    try {
      committedTranscriptRef.current = inputText.trim();
      currentSessionTranscriptRef.current = '';
      micRestartCountRef.current = 0;
      micStartedAtRef.current = Date.now();
      isMicActiveRef.current = true;
      lastSpeechActivityAtRef.current = Date.now();
      setMicSilenceProgress(0);
      startSilenceCountdownTimer();
      startRecognitionInstance(SpeechRecognition);
    } catch (err) {
      console.error('Cannot start speech recognition:', err);
      stopMicRecording();
    }
  };

  // Kết thúc bài kiểm tra và lấy kết quả tổng hợp
  const handleConcludeAndFetchResult = async () => {
    if (!sessionId) return;
    if (hasCompletedResultRef.current || finalResult) {
      setShowResultModal(true);
      return;
    }
    if (isCompletingRef.current) return;
    isCompletingRef.current = true;
    try {
      const res = await placementTestService.complete(sessionId);
      if (res.success && res.data && isMountedRef.current) {
        hasCompletedResultRef.current = true;
        setFinalResult(res.data);
        setShowResultModal(true);
        void refreshUser();
      }
    } catch (err) {
      console.error('Cannot complete session:', err);
    } finally {
      isCompletingRef.current = false;
    }
  };

  return (
    <div
      ref={room}
      {...roomRootProps(roomTheme, mobile ? 'jx-mobile-practice' : '')}
    >
      {/* ========================================================================= */}
      {/* 1. SPLIT-BOOK WORKSPACE (ĐỒNG BỘ VỚI PHÒNG HỘI THOẠI AI)                  */}
      {/* ========================================================================= */}
      <div className="so-book" style={{ margin: mobile ? 0 : '12px auto', width: '100%' }}>
        {/* ============================================================ */}
        {/* TRANG TRÁI: Thông tin phòng & Bối cảnh (không có tab con dọc) */}
        {/* ============================================================ */}
        <aside className="so-page notes">
          <header className="so-scene">
            <button
              type="button"
              onClick={() => setShowLeaveModal(true)}
              aria-label="Rời phòng"
              title="Tạm dừng và rời phòng"
              className="so-icb"
            >
              <Icon name="arrow_back" size={20} />
            </button>
            <div className="shrink-0">
              <LivingAvatar
                size="sm"
                avatarState={playingMessageId ? 'speaking' : 'idle'}
                personaName="フロント 山田"
                personaRole="Lễ tân"
                scenarioTitle="Khách sạn Sakura"
                archetype="hospitality"
                hideLabel
              />
            </div>
            <div className="so-tt min-w-0">
              <p className="t flex flex-wrap items-center gap-1.5">
                <span className="nm truncate" title="Khách sạn Sakura (ホテルさくら)">
                  Khách sạn Sakura (ホテルさくら)
                </span>
              </p>
              <p className="s truncate" title="Lễ tân Yamada (フロント 山田)">
                Đối thoại cùng: Lễ tân Yamada (フロント 山田)
              </p>
            </div>
          </header>

          {/* Nội dung Bối cảnh trực tiếp trên trang giấy trái (không đóng hộp trắng rời rạc) */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[var(--shu)]">場面</span>
                <h2 className="m-0 text-[15px] font-bold text-[var(--sumi)]">Bối cảnh phòng</h2>
              </div>
              {mobile && (
                <button
                  type="button"
                  onClick={() => setIsContextExpanded((prev) => !prev)}
                  className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sumi-muted)] cursor-pointer"
                >
                  {isContextExpanded ? 'Thu gọn' : 'Xem bối cảnh'}
                </button>
              )}
            </div>

            {(!mobile || isContextExpanded) && (
              <div className="space-y-4">
                <p className="m-0 text-[13.5px] leading-relaxed text-[var(--sumi)]">
                  Bạn vừa đến sảnh <strong>Khách sạn Sakura (Tokyo)</strong> sau chuyến bay dài và đến quầy lễ tân làm thủ tục nhận phòng.
                </p>

                <div className="border-t border-[var(--line)]">
                  <div className="border-b border-[var(--line)] py-3.5">
                    <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                      Thông tin đặt phòng
                    </div>
                    <p className="m-0 text-[13px] leading-relaxed text-[var(--sumi-muted)]">
                      Phòng Standard cho 3 đêm, có ghi chú <em>ưu tiên phòng yên tĩnh</em> (bạn có thể tự do xưng tên thật hoặc bất kỳ tên nào).
                    </p>
                  </div>

                  <div className="border-b border-[var(--line)] py-3.5">
                    <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                      Tình huống phát sinh
                    </div>
                    <p className="m-0 text-[13px] leading-relaxed text-[var(--sumi-muted)]">
                      Trong quá trình sắp xếp, lễ tân thông báo không còn trống phòng Standard yên tĩnh như yêu cầu ban đầu.
                    </p>
                  </div>

                  <div className="py-3.5">
                    <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--shu)]">
                      Nhiệm vụ của bạn
                    </div>
                    <p className="m-0 text-[13px] leading-relaxed text-[var(--sumi)]">
                      Trao đổi với lễ tân để giải quyết việc nhận phòng, sau đó hỏi thêm thông tin về việc đăng ký bữa sáng tại khách sạn.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 text-[11.5px] text-[var(--sumi-faint)]">
                  <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--shu)]" />
                  <span>Không giới hạn từ vựng hay ngữ pháp — bạn trả lời tự nhiên theo cách của mình.</span>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* ============================================================ */}
        {/* TRANG PHẢI: Hội thoại AI                                      */}
        {/* ============================================================ */}
        <main className="so-page chat">
          {/* Header trang phải: 会話 Hội thoại + nhãn Luyện lại (chỉ khi luyện lại) + các nút điều khiển */}
          <header className="so-ph flex items-center justify-between gap-2 px-4 sm:px-6 border-b border-[var(--line)]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-[var(--shu)] shrink-0">会話</span>
              <span className="text-[15px] font-bold text-[var(--sumi)] shrink-0">Hội thoại</span>
              {assessmentMode === 'PracticeRetake' && (
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${getModeBadgeMeta(assessmentMode).cls}`}>
                  Luyện lại
                </span>
              )}
              {assessmentMode === 'LevelUpReassessment' && (
                <span className={`hidden sm:inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${getModeBadgeMeta(assessmentMode).cls}`}>
                  Đánh giá nâng trình
                </span>
              )}
            </div>

            <div className="jx-practice-tools flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Nút Làm lại bài mới */}
              {allowRetakeForTesting && (
                <button
                  type="button"
                  disabled={isLoading || isSending}
                  onClick={() => (mobile ? setPendingAction('restart') : void loadPlacementSession(true))}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper-50)] px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-[var(--sumi)] hover:border-[var(--ai)] hover:text-[var(--ai)] transition active:scale-95 cursor-pointer disabled:opacity-50"
                  title="Huỷ phiên đang làm dở và bắt đầu lại bài kiểm tra từ đầu (Reset)"
                >
                  <RefreshIcon className="w-3.5 h-3.5 text-[var(--ai)]" />
                  <span className="hidden md:inline">Làm lại</span>
                </button>
              )}

              {/* Nút Rảnh tay */}
              <button
                type="button"
                onClick={() => setIsHandsFreeMode(!isHandsFreeMode)}
                className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-2.5 py-1.5 text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  isHandsFreeMode
                    ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)] ring-1 ring-[var(--ai)]/30'
                    : 'border-[var(--line)] bg-[var(--paper-50)] text-[var(--sumi-muted)] hover:border-[var(--ai)]'
                }`}
              >
                {isHandsFreeMode ? (
                  <PhoneCallIcon className="w-3.5 h-3.5 animate-pulse text-[var(--ai)]" />
                ) : (
                  <HandIcon className="w-3.5 h-3.5 text-[var(--sumi-muted)]" />
                )}
                <span className="hidden sm:inline">Rảnh tay</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isHandsFreeMode ? 'bg-[var(--ai)] text-[var(--on-ai)]' : 'bg-[var(--paper-200)] text-[var(--sumi-muted)]'
                  }`}
                >
                  {isHandsFreeMode ? 'BẬT' : 'TẮT'}
                </span>
              </button>

              {/* Dropdown Cài đặt */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                    isSettingsOpen
                      ? 'border-[var(--ai)] bg-[var(--ai-soft)] text-[var(--ai)]'
                      : 'border-[var(--line)] bg-[var(--paper-50)] text-[var(--sumi-muted)] hover:border-[var(--ai)]'
                  }`}
                  title="Cài đặt hỗ trợ (Dịch nghĩa)"
                >
                  <SettingsIcon className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Cài đặt</span>
                  {showTranslation && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--ai)]" />
                  )}
                </button>

                {isSettingsOpen && (
                  <div className="jx-practice-settings absolute right-0 top-full mt-2 z-[200] w-72 rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] p-4 shadow-xl text-xs space-y-3">
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                      <span className="font-bold text-[var(--sumi)] text-sm">Cài đặt hiển thị</span>
                      <button
                        type="button"
                        onClick={() => setIsSettingsOpen(false)}
                        className="text-[var(--sumi-faint)] hover:text-[var(--sumi)] cursor-pointer font-bold"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[var(--sumi)] m-0">Dịch nghĩa tiếng Việt</p>
                        <p className="text-[11px] text-[var(--sumi-faint)] m-0">Hiển thị bản dịch dưới câu</p>
                      </div>
                      <Switch checked={showTranslation} onChange={(checked) => setShowTranslation(checked)} />
                    </div>
                  </div>
                )}
              </div>

              {/* Nút Kết thúc sớm / Hoàn thành phiên */}
              {isConcluded || currentEvent === 'EVT-05' || currentEvent === 'CONCLUDED' ? (
                <button
                  type="button"
                  onClick={() => void handleConcludeAndFetchResult()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500 bg-emerald-600 px-3 sm:px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 whitespace-nowrap cursor-pointer active:scale-95 animate-pulse"
                  title="Đã đến bước tổng kết cuối cùng! Bấm để hoàn tất phiên và nhận bảng điểm"
                >
                  <span>✓</span>
                  <span className="hidden sm:inline">Hoàn thành phiên</span>
                  <span className="sm:hidden">Hoàn thành</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => (mobile ? setPendingAction('finish') : void handleConcludeAndFetchResult())}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[var(--danger)] transition hover:opacity-90 whitespace-nowrap cursor-pointer active:scale-95"
                  title="Hoàn tất bài thi sớm để xem bảng điểm và trình độ ước tính"
                >
                  <span className="hidden sm:inline">Kết thúc sớm</span>
                  <span className="sm:hidden">Kết thúc</span>
                </button>
              )}
            </div>
          </header>

          {mobile && pendingAction && (
            <PracticeConfirmation
              title={pendingAction === 'restart' ? 'Làm lại bài kiểm tra?' : 'Kết thúc sớm bài kiểm tra?'}
              description={pendingAction === 'restart' ? 'Bài đang làm sẽ bị hủy. Bài mới bắt đầu từ câu đầu tiên.' : 'Bạn sẽ dừng bài kiểm tra và xem kết quả hiện tại.'}
              confirmLabel={pendingAction === 'restart' ? 'Làm lại từ đầu' : 'Kết thúc sớm'}
              onCancel={() => setPendingAction(null)}
              onConfirm={() => {
                setPendingAction(null);
                if (pendingAction === 'restart') void loadPlacementSession(true);
                else void handleConcludeAndFetchResult();
              }}
            />
          )}

          {/* Cảnh báo vi phạm / Lạc đề nếu có */}
          {strikeWarning && (
            <div className="bg-[var(--warning-soft)] border-b border-[var(--warning)]/30 px-4 py-2.5 text-xs text-[var(--sumi)] flex items-center justify-between z-20">
              <div className="flex items-center gap-2">
                <AlertCircleIcon className="w-4 h-4 text-[var(--warning)] shrink-0" />
                <span className="font-medium">{strikeWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => setStrikeWarning(null)}
                className="text-[var(--sumi-muted)] hover:text-[var(--sumi)] font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Vùng cuộn tin nhắn */}
          <div className="so-chat">
            <div className="so-chat-in">
              {/* Loading State Skeleton */}
              {isLoading && (
                <div className="p-8 text-center text-xs text-[var(--sumi-muted)] space-y-2">
                  <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-[var(--ai)] border-t-transparent" />
                  <p>Đang chuẩn bị phòng kiểm tra năng lực...</p>
                </div>
              )}

              {/* Load Error */}
              {loadError && (
                <div className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-4 text-center text-xs text-[var(--danger)] space-y-3">
                  <p className="font-bold">Không thể mở phiên kiểm tra:</p>
                  <p>{loadError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {allowRetakeForTesting && (
                      <button
                        type="button"
                        onClick={() => void loadPlacementSession(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--danger)] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:opacity-90 cursor-pointer"
                      >
                        <span>🔄 Bắt đầu bài kiểm tra mới</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('/placement-test/history')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--danger)]/30 bg-[var(--paper-50)] px-3 py-1.5 text-xs font-bold text-[var(--danger)] hover:opacity-90 cursor-pointer"
                    >
                      <span>📜 Xem lịch sử xếp lớp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper-50)] px-3 py-1.5 text-xs font-bold text-[var(--sumi)] hover:bg-[var(--paper-100)] cursor-pointer"
                    >
                      <span>← Về trang chủ</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Danh sách tin nhắn đối thoại */}
              {messages.map((msg) => {
                const isAi = msg.sender === 'Ai';

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 transition-all duration-300 animate-slide-up ${
                      isAi ? '' : 'justify-end'
                    }`}
                  >
                    {/* Living Avatar AI bên trái bubble */}
                    {isAi && (
                      <div className="shrink-0 pt-0.5">
                        <LivingAvatar
                          size="sm"
                          avatarState={playingMessageId === msg.id ? 'speaking' : 'idle'}
                          personaName="フロント 山田"
                          personaRole="Lễ tân"
                          scenarioTitle="Khách sạn Sakura"
                          archetype="hospitality"
                          hideLabel
                        />
                      </div>
                    )}

                    {/* Chat Bubble chuẩn sổ Hội thoại AI */}
                    <div
                      className={`group relative max-w-[82%] rounded-2xl p-4 transition ${
                        isAi
                          ? 'rounded-tl-sm border-[1.5px] border-[var(--sumi)] bg-[var(--paper-50)] text-[var(--sumi)]'
                          : 'rounded-tr-sm bg-[var(--ai)] text-[var(--on-ai)] shadow-sm'
                      }`}
                    >
                      {/* Bubble Header */}
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-semibold ${
                            isAi ? 'text-[var(--sumi-muted)]' : 'opacity-80'
                          }`}
                        >
                          {isAi ? 'フロント 山田' : 'Bạn'}
                        </span>

                        {isAi && (
                          <div className="flex items-center gap-1.5">
                            {playingMessageId === msg.id ? (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-800">
                                ĐANG NÓI
                              </span>
                            ) : synthesizingMessageId === msg.id ? (
                              <span className="inline-flex items-center gap-1 rounded bg-[var(--ai-soft)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--ai)]">
                                <span className="inline-block h-2.5 w-2.5 animate-spin rounded-full border border-[var(--ai)] border-t-transparent" />
                                <span>Đang chuẩn bị giọng...</span>
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => void handlePlayAiSpeech(msg.id, msg.japaneseText)}
                              className="rounded-full border border-[var(--line)] bg-[var(--paper-100)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--sumi-muted)] hover:border-[var(--ai)] hover:text-[var(--sumi)] transition active:scale-95 cursor-pointer flex items-center gap-1"
                              title={playingMessageId === msg.id ? 'Dừng phát âm thanh' : 'Nghe lại câu nói này'}
                            >
                              <VolumeIcon className="w-3 h-3 text-[var(--ai)]" />
                              <span>{playingMessageId === msg.id ? 'Dừng' : 'Nghe lại'}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Japanese Utterance */}
                      <div className="text-[15.5px] font-medium leading-relaxed tracking-wide min-h-[1.6rem]">
                        {isAi && streamingAiMessageId === msg.id ? (
                          <p className="m-0">
                            <TypewriterText
                              text={msg.japaneseText}
                              baseSpeedMs={20}
                              onComplete={() =>
                                setStreamingAiMessageId((prev) => (prev === msg.id ? null : prev))
                              }
                            />
                          </p>
                        ) : (
                          <p className="m-0">{msg.japaneseText}</p>
                        )}
                      </div>

                      {/* Vietnamese Meaning */}
                      {showTranslation && msg.vietnameseMeaning && (
                        <div
                          className={`mt-2 border-t pt-2 text-[13px] leading-relaxed transition-all duration-500 ease-out ${
                            isAi
                              ? 'border-[var(--line)] text-[var(--sumi-muted)]'
                              : 'border-white/25 opacity-95'
                          } ${
                            isAi && streamingAiMessageId === msg.id
                              ? 'opacity-0 translate-y-1 pointer-events-none'
                              : 'opacity-100 translate-y-0'
                          }`}
                        >
                          {msg.vietnameseMeaning}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Sending Indicator */}
              {isSending && (
                <div className="flex items-start gap-3 animate-slide-up">
                  <div className="shrink-0 pt-0.5">
                    <LivingAvatar
                      size="sm"
                      avatarState="thinking"
                      personaName="フロント 山田"
                      personaRole="Lễ tân"
                      scenarioTitle="Khách sạn Sakura"
                      archetype="hospitality"
                      hideLabel
                    />
                  </div>
                  <div className="rounded-2xl rounded-tl-sm border border-[var(--line)] bg-[var(--paper-100)] px-4 py-3 text-xs text-[var(--sumi-muted)] flex items-center gap-2">
                    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-[var(--ai)] border-t-transparent" />
                    <span>Lễ tân Yamada đang lắng nghe và suy nghĩ câu phản hồi...</span>
                  </div>
                </div>
              )}

              {/* Phiên đã kết thúc Banner */}
              {isConcluded && (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-4 text-center text-xs text-emerald-950 space-y-2 animate-fade-in">
                  <CheckCircleIcon className="w-6 h-6 text-emerald-600 mx-auto" />
                  <p className="font-bold text-sm">Bài kiểm tra xếp lớp đã kết thúc!</p>
                  <p className="text-emerald-800">
                    Toàn bộ các sự kiện đối thoại cần thiết đã được ghi nhận. Bấm nút dưới đây để xem phân tích năng lực.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleConcludeAndFetchResult()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 cursor-pointer active:scale-95"
                  >
                    <span>📊 Xem kết quả xếp lớp chi tiết</span>
                  </button>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Bottom Composer (pill giống Hội thoại AI) */}
          <div className="so-dock jx-practice-composer">
            <form
              onSubmit={handleSendMessage}
              className={`flex items-center gap-2 rounded-full border p-1.5 pl-2 transition ${
                isRecordingMic
                  ? 'border-rose-400 bg-rose-50/40 ring-2 ring-rose-200/60'
                  : 'border-[var(--line)] bg-[var(--paper-100)] focus-within:border-[var(--ai)]'
              }`}
            >
              {/* Button Micro thu âm */}
              <div className="relative inline-flex shrink-0">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={isSending || isConcluded}
                  className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all cursor-pointer select-none overflow-hidden ${
                    isRecordingMic
                      ? 'bg-rose-600 text-white shadow-md min-w-[96px] animate-pulse'
                      : 'bg-[var(--ai-soft)] text-[var(--ai)] hover:opacity-90 active:scale-95 min-w-[74px]'
                  }`}
                  title="Bấm để nói tiếng Nhật bằng micro (tự động tắt sau 5s im lặng kể từ âm thanh cuối)"
                >
                  <span className="flex items-center gap-1.5">
                    <MicIcon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isRecordingMic ? 'text-white' : 'text-[var(--ai)]'
                      }`}
                    />
                    <span className="whitespace-nowrap flex items-center gap-1.5">
                      <span>{isRecordingMic ? 'Đang nghe...' : 'Nói'}</span>
                      {isRecordingMic && micSilenceProgress > 0 && (
                        <span
                          className="absolute bottom-0 left-0 h-1 bg-white/80 transition-all duration-75 ease-linear rounded-full pointer-events-none"
                          style={{ width: `${Math.max(0, Math.min(100, (1 - micSilenceProgress) * 100))}%` }}
                        />
                      )}
                      {!isRecordingMic && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                          title="STT Sẵn sàng"
                        />
                      )}
                    </span>
                  </span>
                </button>
              </div>

              {/* Text input */}
              <input
                type="text"
                value={inputText}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setInputText(nextVal);
                  if (!isMicActiveRef.current) {
                    committedTranscriptRef.current = nextVal;
                    if (!nextVal.trim()) {
                      usedVoiceInputRef.current = false;
                    }
                  }
                }}
                placeholder={
                  isRecordingMic
                    ? 'Đang lắng nghe giọng nói tiếng Nhật của bạn...'
                    : 'Nhập câu trả lời bằng tiếng Nhật... (Enter để gửi)'
                }
                disabled={isSending || isConcluded}
                className="flex-1 min-w-0 bg-transparent border-0 px-2 py-2 text-sm text-[var(--sumi)] placeholder:text-[var(--sumi-faint)] outline-none"
              />

              {/* Send Button (đồng bộ class .ht-send + icon send giống phòng Hội thoại AI) */}
              <button
                type="submit"
                disabled={!inputText.trim() || isSending || isConcluded}
                className="ht-send"
                aria-label="Gửi"
              >
                {isSending ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <>
                    <Icon name="send" size={18} />
                    <span>Gửi</span>
                  </>
                )}
              </button>
            </form>

            <div className="px-2 text-[11px] text-[var(--sumi-faint)]">
              <span>Mẹo: Bạn có thể tự do gõ phím hoặc bấm Mic để nói. Hệ thống hỗ trợ cả hai phương thức.</span>
            </div>
          </div>
        </main>
      </div>

      {/* ========================================================================= */}
      {/* 3. MODAL KẾT QUẢ ĐÁNH GIÁ (PLACEMENT TEST RESULT MODAL)                    */}
      {/* ========================================================================= */}
      {showResultModal && finalResult && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="placement-result-title"
        >
          <div className="w-full max-w-[560px] max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] shadow-2xl animate-scale-up">
            <div className="p-6 sm:p-7 space-y-5">
              {/* Đầu đề đồng bộ Giấy & Mực */}
              <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] pb-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tracking-wide text-[var(--shu)]">結果</span>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sumi-faint)]">
                      {getModeBadgeMeta(finalResult.assessmentMode ?? assessmentMode).label}
                    </span>
                  </div>
                  <h2
                    id="placement-result-title"
                    className="m-0 text-xl sm:text-[22px] font-bold leading-snug text-[var(--sumi)] font-serif"
                  >
                    Kết quả đánh giá xếp lớp sơ bộ
                  </h2>
                  <p className="m-0 text-xs text-[var(--sumi-muted)]">
                    Dựa trên kịch bản đối thoại tại Khách sạn Sakura (0 Credit)
                  </p>
                </div>

                {/* Huy hiệu trình độ ước tính */}
                <div className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--ai-soft)] px-4 py-2.5 text-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ai)]">
                    Trình độ
                  </div>
                  <div className="text-2xl font-extrabold leading-tight tabular-nums text-[var(--ai)]">
                    {finalResult.initialEstimatedLevel}
                  </div>
                </div>
              </div>

              {/* Điểm tổng thể + Độ tin cậy */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--paper-100)] px-4 py-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-medium text-[var(--sumi-muted)]">Điểm tổng thể</span>
                  <strong className="text-lg font-extrabold tabular-nums text-[var(--sumi)]">
                    {finalResult.overallScore}/100
                  </strong>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[var(--sumi-muted)]">Độ tin cậy:</span>
                  <span className="rounded-md border border-[var(--line)] bg-[var(--paper-50)] px-2 py-0.5 font-bold text-[var(--sumi)]">
                    {finalResult.initialConfidenceTier}
                  </span>
                </div>
              </div>

              {/* 4 chỉ số đánh giá (đồng bộ 1 tông màu nhấn) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 py-1">
                {[
                  { label: 'Nhiệm vụ giao tiếp', score: finalResult.taskFulfillmentScore },
                  { label: 'Độ chuẩn ngữ pháp', score: finalResult.grammarAccuracyScore },
                  { label: 'Vốn từ vựng', score: finalResult.vocabularyRangeScore },
                  { label: 'Văn phong xã hội', score: finalResult.pragmaticsScore },
                ].map((metric) => {
                  const pct = Math.max(0, Math.min(100, Number(metric.score) || 0));
                  return (
                    <div key={metric.label}>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-[var(--sumi-muted)]">{metric.label}</span>
                        <strong className="tabular-nums text-[var(--sumi)]">{metric.score}/100</strong>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
                        <div
                          className="h-full rounded-full bg-[var(--ai)] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Nhận xét tổng hợp */}
              {finalResult.summaryFeedback && (
                <div className="space-y-1.5 border-t border-[var(--line)] pt-4">
                  <div className="text-xs font-bold text-[var(--sumi)]">Nhận xét tổng hợp</div>
                  <p className="m-0 text-[13px] leading-relaxed text-[var(--sumi-muted)]">
                    {finalResult.summaryFeedback}
                  </p>
                </div>
              )}

              {/* Disclaimer */}
              {finalResult.disclaimer && (
                <p className="m-0 text-[11px] leading-relaxed text-[var(--sumi-faint)]">
                  {finalResult.disclaimer}
                </p>
              )}

              {/* 3 nút hành động */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 border-t border-[var(--line)] pt-3">
                <div className="flex items-center gap-2">
                  {allowRetakeForTesting && (
                    <button
                      type="button"
                      onClick={() => void loadPlacementSession(true)}
                      className="flex-1 sm:flex-initial rounded-lg border border-[var(--line)] bg-transparent px-3.5 py-2 text-xs font-semibold text-[var(--sumi)] hover:border-[var(--ai)] hover:text-[var(--ai)] transition cursor-pointer active:scale-95"
                    >
                      Thử lại bài mới
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/placement-test/history')}
                    className="flex-1 sm:flex-initial rounded-lg border border-[var(--line)] bg-transparent px-3.5 py-2 text-xs font-semibold text-[var(--sumi)] hover:border-[var(--ai)] hover:text-[var(--ai)] transition cursor-pointer active:scale-95"
                  >
                    Xem lịch sử
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="rounded-lg bg-[var(--ai)] px-5 py-2 text-xs font-bold text-[var(--on-ai)] hover:bg-[var(--ai-hover)] transition cursor-pointer active:scale-95"
                >
                  Về trang chủ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. MODAL XÁC NHẬN RỜI PHÒNG                                               */}
      {/* ========================================================================= */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in">
          <div className="w-full max-w-sm rounded-3xl border border-[var(--line)] bg-white p-5 shadow-2xl space-y-4 animate-scale-up">
            <h3 className="font-bold text-base text-[var(--sumi)]">Tạm dừng bài kiểm tra?</h3>
            <p className="text-xs text-[var(--sumi-muted)] leading-relaxed">
              Tiến trình làm bài hiện tại đã được lưu lại trên hệ thống. Bạn có thể quay lại tiếp tục bất cứ lúc nào mà không bị mất dữ liệu.
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="flex-1 rounded-xl border border-[var(--line)] py-2 text-xs font-semibold text-[var(--sumi)] hover:bg-[var(--paper-100)] transition cursor-pointer"
              >
                Ở lại làm tiếp
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="flex-1 rounded-xl bg-red-600 py-2 text-xs font-semibold text-white hover:bg-red-700 transition cursor-pointer"
              >
                Tạm dừng &amp; Về trang chủ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
