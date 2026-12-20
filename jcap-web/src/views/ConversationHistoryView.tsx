import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { roleplayResultService } from '../services/roleplayResultService';
import { roleplayService } from '../services/roleplayService';
import type { LearnerIntelligenceProfileDto } from '../types/roleplay';
import type { RoleplayResultSummary } from '../types/roleplayResult';
import { Alert, Button, EmptyState, Icon, IconButton, JlptBadge, TextField } from '../components/jcap';
import type { Jlpt } from '../components/jcap';
import { Collapse } from '../components/results/Collapse';
import { resolveRank } from '../utils/roleplayRank';
import { friendlyDateTime, groupByTime, rowTime, scenarioEmblem, skillLevel } from '../utils/resultsDisplay';
import { slideOut } from '../utils/pageSlide';

/**
 * Tab Hội thoại AI của trang Kết quả (HANDOFF mục 9f, vòng 4 hướng B):
 * khối Hồ sơ (ba chỉ số cùng thang /100 + "Nên luyện tiếp") → các buổi đã luyện nhóm theo thời gian.
 * Lọc Đạt/Chưa đạt, cấp JLPT và từ khoá đều ở server; "Xem thêm" tải trang kế và nối vào dưới.
 */

type PassFilter = 'all' | 'passed' | 'not-passed';
type JlptFilter = 'all' | 'N5' | 'N4' | 'N3';

const PAGE_SIZE = 8;
const SEARCH_DELAY_MS = 300;

const isJlpt = (v: string | undefined): v is Jlpt => v === 'N5' || v === 'N4' || v === 'N3';

interface Metric {
  key: string;
  name: string;
  value: number;
  desc: string;
}

const ProfileMetric: React.FC<{ m: Metric; weak: boolean }> = ({ m, weak }) => {
  const [open, setOpen] = useState(false);
  const lv = skillLevel(m.value);
  const descId = `kq-m-${m.key}`;
  return (
    <div className={`lb-m${weak ? ' weak' : ''}`}>
      <p className="hd">
        <span className="nm">{m.name}</span>
        <button
          type="button"
          className="info"
          aria-label={`${open ? 'Ẩn' : 'Xem'} giải thích chỉ số ${m.name}`}
          aria-expanded={open}
          aria-controls={descId}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="info" size={16} />
        </button>
        {weak && <span className="flag">Thấp nhất</span>}
      </p>
      <p className="v">
        <span className="num">{m.value}</span>
        <small>/100</small>
      </p>
      <div className="lb-bar" role="img" aria-label={`${m.name} ${m.value} trên 100`}>
        <i style={{ width: `${Math.max(0, Math.min(100, m.value))}%` }} />
      </div>
      <span className={`lb-lv ${lv.tone}`}>{lv.label}</span>
      <Collapse open={open} id={descId}>
        <p className="ds">{m.desc}</p>
      </Collapse>
    </div>
  );
};

const ProfileBlock: React.FC<{ profile: LearnerIntelligenceProfileDto; lastAt?: string }> = ({ profile, lastAt }) => {
  const navigate = useNavigate();
  const metrics: Metric[] = [
    ...(profile.speakingReflexIndex != null
      ? [{ key: 'reflex', name: 'Phản xạ khởi lời', value: Math.round(profile.speakingReflexIndex), desc: 'Bạn bắt nhịp trả lời nhanh đến đâu sau khi AI nói.' }]
      : []),
    ...(profile.particleAccuracyRate != null
      ? [{ key: 'grammar', name: 'Ngữ pháp & Trợ từ', value: Math.round(profile.particleAccuracyRate), desc: 'Mức dùng đúng cấu trúc câu và は, が, を, に, で.' }]
      : []),
    ...(profile.vocabularyScore != null
      ? [{ key: 'vocabulary', name: 'Từ vựng', value: Math.round(profile.vocabularyScore), desc: 'Độ đa dạng và chính xác khi chọn từ theo tình huống.' }]
      : []),
    ...(profile.keigoCommandScore != null
      ? [{ key: 'style', name: 'Văn phong & Ngữ dụng', value: Math.round(profile.keigoCommandScore), desc: 'Mức nói lịch sự hoặc thân mật đúng với vai vế trong tình huống.' }]
      : []),
  ];
  const weakest = metrics.length > 0 ? metrics.reduce((a, b) => (b.value < a.value ? b : a)) : null;
  const strengths = profile.strengths?.filter(Boolean) ?? [];
  const focus = profile.targetFocusAreas?.filter(Boolean) ?? [];
  const updated = profile.lastPracticedAtUtc || lastAt;

  return (
    <section className="lb-prof" aria-labelledby="lb-ph">
      <div className="lb-ph">
        <h2 id="lb-ph">Hồ sơ sau {profile.totalSessionsCompleted} buổi Hội thoại AI</h2>
        {updated && <p className="tn">Cập nhật {friendlyDateTime(updated).toLowerCase()}</p>}
      </div>
      <div className="lb-met">
        {metrics.map((m) => (
          <ProfileMetric key={m.key} m={m} weak={m === weakest} />
        ))}
      </div>
      {profile.nextRecommendedScenarioTitle && (
        <div className="lb-next">
          <span className="emb" aria-hidden="true" lang="ja">
            {scenarioEmblem(profile.nextRecommendedScenarioTitle)}
          </span>
          <div className="w">
            <p className="ey">Nên luyện tiếp</p>
            <p className="ti">{profile.nextRecommendedScenarioTitle}</p>
            <p className="why">
              {/* Chỉ ghi lý do gợi ý khi API trả nextRecommendedReason; còn lại chỉ nêu kỹ năng thấp nhất */}
              {profile.nextRecommendedReason ? (
                profile.nextRecommendedReason
              ) : (
                <>
                  Kỹ năng thấp nhất lúc này:{' '}
                  <b>
                    {weakest.name} ({weakest.value}/100)
                  </b>
                </>
              )}
            </p>
          </div>
          <div className="cta">
            {profile.nextRecommendedScenarioId ? (
              <Button variant="primary" icon="play_arrow" onClick={() => navigate(`/scenarios/${profile.nextRecommendedScenarioId}`)}>
                Luyện ngay
              </Button>
            ) : null}
          </div>
          {(strengths.length > 0 || focus.length > 0) && (
            <p className="lb-sf">
              {strengths.length > 0 && (
                <span>
                  <b>Làm tốt:</b> {strengths.join(', ')}
                </span>
              )}
              {focus.length > 0 && (
                <span>
                  <b>Nên chú ý:</b> {focus.join(', ')}
                </span>
              )}
            </p>
          )}
        </div>
      )}
    </section>
  );
};

const ResultRow: React.FC<{ result: RoleplayResultSummary }> = ({ result }) => {
  const navigate = useNavigate();
  const rank = resolveRank(result.kanjiRank, result.overallScore);
  const level = result.jlptLevel?.toUpperCase();
  const sub = `${rank.name}${result.passStatus ? '' : ' · Chưa đạt'}`;
  return (
    <li>
      <button
        type="button"
        className="lb-row"
        aria-label={`${result.scenarioTitle}, ${result.overallScore} điểm, ${sub}`}
        onClick={(e) =>
          slideOut((e.currentTarget as HTMLElement).closest('.kql'), 'kq-out-l', () =>
            navigate(`/roleplay/results/${result.id}`, { state: { slide: 'in-r' } }),
          )
        }
      >
        <span className="lb-tt">
          <span className="lb-t">{result.scenarioTitle}</span>
          <span className="lb-meta">
            <span className="tn">{rowTime(result.completedAt)}</span>
            {isJlpt(level) && <JlptBadge level={level} size="sm" />}
          </span>
        </span>
        <span className="lb-sc">
          <b className="num tn">{result.overallScore}</b>
          <span>
            {rank.name}
            {!result.passStatus && <span className="no"> · Chưa đạt</span>}
          </span>
        </span>
        <span className={`lb-seal ${result.passStatus ? 'on' : 'off'}`} aria-hidden="true" lang="ja">
          {rank.code}
        </span>
      </button>
    </li>
  );
};

const ListSkeleton: React.FC = () => (
  <div className="lb-skel" role="status" aria-label="Đang tải kết quả">
    <div className="lb-prof">
      <div className="lb-met">
        {[0, 1, 2].map((i) => (
          <div key={i} className="lb-m">
            <span className="kq-sk0" style={{ width: '40%', height: 14 }} />
            <span className="kq-sk0" style={{ width: '50%', height: 40 }} />
            <span className="kq-sk0" style={{ width: '100%', height: 4 }} />
          </div>
        ))}
      </div>
    </div>
    <ol className="lb-list" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="kq-skrow">
          <span style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="kq-sk0" style={{ width: '55%', height: 16 }} />
            <span className="kq-sk0" style={{ width: '25%', height: 12 }} />
          </span>
          <span className="kq-sk0" style={{ width: 40, height: 28 }} />
          <span className="kq-sk0" style={{ width: 36, height: 36 }} />
        </li>
      ))}
    </ol>
  </div>
);

export const ConversationHistoryView: React.FC = () => {
  const navigate = useNavigate();
  const [passFilter, setPassFilter] = useState<PassFilter>('all');
  const [jlptFilter, setJlptFilter] = useState<JlptFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<RoleplayResultSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [anim, setAnim] = useState(0);
  const [profile, setProfile] = useState<LearnerIntelligenceProfileDto | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void roleplayService.getIntelligenceProfile().then((res) => {
      if (!alive) return;
      if (res.success && res.data) setProfile(res.data);
      setProfileLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Gõ xong mới tìm, không gọi API theo từng phím
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Đổi bộ lọc: tải lại từ trang 1 (lọc ở server, trên toàn bộ lịch sử)
  useEffect(() => {
    let alive = true;
    const passStatus = passFilter === 'all' ? undefined : passFilter === 'passed';
    setIsLoading(true);
    setError(null);
    void roleplayResultService
      .getHistory(1, PAGE_SIZE, passStatus, { jlptLevel: jlptFilter === 'all' ? undefined : jlptFilter, search })
      .then((res) => {
        if (!alive) return;
        if (!res.success || !res.data) {
          setItems([]);
          setError(res.message || 'Không tải được danh sách buổi đã luyện.');
        } else {
          setItems(res.data.items);
          setTotalCount(res.data.totalCount);
          setTotalPages(res.data.totalPages);
          setPage(1);
          setAnim((a) => a + 1);
        }
        setIsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [passFilter, jlptFilter, search, reloadKey]);

  const loadMore = async () => {
    if (loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    const passStatus = passFilter === 'all' ? undefined : passFilter === 'passed';
    const res = await roleplayResultService.getHistory(page + 1, PAGE_SIZE, passStatus, {
      jlptLevel: jlptFilter === 'all' ? undefined : jlptFilter,
      search,
    });
    setLoadingMore(false);
    if (res.success && res.data) {
      const seen = new Set(items.map((i) => i.id));
      setItems((prev) => [...prev, ...res.data!.items.filter((i) => !seen.has(i.id))]);
      setPage(res.data.page);
      setTotalPages(res.data.totalPages);
      setTotalCount(res.data.totalCount);
    }
  };

  const groups = useMemo(() => groupByTime(items, (i) => i.completedAt), [items]);
  const searching = search.length > 0 || jlptFilter !== 'all';
  const hasAnyFilter = searching || passFilter !== 'all';
  const remaining = Math.max(0, totalCount - items.length);
  const isNewLearner = !isLoading && !error && !hasAnyFilter && totalCount === 0;

  const clearFilters = () => {
    if (searching) {
      setSearchInput('');
      setSearch('');
      setJlptFilter('all');
      setSearchOpen(false);
    } else setPassFilter('all');
  };

  if (isLoading && !profileLoaded) return <ListSkeleton />;

  if (isNewLearner && !(profile && profile.totalSessionsCompleted > 0)) {
    return (
      <div className="lb-empty">
        <EmptyState icon="forum" title="Bạn chưa có buổi Hội thoại AI nào">
          Hoàn thành một buổi Hội thoại AI để thấy điểm từng buổi và hồ sơ phản xạ của bạn ở đây.
        </EmptyState>
        <div className="acts">
          <Button variant="primary" icon="forum" onClick={() => navigate('/scenarios')}>
            Chọn tình huống để luyện
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      {profile && profile.totalSessionsCompleted > 0 && <ProfileBlock profile={profile} lastAt={items[0]?.completedAt} />}

      <section className="lb-lh" aria-labelledby="lb-lh">
        <div className="lb-lt">
          <h2 id="lb-lh">
            Các buổi đã luyện
            {!isLoading && !error && <span className="n tn">{totalCount}</span>}
          </h2>
        </div>
        <div className="lb-bar2">
          <div className="lb-tabs" role="group" aria-label="Lọc theo kết quả">
            {(
              [
                ['all', 'Tất cả'],
                ['passed', 'Đạt'],
                ['not-passed', 'Chưa đạt'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`lb-tab${passFilter === value ? ' on' : ''}`}
                aria-pressed={passFilter === value}
                onClick={() => setPassFilter(value)}
              >
                {label}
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
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onBlur={() => {
                    if (!searchInput.trim()) setSearchOpen(false);
                  }}
                  placeholder="Tìm theo tên tình huống"
                  aria-label="Tìm buổi Hội thoại AI"
                />
              ) : (
                <IconButton icon="search" label="Tìm theo tên tình huống" variant="ghost" onClick={() => setSearchOpen(true)} />
              )}
            </div>
            <label className="lb-sel">
              <span className="kb-vh">Cấp JLPT</span>
              <select value={jlptFilter} onChange={(e) => setJlptFilter(e.target.value as JlptFilter)}>
                <option value="all">Mọi cấp</option>
                <option value="N5">N5</option>
                <option value="N4">N4</option>
                <option value="N3">N3</option>
              </select>
              <Icon name="expand_more" size={20} />
            </label>
          </div>
        </div>

        {isLoading ? (
          <ListSkeleton />
        ) : error ? (
          <div className="rs-err" role="alert">
            <Alert tone="danger" title="Không tải được danh sách">
              Kiểm tra kết nối mạng rồi bấm Thử lại. Các buổi luyện của bạn vẫn được lưu.
            </Alert>
            <Button icon="refresh" onClick={() => setReloadKey((k) => k + 1)}>
              Thử lại
            </Button>
          </div>
        ) : items.length > 0 ? (
          <>
            <div className={`lb-groups lb-a${anim % 2}`}>
              {groups.map((g) => (
                <div key={g.name} className="lb-g">
                  <h3>{g.name}</h3>
                  <ol className="lb-list">
                    {g.items.map((r) => (
                      <ResultRow key={r.id} result={r} />
                    ))}
                  </ol>
                </div>
              ))}
            </div>
            {remaining > 0 && (
              <div className="lb-more">
                <Button variant="ghost" icon="expand_more" loading={loadingMore} onClick={() => void loadMore()}>
                  Xem thêm {Math.min(PAGE_SIZE, remaining)} buổi cũ hơn
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="lb-empty">
            <EmptyState
              icon={searching ? 'search_off' : 'filter_alt_off'}
              compact
              title={searching ? 'Không tìm thấy buổi phù hợp' : 'Chưa có buổi nào ở mục này'}
            >
              {searching
                ? 'Thử từ khoá ngắn hơn hoặc chọn "Mọi cấp".'
                : passFilter === 'not-passed'
                  ? 'Mọi buổi của bạn đều đạt. Thử một tình huống ở cấp cao hơn.'
                  : 'Một buổi đạt khi bạn hoàn thành mọi nhiệm vụ và được từ 60 điểm.'}
            </EmptyState>
            <div className="acts">
              <Button onClick={clearFilters}>{searching ? 'Xoá bộ lọc' : 'Xem tất cả'}</Button>
            </div>
          </div>
        )}
      </section>
    </>
  );
};
