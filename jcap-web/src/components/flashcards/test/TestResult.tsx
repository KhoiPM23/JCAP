import React from 'react';
import type { FlashcardTestState } from '../../../hooks/useFlashcardTest';
import { Button, Icon, IconButton, JpText, ScoreRing } from '../../jcap';
import { QUESTION_TYPE_LABEL } from '../bookLogic';
import { formatDuration } from '../format';
import { speakJa } from '../speech';
import { extractJapaneseSentence } from '../study/sessionLogic';
import { outcomeOf, resultStats, showAnswer, verdictText, type Outcome, type QuizQuestion } from './quizLogic';

export const PER_PAGE = 3;
export type ReviewFilter = 'all' | Outcome;
const STATUS: Record<Outcome, string> = { ok: 'Đúng', bad: 'Sai', skip: 'Bỏ qua' };
const DIRECTION = { ja_to_vi: 'Nhật → Việt', vi_to_ja: 'Việt → Nhật' } as const;

/** Trang trái sau khi nộp: điểm, trạng thái lưu và các việc làm tiếp */
export const TestScore: React.FC<{
  test: FlashcardTestState;
  typeText: string;
  demo: boolean;
  onStudy: () => void;
  onHistory: () => void;
}> = ({ test, typeText, demo, onStudy, onHistory }) => {
  const s = resultStats(test.questions, test.answers);
  const missed = test.isRecommendation ? s.wrong : s.total - s.correct;
  const busy = test.isRecommendation && test.save.status !== 'saved';
  return (
    <div className="pg-l tl res">
      <p className="tl-k">
        <span className="jp kk" lang="ja">
          小テスト
        </span>
        <span className="tag">{typeText}</span>
      </p>
      <div className="rs-h">
        <div>
          <h2 className="tl-t">{test.title}</h2>
          <p className="mut tnum">
            {s.total} câu. Làm trong {formatDuration(test.elapsed)}
          </p>
        </div>
        <ScoreRing value={s.score} size={104} />
      </div>
      <p className="verdict" role="status">
        {verdictText(s.score)}
      </p>
      <dl className="tally">
        {(
          [
            ['ok', 'Đúng', s.correct],
            ['bad', 'Sai', s.wrong],
            ['skip', 'Bỏ qua', s.skipped],
          ] as const
        ).map(([cls, label, n]) => (
          <div key={cls} className={cls}>
            <dt>{label}</dt>
            <dd className="tnum">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="tbar" aria-hidden="true">
        <i className="ok" style={{ flex: s.correct }} />
        <i className="bad" style={{ flex: s.wrong }} />
        <i className="skip" style={{ flex: s.skipped }} />
      </div>
      <div className="notes" role="status">
        {demo && (
          <p className="fcb-note busy">
            <Icon name="info" size={17} />
            <span>Bộ mẫu học thử: kết quả không lưu vào lịch sử.</span>
          </p>
        )}
        {test.save.status === 'saving' && (
          <p className="fcb-note busy">
            <Icon name="progress_activity" size={17} spin />
            <span>Đang lưu kết quả…</span>
          </p>
        )}
        {test.save.status === 'saved' && (
          <p className="fcb-note ok">
            <Icon name="check_circle" size={17} fill />
            <span>Đã lưu kết quả (#{test.save.id}).</span>
            <button type="button" className="n-act" onClick={onHistory}>
              Xem lịch sử
            </button>
          </p>
        )}
        {test.save.status === 'error' && (
          <p className="fcb-note err">
            <Icon name="error" size={17} fill />
            <span>{test.save.message}</span>
            <button type="button" className="n-act" onClick={test.retrySave}>
              Thử lại
            </button>
          </p>
        )}
        {test.bulkMessage && (
          <p className="fcb-note ok">
            <Icon name="bookmark_added" size={17} />
            <span>{test.bulkMessage}</span>
          </p>
        )}
      </div>
      <div className="acts">
        {missed > 0 && (
          <Button variant="primary" icon="replay" block disabled={busy} onClick={test.retakeMissed}>
            Kiểm tra lại {missed} {test.isRecommendation ? 'câu sai' : 'câu chưa đúng'}
          </Button>
        )}
        {(!test.isRecommendation || s.wrong + s.skipped > 0) && (
          <Button variant={missed > 0 ? 'secondary' : 'primary'} icon="style" block disabled={busy} onClick={onStudy}>
            Học lại bằng thẻ lật
          </Button>
        )}
        {test.missedUnsaved.length > 0 && (
          <Button variant="secondary" icon="bookmark_add" block loading={test.bulkBusy} onClick={() => void test.saveMissed()}>
            Lưu tất cả câu sai vào kho ({test.missedUnsaved.length})
          </Button>
        )}
        <div className="acts-l">
          <Button variant="ghost" size="sm" icon="refresh" disabled={busy} onClick={test.newQuiz}>
            Làm đề mới
          </Button>
          <Button variant="ghost" size="sm" icon="tune" disabled={busy} onClick={test.toSetup}>
            Đổi cấu hình
          </Button>
          <Button variant="ghost" size="sm" icon="history" onClick={onHistory}>
            Lịch sử kiểm tra
          </Button>
        </div>
      </div>
    </div>
  );
};

const ReviewItem: React.FC<{ q: QuizQuestion; test: FlashcardTestState }> = ({ q, test }) => {
  const rec = test.answers[q.id];
  const outcome = outcomeOf(rec);
  const example = extractJapaneseSentence(q.card.exampleSentence);
  return (
    <li className={outcome}>
      <span className={`mk ${outcome}`} aria-hidden="true" />
      <div className="rv-q">
        <p className="rv-k">
          <span className="qno tnum">{q.index}</span>
          <span>
            {QUESTION_TYPE_LABEL[q.type]}, {DIRECTION[q.direction]}
          </span>
          <b className={`st-${outcome}`}>{STATUS[outcome]}</b>
        </p>
        {q.type === 'true_false' && (
          <p className="rv-p">
            {q.promptText} {q.direction === 'ja_to_vi' ? 'có nghĩa là' : 'trong tiếng Nhật là'} “{q.displayedPairing}”
          </p>
        )}
        <p className="rv-a">
          <span>
            Bạn trả lời:{' '}
            <b className={outcome === 'bad' ? 'u-bad' : outcome === 'skip' ? 'u-skip' : undefined}>
              {outcome === 'skip' ? 'Bỏ qua' : showAnswer(q, rec!.userAnswer)}
            </b>
          </span>
          {outcome !== 'ok' && (
            <span className="fix">
              Đáp án: <b>{showAnswer(q, q.correctAnswer)}</b>
            </span>
          )}
        </p>
        <p className="rv-card">
          <span className="jp" lang="ja">
            {q.card.frontText}
          </span>
          {q.card.readingOrFormation && (
            <span className="jp mut" lang="ja">
              {q.card.readingOrFormation}
            </span>
          )}
          <span>{q.card.meaning}</span>
        </p>
        {example.ja && (
          <p className="rv-ex">
            <JpText text={example.ja} />
            {example.vi && <span>{example.vi}</span>}
          </p>
        )}
      </div>
      <div className="rv-t">
        <IconButton size="sm" icon="volume_up" label={`Nghe ${q.card.frontText}`} onClick={() => speakJa(q.card.frontText)} />
        <IconButton
          size="sm"
          icon="bookmark"
          className={q.card.isBookmarked ? 'fcb-saved' : undefined}
          label={`${q.card.isBookmarked ? 'Bỏ lưu' : 'Lưu'} ${q.card.frontText}`}
          active={!!q.card.isBookmarked}
          onClick={() => void test.toggleSave(q.card)}
        />
      </div>
    </li>
  );
};

/** Trang phải sau khi nộp: bài chấm bút đỏ, 3 câu mỗi trang */
export const TestReview: React.FC<{
  test: FlashcardTestState;
  filter: ReviewFilter;
  page: number;
  onFilter: (f: ReviewFilter) => void;
  onPage: (p: number) => void;
}> = ({ test, filter, page, onFilter, onPage }) => {
  const s = resultStats(test.questions, test.answers);
  const list = test.questions.filter((q) => filter === 'all' || outcomeOf(test.answers[q.id]) === filter);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const at = Math.min(page, pages);
  return (
    <section className="pg-r kr" aria-labelledby="fc-review-title">
      <header className="kq-h">
        <h2 id="fc-review-title" className="sec-h">
          <span className="sec-n jp" lang="ja">
            採点
          </span>
          <span>Chấm bài</span>
        </h2>
        <p className="tp-no tnum">
          Trang {at} / {pages}
        </p>
      </header>
      <div className="rv-f" role="radiogroup" aria-label="Lọc câu">
        {(
          [
            ['all', 'Tất cả', s.total],
            ['bad', 'Sai', s.wrong],
            ['skip', 'Bỏ qua', s.skipped],
            ['ok', 'Đúng', s.correct],
          ] as const
        ).map(([value, label, n]) => (
          <button key={value} type="button" role="radio" aria-checked={filter === value} className={`rf${filter === value ? ' on' : ''}`} onClick={() => onFilter(value)}>
            <span>{label}</span>
            <span className="tnum">{n}</span>
          </button>
        ))}
      </div>
      <ol className="rv">
        {list.slice((at - 1) * PER_PAGE, at * PER_PAGE).map((q) => (
          <ReviewItem key={q.id} q={q} test={test} />
        ))}
      </ol>
      {list.length === 0 && <p className="mut empty">Không có câu nào trong mục này.</p>}
      {pages > 1 && (
        <div className="tpg">
          <Button variant="ghost" size="sm" icon="chevron_left" disabled={at <= 1} onClick={() => onPage(at - 1)}>
            Trang trước
          </Button>
          <span className="tnum">
            {at} / {pages}
          </span>
          <Button variant="ghost" size="sm" iconRight="chevron_right" disabled={at >= pages} onClick={() => onPage(at + 1)}>
            Trang sau
          </Button>
        </div>
      )}
    </section>
  );
};
