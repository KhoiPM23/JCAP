import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { roleplayResultService } from '../services/roleplayResultService';
import { roleplayService } from '../services/roleplayService';
import type { LearnerIntelligenceProfileDto } from '../types/roleplay';
import type { RoleplayResultHistoryResponse, RoleplayResultSummary } from '../types/roleplayResult';
import { Alert, Badge, Button, EmptyState, Icon, IconButton, JlptBadge, ProgressBar, SegmentedControl, TextField } from '../components/jcap';
import type { Jlpt } from '../components/jcap';
import { resolveRank } from '../utils/roleplayRank';
import { friendlyDateTime, scenarioEmblem, skillLevel } from '../utils/resultsDisplay';

/**
 * Tab Hội thoại AI của trang Kết quả (HANDOFF mục 9f, vòng 3):
 * tóm tắt + bước tiếp theo → kỹ năng → các buổi đã luyện (lọc ở server) → phân trang.
 */

type PassFilter = 'all' | 'passed' | 'not-passed';
type JlptFilter = 'all' | 'N5' | 'N4' | 'N3';

const PAGE_SIZE = 8;
const SEARCH_DELAY_MS = 300;

const isJlpt = (v: string | undefined): v is Jlpt => v === 'N5' || v === 'N4' || v === 'N3';

const ResultRow: React.FC<{ result: RoleplayResultSummary }> = ({ result }) => {
  const rank = resolveRank(result.kanjiRank, result.overallScore);
  const level = result.jlptLevel?.toUpperCase();
  return (
    <li>
      <Link to={`/roleplay/results/${result.id}`} className="kq-row">
        <span className="kq-emb" aria-hidden="true">{scenarioEmblem(result.scenarioTitle)}</span>
        <span className="tt">
          <span className="t">{result.scenarioTitle}</span>
          <span className="m">
            {friendlyDateTime(result.completedAt)}
            {isJlpt(level) && <JlptBadge level={level} size="sm" />}
          </span>
        </span>
        <span className="kq-res">
          <span className="s">
            <b>{result.overallScore} điểm</b>
            <span>
              {rank.name}
              {result.passStatus ? '' : ' · Chưa đạt'}
            </span>
          </span>
          <span
            className={`kq-seal ${result.passStatus ? 'on' : 'off'}`}
            title={`${rank.code} ${rank.name} · ${result.passStatus ? 'Đạt' : 'Chưa đạt'}`}
            aria-hidden="true"
          >
            {rank.code}
          </span>
        </span>
        <span className="kq-chev" aria-hidden="true">
          <Icon name="chevron_right" size={20} />
        </span>
      </Link>
    </li>
  );
};

const SkillCards: React.FC<{ profile: LearnerIntelligenceProfileDto }> = ({ profile }) => {
  const skills = [
    { name: 'Phản xạ', value: Math.round(profile.speakingReflexIndex), unit: '/100', desc: 'Bạn trả lời nhanh và tự nhiên đến đâu.' },
    { name: 'Trợ từ', value: Math.round(profile.particleAccuracyRate), unit: '%', desc: 'Dùng đúng は, が, を, に, で trong câu nói.' },
    { name: 'Kính ngữ', value: Math.round(profile.keigoCommandScore), unit: '%', desc: 'Nói lịch sự đúng mức với từng người.' },
  ];
  const strengths = profile.strengths?.filter(Boolean) ?? [];
  const focus = profile.targetFocusAreas?.filter(Boolean) ?? [];

  return (
    <section className="kq-sec" aria-labelledby="kq-skills-h">
      <div className="kq-sh">
        <h2 id="kq-skills-h">Kỹ năng của bạn</h2>
        <span className="note">Cập nhật sau mỗi buổi Hội thoại AI</span>
      </div>
      <div className="kq-skills">
        {skills.map((k) => {
          const lv = skillLevel(k.value);
          return (
            <div key={k.name} className="kq-sk">
              <div className="hd">
                <h3>{k.name}</h3>
                <span className={`kq-lv ${lv.tone}`}>{lv.label}</span>
              </div>
              <p className="v">
                <span className="kq-num">{k.value}</span>
                <small>{k.unit}</small>
              </p>
              <ProgressBar value={k.value} size="sm" />
              <p>{k.desc}</p>
            </div>
          );
        })}
      </div>
      {(strengths.length > 0 || focus.length > 0) && (
        <div className="kq-sf">
          {strengths.length > 0 && (
            <div>
              <span className="l">Bạn làm tốt:</span>
              {strengths.map((x) => <Badge key={x} tone="success">{x}</Badge>)}
            </div>
          )}
          {focus.length > 0 && (
            <div>
              <span className="l">Nên chú ý:</span>
              {focus.map((x) => <Badge key={x} tone="warning">{x}</Badge>)}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const ListSkeleton: React.FC = () => (
  <ol className="kq-list" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
      <li key={i} className="kq-skrow">
        <span className="kq-sk0" style={{ width: 44, height: 44, borderRadius: '50%' }} />
        <span style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="kq-sk0" style={{ width: '55%', height: 16 }} />
          <span className="kq-sk0" style={{ width: '30%', height: 12 }} />
        </span>
        <span className="kq-sk0" style={{ width: 40, height: 40 }} />
      </li>
    ))}
  </ol>
);

export const ConversationHistoryView: React.FC = () => {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [passFilter, setPassFilter] = useState<PassFilter>('all');
  const [jlptFilter, setJlptFilter] = useState<JlptFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [history, setHistory] = useState<RoleplayResultHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [profile, setProfile] = useState<LearnerIntelligenceProfileDto | null>(null);

  useEffect(() => {
    let isCurrent = true;
    void roleplayService.getIntelligenceProfile().then((res) => {
      if (isCurrent && res.success && res.data) setProfile(res.data);
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  // Gõ xong mới tìm, không gọi API theo từng phím
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Lọc đạt/chưa đạt, JLPT và từ khoá đều ở server nên áp dụng cho toàn bộ lịch sử
  useEffect(() => {
    let isCurrent = true;
    const passStatus = passFilter === 'all' ? undefined : passFilter === 'passed';
    setIsLoading(true);
    setError(null);
    void roleplayResultService
      .getHistory(page, PAGE_SIZE, passStatus, {
        jlptLevel: jlptFilter === 'all' ? undefined : jlptFilter,
        search,
      })
      .then((response) => {
        if (!isCurrent) return;
        if (!response.success || !response.data) {
          setHistory(null);
          setError(response.message || 'Không tải được danh sách buổi đã luyện.');
        } else {
          setHistory(response.data);
        }
        setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [passFilter, jlptFilter, search, page, reloadKey]);

  const hasFilters = passFilter !== 'all' || jlptFilter !== 'all' || search.length > 0;
  const items = history?.items ?? [];
  const totalCount = history?.totalCount ?? 0;
  const totalPages = history?.totalPages ?? 0;
  const sessionsDone = profile?.totalSessionsCompleted ?? 0;
  const isNewLearner = !isLoading && !error && !hasFilters && totalCount === 0;

  const clearFilters = () => {
    setPassFilter('all');
    setJlptFilter('all');
    setSearchInput('');
    setSearch('');
    setPage(1);
  };

  if (isNewLearner) {
    return (
      <div className="kq-empty">
        <EmptyState
          icon="forum"
          title="Bạn chưa có buổi Hội thoại AI nào"
          action={<Button variant="primary" icon="play_arrow" onClick={() => navigate('/scenarios')}>Chọn tình huống để luyện</Button>}
        >
          Luyện xong một buổi, kết quả và nhận xét sẽ được lưu ở đây.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="kq-tab">
      {/* Tóm tắt và bước tiếp theo */}
      {profile && sessionsDone > 0 && (
        <section className="kq-hi" aria-label="Tóm tắt">
          <span className="kq-emb" aria-hidden="true">
            {scenarioEmblem(profile.nextRecommendedScenarioTitle || '')}
          </span>
          <div className="w">
            <p>
              Bạn đã hoàn thành <b>{sessionsDone} buổi</b> Hội thoại AI.
              {profile.nextRecommendedScenarioTitle && (
                <>
                  {' '}Buổi tiếp theo nên luyện: <b>{profile.nextRecommendedScenarioTitle}</b>.
                </>
              )}
            </p>
            {profile.nextRecommendedScenarioTitle && <p className="sm">Gợi ý dựa trên các kỹ năng bên dưới.</p>}
          </div>
          {profile.nextRecommendedScenarioId && profile.nextRecommendedScenarioTitle && (
            <span>
              <Button variant="primary" icon="play_arrow" onClick={() => navigate(`/scenarios/${profile.nextRecommendedScenarioId}`)}>
                Luyện ngay
              </Button>
            </span>
          )}
        </section>
      )}

      {profile && sessionsDone > 0 && <SkillCards profile={profile} />}

      {/* Các buổi đã luyện */}
      <section className="kq-sec" aria-labelledby="kq-list-h">
        <div className="kq-sh">
          <h2 id="kq-list-h">
            Các buổi đã luyện
            {history && <span className="n">{totalCount}</span>}
          </h2>
          <div className="kq-flt">
            <TextField
              type="search"
              icon="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm theo tên tình huống"
              aria-label="Tìm theo tên tình huống"
            />
            <SegmentedControl
              size="sm"
              ariaLabel="Lọc theo cấp JLPT"
              value={jlptFilter}
              onChange={(v) => {
                setJlptFilter(v as JlptFilter);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'Mọi cấp' },
                { value: 'N5', label: 'N5' },
                { value: 'N4', label: 'N4' },
                { value: 'N3', label: 'N3' },
              ]}
            />
            <SegmentedControl
              size="sm"
              ariaLabel="Lọc theo kết quả"
              value={passFilter}
              onChange={(v) => {
                setPassFilter(v as PassFilter);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'Tất cả' },
                { value: 'passed', label: 'Đạt' },
                { value: 'not-passed', label: 'Chưa đạt' },
              ]}
            />
          </div>
        </div>

        {isLoading ? (
          <div role="status" aria-label="Đang tải các buổi đã luyện">
            <ListSkeleton />
          </div>
        ) : error ? (
          <div className="kq-err">
            <Alert tone="danger" title="Không tải được danh sách">{error}</Alert>
            <Button icon="refresh" onClick={() => setReloadKey((k) => k + 1)}>Thử lại</Button>
          </div>
        ) : items.length > 0 ? (
          <ol className="kq-list">
            {items.map((result) => (
              <ResultRow key={result.id} result={result} />
            ))}
          </ol>
        ) : (
          <div className="kq-empty">
            <EmptyState
              icon="search_off"
              compact
              title={search ? `Không có buổi nào khớp "${search}"` : 'Không có buổi nào khớp bộ lọc'}
              action={
                <div className="kq-acts">
                  <Button onClick={clearFilters}>Xoá bộ lọc</Button>
                  <Button variant="primary" icon="play_arrow" onClick={() => navigate('/scenarios')}>
                    Bắt đầu một buổi Hội thoại AI
                  </Button>
                </div>
              }
            >
              {passFilter === 'passed'
                ? 'Chưa có buổi đạt nào trong phạm vi đang lọc.'
                : passFilter === 'not-passed'
                  ? 'Mọi buổi trong phạm vi đang lọc đều đã đạt.'
                  : 'Thử đổi cấp JLPT hoặc từ khoá.'}
            </EmptyState>
          </div>
        )}

        {!isLoading && !error && totalPages > 1 && (
          <nav className="kq-pager" aria-label="Phân trang">
            <IconButton icon="chevron_left" label="Trang trước" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} />
            <span>
              Trang {history?.page ?? page} trên {totalPages}
            </span>
            <IconButton icon="chevron_right" label="Trang sau" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} />
          </nav>
        )}
      </section>
    </div>
  );
};
