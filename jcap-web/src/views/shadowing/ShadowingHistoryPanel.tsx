import React, { useEffect, useRef, useState } from 'react';
import { Button, EmptyState, Icon, IconButton, JlptBadge, TextField } from '../../components/jcap';
import { Collapse } from '../../components/results/Collapse';
import { groupByTime, rowTime, shadowingRank } from '../../utils/resultsDisplay';
import { useNavigate } from 'react-router-dom';
import { shadowingService } from '../../services/shadowingService';
import { shadowingStorageService } from '../../services/shadowingStorageService';
import type { ShadowingSentenceItem } from '../../types/shadowing';
import { voicevoxService } from '../../services/voicevoxService';
import { fromServerSession, isLegacyHistorySession, measuredScore, mergeHistory } from '../../utils/shadowingHistory';
import { JapaneseSentenceDiffView } from '../../components/shadowing/JapaneseSentenceDiffView';
import type { ShadowingPracticeSession } from '../../types/shadowingProgress';
import { useAuth } from '../../contexts/AuthContext';

/**
 * Tab Shadowing của trang Kết quả (HANDOFF mục 9f, vòng 4 hướng B): khối tổng quan ba chỉ số,
 * các buổi đã luyện nhóm theo thời gian, lọc cấp JLPT và tìm, mở từng buổi để xem lại từng câu.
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
  const [limit, setLimit] = useState<number>(HISTORY_PAGE_SIZE);
  const [searchOpen, setSearchOpen] = useState(false);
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

  const shownHistory = filteredHistory.slice(0, limit);
  const remaining = Math.max(0, filteredHistory.length - shownHistory.length);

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
      <div className="lb-skel" role="status" aria-label="Đang tải lịch sử Shadowing">
        <div className="lb-prof">
          <div className="lb-met">
            {[0, 1, 2].map((i) => (
              <div key={i} className="lb-m">
                <span className="kq-sk0" style={{ width: '40%', height: 14 }} />
                <span className="kq-sk0" style={{ width: '50%', height: 40 }} />
              </div>
            ))}
          </div>
        </div>
        <ol className="lb-list" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="kq-skrow">
              <span className="kq-sk0" style={{ width: '60%', height: 16 }} />
              <span className="kq-sk0" style={{ width: 40, height: 28 }} />
              <span className="kq-sk0" style={{ width: 90, height: 32 }} />
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (historyList.length === 0) {
    return (
      <div className="lb-empty">
        <EmptyState icon="record_voice_over" title="Bạn chưa có buổi Shadowing nào">
          Chọn một bài trong thư viện, nghe câu mẫu rồi nói theo. Điểm từng câu sẽ được lưu ở đây.
        </EmptyState>
        <div className="acts">
          <Button variant="primary" icon="library_music" onClick={() => navigate('/shadowing')}>
            Mở thư viện Shadowing
          </Button>
        </div>
      </div>
    );
  }

  const withDuration = historyList.filter((h) => typeof h.durationSeconds === 'number').length;
  const groups = groupByTime(shownHistory, (h) => h.completedAt || h.startedAt);

  return (
    <>
      <section className="lb-prof" aria-labelledby="lb-sph">
        <div className="lb-ph">
          <h2 id="lb-sph">Tổng quan {historyList.length} buổi Shadowing</h2>
          <p>Điểm tính theo từng câu bạn nói theo mẫu</p>
        </div>
        <div className="lb-met">
          <div className="lb-m">
            <p className="hd"><span className="nm">Điểm trung bình</span></p>
            <p className="v"><span className="num">{Math.round(avgHistoryScore)}</span><small>/100</small></p>
            <p className="ds">Trên {historyList.length} buổi đã luyện</p>
          </div>
          <div className="lb-m">
            <p className="hd"><span className="nm">Thời gian luyện</span></p>
            <p className="v"><span className="num">{totalHistoryMinutes}</span><small>phút</small></p>
            <p className="ds">Tính trên {withDuration} buổi có lưu thời lượng</p>
          </div>
          <div className="lb-m">
            <p className="hd"><span className="nm">Câu đã chấm</span></p>
            <p className="v"><span className="num">{totalScoredSentences}</span><small>câu</small></p>
            <p className="ds">Mỗi câu có điểm và nhận xét</p>
          </div>
        </div>
      </section>

      <section className="lb-lh" aria-labelledby="lb-slh">
        <div className="lb-lt">
          <h2 id="lb-slh">
            Các buổi đã luyện<span className="n tn">{filteredHistory.length}</span>
          </h2>
        </div>
        <div className="lb-bar2">
          <div className="lb-tabs" role="group" aria-label="Lọc theo cấp JLPT">
            {(['all', 'N5', 'N4', 'N3'] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                className={`lb-tab${jlptFilter === lv ? ' on' : ''}`}
                aria-pressed={jlptFilter === lv}
                onClick={() => {
                  setJlptFilter(lv);
                  setLimit(HISTORY_PAGE_SIZE);
                }}
              >
                {lv === 'all' ? 'Mọi cấp' : lv}
              </button>
            ))}
          </div>
          <div className="lb-tools">
            <div className={`lb-search${searchOpen ? ' open' : ''}`}>
              {searchOpen ? (
                <TextField
                  type="search"
                  icon="search"
                  autoFocus
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setLimit(HISTORY_PAGE_SIZE);
                  }}
                  onBlur={() => {
                    if (!historySearch.trim()) setSearchOpen(false);
                  }}
                  placeholder="Tìm theo tên bài hoặc tình huống"
                  aria-label="Tìm buổi Shadowing"
                />
              ) : (
                <IconButton icon="search" label="Tìm theo tên bài hoặc tình huống" variant="ghost" onClick={() => setSearchOpen(true)} />
              )}
            </div>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="lb-empty">
            <EmptyState icon="search_off" compact title="Không tìm thấy buổi luyện phù hợp">
              Thử từ khoá ngắn hơn hoặc chọn "Mọi cấp".
            </EmptyState>
            <div className="acts">
              <Button
                onClick={() => {
                  setHistorySearch('');
                  setJlptFilter('all');
                  setSearchOpen(false);
                  setLimit(HISTORY_PAGE_SIZE);
                }}
              >
                Xoá bộ lọc
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="lb-groups">
              {groups.map((g) => (
                <div key={g.name} className="lb-g">
                  <h3>{g.name}</h3>
                  <ol className="lb-list lb-shl">
                    {g.items.map((session) => {
                      const isExpanded = expandedHistoryId === session.id;
                      const isLegacy = isLegacyHistorySession(session);
                      const contentScore = measuredScore(session.contentMatchScore ?? session.accuracyScore);
                      const detailSentences = dialogueSentences[session.dialogueId];
                      const detailId = `kq-sdet-${session.id}`;
                      return (
                        <li key={session.id} className={isExpanded ? 'open' : undefined}>
                          <div className="lb-srow">
                            <span className="lb-tt">
                              <span className="lb-t">{session.dialogueTitle}</span>
                              <span className="lb-meta">
                                <span className="tn">{rowTime(session.completedAt || session.startedAt)}</span>
                                {session.jlptLevel && <JlptBadge level={session.jlptLevel} size="sm" />}
                                <span>
                                  Vai {session.role}
                                  {session.scenarioTitle ? `, ${session.scenarioTitle}` : ''}
                                </span>
                              </span>
                            </span>
                            <span className="lb-sc">
                              <b className="num tn">{session.averageScore}</b>
                              <span>{isLegacy ? 'Bản ghi cũ' : shadowingRank(session.averageScore)}</span>
                            </span>
                            <span className="lb-sact">
                              <Button variant="secondary" size="sm" icon="replay" onClick={() => handleRestartFromHistory(session)}>
                                Luyện lại
                              </Button>
                              <IconButton
                                icon="expand_more"
                                label={isExpanded ? 'Thu gọn từng câu' : 'Xem lại từng câu'}
                                variant="ghost"
                                aria-expanded={isExpanded}
                                aria-controls={detailId}
                                onClick={() => void handleToggleHistoryDetail(session)}
                              />
                            </span>
                          </div>
                          <Collapse open={isExpanded} id={detailId}>
                            <div className="f-det">
                              <p className="sumline">{sessionSummaryLine(session, contentScore)}</p>
                              <ol className="f-sents" aria-label="Từng câu bạn đã nói">
                                {session.sentenceScores.map((score, sIdx) => {
                                  const result = session.sentenceResults?.[sIdx];
                                  const detail =
                                    detailSentences?.find((s) => s.id === result?.sentenceId) ?? detailSentences?.[sIdx];
                                  const japaneseText = result?.targetText || detail?.japaneseText;
                                  const translation = detail?.vietnameseTranslation;
                                  const recognizedText: string | undefined = result?.recognizedText;
                                  const tier = TIER_VIEW[result?.evaluationTier ?? scoreTier(score)];
                                  const sampleUrl = result?.targetAudioUrl || detail?.nativeAudioUrl;
                                  const feedback = result?.feedback;
                                  return (
                                    <li key={sIdx} className="f-sent">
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
                                        {feedback && (
                                          <p className="fb">
                                            <Icon name="tips_and_updates" size={20} />
                                            <span>{feedback}</span>
                                          </p>
                                        )}
                                      </div>
                                      <div className="side">
                                        <span className={`kq-pt ${tier.cls}`} aria-label={`${score} điểm, ${tier.label}`}>
                                          <b>{score}</b>
                                          {tier.label}
                                        </span>
                                        <IconButton
                                          icon="volume_up"
                                          label="Nghe câu mẫu"
                                          variant="ghost"
                                          size="sm"
                                          disabled={!japaneseText && !sampleUrl}
                                          onClick={() => void handlePlaySample(japaneseText, sampleUrl)}
                                        />
                                      </div>
                                    </li>
                                  );
                                })}
                              </ol>
                            </div>
                          </Collapse>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
            {remaining > 0 && (
              <div className="lb-more">
                <Button variant="ghost" icon="expand_more" onClick={() => setLimit((l) => l + HISTORY_PAGE_SIZE)}>
                  Xem thêm {Math.min(HISTORY_PAGE_SIZE, remaining)} buổi cũ hơn
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
};
