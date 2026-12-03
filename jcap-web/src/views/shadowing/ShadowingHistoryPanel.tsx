import React, { useEffect, useRef, useState } from 'react';
import { Button, EmptyState, IconButton, JlptBadge, ScoreRing, SegmentedControl, TextField } from '../../components/jcap';
import { friendlyDateTime } from '../../utils/resultsDisplay';
import { useNavigate } from 'react-router-dom';
import { shadowingService } from '../../services/shadowingService';
import { shadowingStorageService } from '../../services/shadowingStorageService';
import type { ShadowingSentenceItem } from '../../types/shadowing';
import { voicevoxService } from '../../services/voicevoxService';
import { fromServerSession, isLegacyHistorySession, measuredScore, mergeHistory } from '../../utils/shadowingHistory';
import { sessionRankTitle } from '../../utils/shadowingSessionScores';
import { JapaneseSentenceDiffView } from '../../components/shadowing/JapaneseSentenceDiffView';
import type { ShadowingPracticeSession } from '../../types/shadowingProgress';
import { useAuth } from '../../contexts/AuthContext';

/**
 * Tab Shadowing của trang Kết quả (HANDOFF mục 9f, vòng 3): tóm tắt (điểm trung bình, số phút),
 * các buổi đã luyện có tìm kiếm và lọc JLPT, mở từng buổi để xem lại từng câu.
 * Không còn bộ lọc và hai cột "Giáo trình", "Bài học" vì server không gửi dữ liệu này.
 */

const HISTORY_PAGE_SIZE = 8;
type JlptFilter = 'all' | 'N5' | 'N4' | 'N3';
const getVoicevoxSpeakerId = (): number =>
  Number(localStorage.getItem('jcap_voicevox_selected_id')) || 3;

// Ngưỡng chỉ dùng để TÔ MÀU điểm đã lưu; khớp ShadowingScoring (backend): 80 / 65. Tier thật được lưu cùng kết quả.
const scoreTier = (score: number): 'green' | 'yellow' | 'red' =>
  score >= 80 ? 'green' : score >= 65 ? 'yellow' : 'red';

const TIER_VIEW = {
  green: { cls: 'good', label: 'Tốt' },
  yellow: { cls: 'mid', label: 'Khá' },
  red: { cls: 'low', label: 'Cần sửa' },
} as const;

/** "6/6 câu đã chấm, khớp nội dung 92%, luyện 3 phút 20 giây" (bỏ phần không có dữ liệu) */
const sessionSummaryLine = (session: ShadowingPracticeSession, contentScore: number | null): string => {
  const parts = [`${session.sentenceScores.length}/${session.totalSentences || session.sentenceScores.length} câu đã chấm`];
  if (contentScore != null) parts.push(`khớp nội dung ${contentScore}%`);
  if (typeof session.durationSeconds === 'number') {
    const m = Math.floor(session.durationSeconds / 60);
    const sec = session.durationSeconds % 60;
    parts.push(`luyện ${m > 0 ? `${m} phút ` : ''}${sec} giây`);
  }
  return parts.join(', ');
};

export const ShadowingHistoryPanel: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const learnerId = user?.id || user?.email || 'guest_learner';

  const [historyList, setHistoryList] = useState<ShadowingPracticeSession[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [jlptFilter, setJlptFilter] = useState<JlptFilter>('all');
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState<number>(1);
  // Cache câu thoại (bản dịch tiếng Việt, audio mẫu) theo dialogueId, tải khi mở chi tiết
  const [dialogueSentences, setDialogueSentences] = useState<Record<number, ShadowingSentenceItem[]>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audioRef.current?.pause(), []);

  // Buổi luyện lưu ở backend + bản ghi cũ còn trong trình duyệt (trước khi lịch sử được lưu ở backend)
  useEffect(() => {
    let alive = true;
    (async () => {
      setIsLoading(true);
      const localHistory = shadowingStorageService.getHistoryList(learnerId);
      const serverRes = await shadowingService.getHistory();
      const serverHistory = serverRes.success && serverRes.data
        ? serverRes.data.map((record) => fromServerSession(record, learnerId))
        : [];
      if (!alive) return;
      setHistoryList(mergeHistory(serverHistory, localHistory));
      setIsLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [learnerId]);

  // History stats computation
  const avgHistoryScore =
    historyList.length > 0
      ? Math.round(
          (historyList.reduce((sum, h) => sum + (h.averageScore || 0), 0) /
            historyList.length) *
            10
        ) / 10
      : 0;

  // Chỉ cộng thời lượng thực đã lưu; bản ghi thiếu thời lượng không bị gán giá trị mặc định.
  const totalHistoryMinutes = Math.round(
    historyList.reduce((sum, h) => sum + (h.durationSeconds ?? 0), 0) / 60
  );
  const totalScoredSentences = historyList.reduce((sum, h) => sum + h.sentenceScores.length, 0);

  const filteredHistory = historyList.filter((session) => {
    const matchesSearch =
      !historySearch.trim() ||
      session.dialogueTitle.toLowerCase().includes(historySearch.toLowerCase()) ||
      (session.scenarioTitle &&
        session.scenarioTitle.toLowerCase().includes(historySearch.toLowerCase()));
    const matchesLevel = jlptFilter === 'all' || session.jlptLevel === jlptFilter;
    return matchesSearch && matchesLevel;
  });

  const totalHistoryPages = Math.max(1, Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE));
  const currentHistoryPage = Math.min(Math.max(1, historyPage), totalHistoryPages);
  const pagedHistory = filteredHistory.slice(
    (currentHistoryPage - 1) * HISTORY_PAGE_SIZE,
    currentHistoryPage * HISTORY_PAGE_SIZE
  );

  const handleToggleHistoryDetail = async (session: ShadowingPracticeSession) => {
    if (expandedHistoryId === session.id) {
      setExpandedHistoryId(null);
      return;
    }
    setExpandedHistoryId(session.id);
    if (dialogueSentences[session.dialogueId]) return;
    const res = await shadowingService.getDetail(session.dialogueId);
    if (res.success && res.data) {
      const sentences = res.data.sentences;
      setDialogueSentences((prev) => ({ ...prev, [session.dialogueId]: sentences }));
    }
  };

  const handleRestartFromHistory = (session: ShadowingPracticeSession) => {
    navigate(`/shadowing/practice/${session.dialogueId}?role=${session.role}&restart=true`);
  };

  const playAudio = (url: string) => {
    audioRef.current?.pause();
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.play().catch(() => undefined);
  };

  const handlePlaySample = async (text?: string, url?: string | null) => {
    if (url) {
      playAudio(url);
      return;
    }
    if (!text) return;
    try {
      playAudio(await voicevoxService.getAudioUrl(text, getVoicevoxSpeakerId()));
    } catch {
      // Không phát được audio mẫu: bỏ qua, người học vẫn xem được điểm
    }
  };

  if (isLoading) {
    return (
      <div className="kq-skel" role="status" aria-label="Đang tải lịch sử Shadowing">
        <div className="kq-sum" aria-hidden="true">
          <span className="kq-sk0" style={{ width: 72, height: 72, borderRadius: '50%' }} />
          <span className="kq-sk0" style={{ width: 180, height: 16 }} />
        </div>
        <ol className="kq-list" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="kq-skrow">
              <span className="kq-sk0" style={{ width: 44, height: 44, borderRadius: '50%' }} />
              <span className="kq-sk0" style={{ width: '60%', height: 16 }} />
              <span className="kq-sk0" style={{ width: 40, height: 40 }} />
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (historyList.length === 0) {
    return (
      <div className="kq-empty">
        <EmptyState
          icon="record_voice_over"
          title="Bạn chưa có buổi Shadowing nào"
          action={<Button variant="primary" icon="library_books" onClick={() => navigate('/shadowing')}>Mở thư viện Shadowing</Button>}
        >
          Luyện xong một bài, điểm từng câu sẽ được lưu ở đây.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="kq-tab">
      {/* Tóm tắt */}
      <section className="kq-sum" aria-label="Tóm tắt Shadowing">
        <div className="it">
          <ScoreRing value={Math.round(avgHistoryScore)} size={72} />
          <div>
            <b>Điểm trung bình</b>
            <p>Tính trên {historyList.length} buổi đã luyện</p>
          </div>
        </div>
        <span className="sep" aria-hidden="true" />
        <div className="it">
          <span className="kq-num big">{totalHistoryMinutes}</span>
          <div>
            <b>phút luyện tổng cộng</b>
            <p>{totalScoredSentences} câu đã được chấm</p>
          </div>
        </div>
      </section>

      <section className="kq-sec" aria-labelledby="kq-sh-h">
        <div className="kq-sh">
          <h2 id="kq-sh-h">
            Các buổi đã luyện
            <span className="n">{filteredHistory.length}</span>
          </h2>
          <div className="kq-flt">
            <TextField
              type="search"
              icon="search"
              value={historySearch}
              onChange={(e) => {
                setHistorySearch(e.target.value);
                setHistoryPage(1);
              }}
              placeholder="Tìm tên bài"
              aria-label="Tìm theo tên bài hoặc tình huống"
            />
            <SegmentedControl
              size="sm"
              ariaLabel="Lọc theo cấp JLPT"
              value={jlptFilter}
              onChange={(v) => {
                setJlptFilter(v as JlptFilter);
                setHistoryPage(1);
              }}
              options={[
                { value: 'all', label: 'Mọi cấp' },
                { value: 'N5', label: 'N5' },
                { value: 'N4', label: 'N4' },
                { value: 'N3', label: 'N3' },
              ]}
            />
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="kq-empty">
            <EmptyState
              icon="search_off"
              compact
              title="Không có buổi nào khớp bộ lọc"
              action={
                <Button
                  onClick={() => {
                    setHistorySearch('');
                    setJlptFilter('all');
                    setHistoryPage(1);
                  }}
                >
                  Xoá bộ lọc
                </Button>
              }
            >
              Thử đổi cấp JLPT hoặc từ khoá.
            </EmptyState>
          </div>
        ) : (
          <ol className="kq-list kq-shl">
            {pagedHistory.map((session) => {
              const isExpanded = expandedHistoryId === session.id;
              const isLegacy = isLegacyHistorySession(session);
              const contentScore = measuredScore(session.contentMatchScore ?? session.accuracyScore);
              const detailSentences = dialogueSentences[session.dialogueId];
              const detailId = `kq-sdet-${session.id}`;

              return (
                <li key={session.id} className={isExpanded ? 'open' : undefined}>
                  <div className="kq-srow">
                    <span className="tt">
                      <span className="t">{session.dialogueTitle}</span>
                      <span className="m">
                        {friendlyDateTime(session.completedAt || session.startedAt)}
                        {session.jlptLevel && <JlptBadge level={session.jlptLevel} size="sm" />}
                        <span>
                          Vai {session.role}
                          {session.scenarioTitle ? `, ${session.scenarioTitle}` : ''}
                        </span>
                      </span>
                    </span>
                    <span className="kq-res">
                      <span className="s">
                        <b>{session.averageScore} điểm</b>
                        <span>{isLegacy ? 'Bản ghi cũ' : sessionRankTitle(session.averageScore)}</span>
                      </span>
                    </span>
                    <span className="kq-acts-row">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="kq-xp"
                        iconRight="expand_more"
                        aria-expanded={isExpanded}
                        aria-controls={detailId}
                        onClick={() => void handleToggleHistoryDetail(session)}
                      >
                        {isExpanded ? 'Thu gọn' : 'Xem lại từng câu'}
                      </Button>
                      <Button size="sm" icon="replay" onClick={() => handleRestartFromHistory(session)}>
                        Luyện lại
                      </Button>
                    </span>
                  </div>

                  {isExpanded && (
                    <div className="kq-det" id={detailId}>
                      <p className="sumline">{sessionSummaryLine(session, contentScore)}</p>
                      {session.sentenceScores.map((score, sIdx) => {
                        const result = session.sentenceResults?.[sIdx];
                        const detail =
                          detailSentences?.find((s) => s.id === result?.sentenceId) ??
                          detailSentences?.[sIdx];
                        const japaneseText = result?.targetText || detail?.japaneseText;
                        const translation = detail?.vietnameseTranslation;
                        const recognizedText: string | undefined = result?.recognizedText;
                        const tier = TIER_VIEW[result?.evaluationTier ?? scoreTier(score)];
                        const sampleUrl = result?.targetAudioUrl || detail?.nativeAudioUrl;
                        const userUrl = result?.audioBlobUrl;

                        return (
                          <div key={sIdx} className="kq-sent">
                            <div className="body">
                              {japaneseText ? (
                                <JapaneseSentenceDiffView
                                  diffTokens={result?.diffTokens}
                                  targetText={japaneseText}
                                  spokenText={recognizedText}
                                  size="sm"
                                />
                              ) : (
                                <p className="vi">Câu {sIdx + 1}</p>
                              )}
                              {translation && <p className="vi">{translation}</p>}
                            </div>
                            <div className="side">
                              <span className={`kq-pt ${tier.cls}`}>
                                {tier.label} <b>{score}</b>
                              </span>
                              <span className="kq-acts-row">
                                <IconButton
                                  icon="volume_up"
                                  label="Nghe mẫu"
                                  size="sm"
                                  disabled={!japaneseText && !sampleUrl}
                                  onClick={() => void handlePlaySample(japaneseText, sampleUrl)}
                                />
                                {userUrl && (
                                  <IconButton icon="mic" label="Nghe bạn" size="sm" onClick={() => playAudio(userUrl)} />
                                )}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      <div>
                        <Button variant="primary" icon="replay" onClick={() => handleRestartFromHistory(session)}>
                          Luyện lại cả bài
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {totalHistoryPages > 1 && filteredHistory.length > 0 && (
          <nav className="kq-pager" aria-label="Phân trang">
            <IconButton
              icon="chevron_left"
              label="Trang trước"
              disabled={currentHistoryPage <= 1}
              onClick={() => setHistoryPage(currentHistoryPage - 1)}
            />
            <span>
              Trang {currentHistoryPage} trên {totalHistoryPages}
            </span>
            <IconButton
              icon="chevron_right"
              label="Trang sau"
              disabled={currentHistoryPage >= totalHistoryPages}
              onClick={() => setHistoryPage(currentHistoryPage + 1)}
            />
          </nav>
        )}
      </section>
    </div>
  );
};
