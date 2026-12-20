import React, { useEffect, useState } from 'react';
import { flashcardQuizService } from '../../services/flashcardQuizService';
import { flashcardService } from '../../services/flashcardService';
import type { FlashcardSessionHistoryItem } from '../../types/flashcard';
import type { FlashcardQuizHistoryItem } from '../../types/flashcardQuiz';
import { Button, SegmentedControl } from '../jcap';
import { filterByDays, quizStats, reviewStats, typeLabel, type DaysFilter } from './bookLogic';
import { PageMessage } from './FlashcardBook';
import { formatDuration, formatVnDateTime } from './format';
import { SessionDetailModal, TestDetailModal } from './HistoryModals';
import { resumeSessionUrl, retakeUrl } from './paths';

type Content = 'All' | 'Vocabulary' | 'Grammar' | 'Mixed';
const sourceName = (source: string) => {
  if (source === 'Recommendation') return '';
  if (source === 'DueReview') return 'Thẻ đến hạn';
  return source === 'Bookmark' ? 'Thẻ đã lưu' : 'Theo chủ đề';
};

/** Thanh tỷ lệ ba đoạn, luôn kèm chữ và số */
const RatioBar: React.FC<{ parts: { label: string; n: number; text: string; fill: string }[] }> = ({ parts }) => {
  const total = parts.reduce((a, p) => a + p.n, 0) || 1;
  let x = 0;
  return (
    <div className="hr3-b">
      <span className="hr3-n tnum">
        {parts.map((p) => (
          <span key={p.label} className={p.text}>
            {p.label.replace('{n}', String(p.n))}
          </span>
        ))}
      </span>
      <svg viewBox="0 0 1000 6" preserveAspectRatio="none" width="100%" height="6" aria-hidden="true">
        <rect className="sb0" width="1000" height="6" rx="3" />
        {parts.map((p) => {
          const at = x;
          const w = (1000 * p.n) / total;
          x += w;
          return <rect key={p.label} className={p.fill} x={at} width={w} height="6" rx="3" />;
        })}
      </svg>
    </div>
  );
};

const SessionRow: React.FC<{ item: FlashcardSessionHistoryItem; onResume: () => void; onDetail: () => void }> = ({ item, onResume, onDetail }) => {
  const reviewed = item.reviewedCardsCount ?? (item.isIncomplete ? Math.max(0, item.totalCards - (item.unreviewedCardsCount ?? 0)) : item.totalCards);
  const left = item.unreviewedCardsCount ?? (item.isIncomplete ? Math.max(0, item.totalCards - reviewed) : 0);
  return (
    <li className="hr3">
      <div className="hr3-m">
        <p className="hr3-t">
          {item.setTitle}
          {item.isExtraPractice && <span className="tag">Ôn thêm</span>}
        </p>
        <p className="hr3-s">
          {sourceName(item.sourceType) || 'Phiên ôn tập'}
          {item.contentType?.toLowerCase() === 'mixed' ? ', hỗn hợp' : ''}.{' '}
          {item.isIncomplete ? `Lần ôn gần nhất ${formatVnDateTime(item.lastActivityAt || item.startedAt)}` : formatVnDateTime(item.startedAt)}. {formatDuration(item.durationSeconds)}.{' '}
          <span className="tnum">{item.isIncomplete ? `Đã ôn ${reviewed}/${item.totalCards} thẻ, còn ${left}` : `${item.totalCards} thẻ`}</span>
        </p>
        {item.isExtraPractice ? (
          <p className="hr3-x">Ôn thêm tự do, không tính lịch ôn</p>
        ) : (
          <RatioBar
            parts={[
              { label: 'Cần học lại {n}', n: item.againCount, text: 'g-a', fill: 'b-again' },
              { label: 'Tốt {n}', n: item.goodCount, text: 'g-g', fill: 'b-good' },
              { label: 'Dễ {n}', n: item.easyCount, text: 'g-e', fill: 'b-easy' },
            ]}
          />
        )}
        <p className={item.isIncomplete ? 'hs-open' : 'hs-ok'}>{item.isIncomplete ? 'Chưa hoàn thành' : 'Đã hoàn thành'}</p>
      </div>
      <div className="hr3-a">
        {item.isIncomplete && (
          <Button size="sm" variant="primary" onClick={onResume}>
            Tiếp tục ôn
          </Button>
        )}
        <Button size="sm" onClick={onDetail}>
          Xem chi tiết
        </Button>
      </div>
    </li>
  );
};

const TestRow: React.FC<{ item: FlashcardQuizHistoryItem; onRetake: () => void; onDetail: () => void }> = ({ item, onRetake, onDetail }) => (
  <li className="hr3">
    <span className={`sc ${item.scorePercent >= 80 ? 'good' : item.scorePercent >= 50 ? 'mid' : 'low'}`}>
      {item.scorePercent}
      <small>%</small>
    </span>
    <div className="hr3-m">
      <p className="hr3-t">{item.setTitle}</p>
      <p className="hr3-s">
        {sourceName(item.sourceType) || 'Bài kiểm tra'}, {typeLabel(item.contentType).toLowerCase()}. {item.totalQuestions} câu. {formatVnDateTime(item.completedAt)}. {formatDuration(item.durationSeconds)}
      </p>
      <RatioBar
        parts={[
          { label: '{n} đúng', n: item.correctCount, text: 'g-e', fill: 'b-tok' },
          { label: '{n} sai', n: item.wrongCount, text: 'g-a', fill: 'b-twr' },
          { label: '{n} bỏ qua', n: item.skippedCount, text: 'g-s', fill: 'b-tsk' },
        ]}
      />
    </div>
    <div className="hr3-a">
      <Button size="sm" onClick={onRetake}>
        Làm lại
      </Button>
      <Button size="sm" onClick={onDetail}>
        Xem chi tiết
      </Button>
    </div>
  </li>
);

/** Tab Lịch sử: hai mục Ôn tập và Kiểm tra; lọc nội dung cho cả hai, lọc thời gian chỉ ở Kiểm tra */
export const HistoryTab: React.FC<{
  section: 'review' | 'test';
  onSection: (s: 'review' | 'test') => void;
  onOpen: (url: string) => void;
  onBrowse: () => void;
}> = ({ section, onSection, onOpen, onBrowse }) => {
  const [content, setContent] = useState<Content>('All');
  const [days, setDays] = useState<DaysFilter>('all');
  const [sessions, setSessions] = useState<FlashcardSessionHistoryItem[]>([]);
  const [tests, setTests] = useState<FlashcardQuizHistoryItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [sessionDetail, setSessionDetail] = useState<FlashcardSessionHistoryItem | null>(null);
  const [testDetail, setTestDetail] = useState<FlashcardQuizHistoryItem | null>(null);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    const load = async () => {
      const res =
        section === 'review' ? await flashcardService.getReviewHistory(1, 100, content) : await flashcardQuizService.getHistory(content);
      if (!alive) return;
      if (!res.success || !res.data) {
        setError(res.message || 'Không tải được lịch sử.');
        setStatus('error');
        return;
      }
      if (section === 'review') setSessions((res.data as { items: FlashcardSessionHistoryItem[] }).items);
      else setTests(res.data as FlashcardQuizHistoryItem[]);
      setStatus('ok');
    };
    void load();
    return () => {
      alive = false;
    };
  }, [section, content, tick]);

  const shownTests = filterByDays(tests, days, new Date());
  const rows = section === 'review' ? sessions.length : shownTests.length;
  const filtered = content !== 'All' || (section === 'test' && days !== 'all');
  const r = reviewStats(sessions);
  const q = quizStats(shownTests);
  const stats: [string, number, string][] =
    section === 'review'
      ? [
          ['Tổng thẻ đã ôn', r.reviewed, ''],
          ['Phiên hoàn thành', r.completed, `/${r.total}`],
          ['Nhớ tốt', r.retention, '%'],
          ['Ngày có ôn', r.days, ''],
        ]
      : [
          ['Bài đã làm', q.attempts, ''],
          ['Điểm trung bình', q.average, '%'],
          ['Trả lời đúng', q.accuracy, '%'],
          ['Cao nhất', q.highest, '%'],
        ];

  return (
    <section className="pg-r hist" aria-labelledby="fc-history-title">
      <h2 id="fc-history-title" className="pg-h">
        Lịch sử
      </h2>
      <div className="hs-fl">
        <SegmentedControl
          size="sm"
          ariaLabel="Mục lịch sử"
          value={section}
          onChange={(v) => onSection(v as 'review' | 'test')}
          options={[
            { value: 'review', label: 'Ôn tập' },
            { value: 'test', label: 'Kiểm tra' },
          ]}
        />
      </div>
      <div className="hs-fl">
        <SegmentedControl
          size="sm"
          ariaLabel="Lọc nội dung"
          value={content}
          onChange={(v) => setContent(v as Content)}
          options={[
            { value: 'All', label: 'Tất cả' },
            { value: 'Vocabulary', label: 'Từ vựng' },
            { value: 'Grammar', label: 'Ngữ pháp' },
            { value: 'Mixed', label: 'Hỗn hợp' },
          ]}
        />
        {section === 'test' && (
          <SegmentedControl
            size="sm"
            ariaLabel="Lọc thời gian"
            value={days}
            onChange={(v) => setDays(v as DaysFilter)}
            options={[
              { value: '7', label: '7 ngày' },
              { value: '30', label: '30 ngày' },
              { value: 'all', label: 'Mọi lúc' },
            ]}
          />
        )}
      </div>
      {status === 'loading' ? (
        <div className="fcb-rows-loading" aria-busy="true" aria-label="Đang tải lịch sử">
          {Array.from({ length: 5 }, (_, i) => (
            <i key={i} className="jc-skel" />
          ))}
        </div>
      ) : status === 'error' ? (
        <PageMessage icon="cloud_off" title="Chưa tải được lịch sử" text={error}>
          <Button icon="refresh" onClick={() => setTick((t) => t + 1)}>
            Thử lại
          </Button>
        </PageMessage>
      ) : rows === 0 ? (
        filtered ? (
          <PageMessage icon="filter_alt_off" title={section === 'review' ? 'Không có phiên ôn nào khớp bộ lọc' : 'Không có bài kiểm tra nào khớp bộ lọc'}>
            <button
              type="button"
              className="more-b"
              onClick={() => {
                setContent('All');
                setDays('all');
              }}
            >
              Xoá bộ lọc
            </button>
          </PageMessage>
        ) : (
          <PageMessage
            icon={section === 'review' ? 'history' : 'quiz'}
            title={section === 'review' ? 'Chưa có lịch sử ôn tập' : 'Chưa có bài kiểm tra nào'}
            text={
              section === 'review'
                ? 'Sau mỗi phiên ôn, kết quả sẽ hiện ở đây để bạn xem lại hoặc tiếp tục phiên dở.'
                : 'Làm một bài kiểm tra từ trang chủ đề hoặc tab Đã lưu, điểm và đáp án sẽ hiện ở đây.'
            }
          >
            <button type="button" className="more-b" onClick={onBrowse}>
              Về sổ từ vựng
            </button>
          </PageMessage>
        )
      ) : (
        <>
          <dl className="hs-st">
            {stats.map(([label, value, unit]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="tnum">
                  {value}
                  <small>{unit}</small>
                </dd>
              </div>
            ))}
          </dl>
          <ul className="hl2">
            {section === 'review'
              ? sessions.map((it) => (
                  <SessionRow key={it.sessionId} item={it} onResume={() => onOpen(resumeSessionUrl(it))} onDetail={() => setSessionDetail(it)} />
                ))
              : shownTests.map((it) => <TestRow key={it.attemptId} item={it} onRetake={() => onOpen(retakeUrl(it))} onDetail={() => setTestDetail(it)} />)}
          </ul>
        </>
      )}
      {sessionDetail && (
        <SessionDetailModal item={sessionDetail} onResume={() => onOpen(resumeSessionUrl(sessionDetail))} onClose={() => setSessionDetail(null)} />
      )}
      {testDetail && <TestDetailModal item={testDetail} onRetake={() => onOpen(retakeUrl(testDetail))} onClose={() => setTestDetail(null)} />}
    </section>
  );
};
