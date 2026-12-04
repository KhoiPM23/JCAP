import React, { useEffect, useState } from 'react';
import { flashcardQuizService } from '../../services/flashcardQuizService';
import { flashcardService } from '../../services/flashcardService';
import type { FlashcardSessionHistoryDetail, FlashcardSessionHistoryItem } from '../../types/flashcard';
import type { FlashcardQuizHistoryDetail, FlashcardQuizHistoryItem } from '../../types/flashcardQuiz';
import { Alert, Button, Icon, Modal } from '../jcap';
import { QUESTION_TYPE_LABEL, groupSessionLogs } from './bookLogic';
import { formatDuration, formatVnDateTime } from './format';

const RATING: Record<string, [string, string]> = { Again: ['again', 'Cần học lại'], Good: ['good', 'Tốt'], Easy: ['easy', 'Dễ'] };

function useDetail<T>(load: () => Promise<{ success: boolean; data?: T; message?: string }>) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({});
    void load().then((res) => alive && setState(res.success && res.data ? { data: res.data } : { error: res.message || 'Không tải được chi tiết.' }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  return { ...state, retry: () => setTick((t) => t + 1) };
}

const Loading: React.FC = () => (
  <div className="fcb-rows-loading" aria-busy="true" aria-label="Đang tải chi tiết">
    {Array.from({ length: 4 }, (_, i) => (
      <i key={i} className="jc-skel" />
    ))}
  </div>
);

export const SessionDetailModal: React.FC<{ item: FlashcardSessionHistoryItem; onResume: () => void; onClose: () => void }> = ({ item, onResume, onClose }) => {
  const { data, error, retry } = useDetail<FlashcardSessionHistoryDetail>(() => flashcardService.getSessionHistoryDetail(item.sessionId));
  const logs = data ? groupSessionLogs(data.logs) : [];
  return (
    <Modal
      size="lg"
      title={item.setTitle}
      onClose={onClose}
      footer={
        <>
          {item.isIncomplete && (
            <Button variant="primary" icon="play_arrow" onClick={onResume}>
              Tiếp tục ôn
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </>
      }
    >
      <p className="dlg-k">
        {formatVnDateTime(item.startedAt)}. {formatDuration(item.durationSeconds)}
      </p>
      <div className="sd-sum">
        {(
          [
            [item.againCount + item.goodCount + item.easyCount, 'Lượt đánh giá'],
            [item.againCount, 'Cần học lại'],
            [item.goodCount, 'Tốt'],
            [item.easyCount, 'Dễ'],
          ] as const
        ).map(([n, label]) => (
          <div key={label}>
            <b className="tnum">{n}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      {error ? (
        <Alert
          tone="danger"
          action={
            <Button size="sm" onClick={retry}>
              Thử lại
            </Button>
          }
        >
          {error}
        </Alert>
      ) : !data ? (
        <Loading />
      ) : item.isExtraPractice || logs.length === 0 ? (
        <p className="dlg-s">{item.isExtraPractice ? 'Phiên ôn thêm tự do chỉ lật và xem thẻ, không tính lịch ôn.' : 'Phiên này không có dữ liệu chi tiết.'}</p>
      ) : (
        <div className="sd-tb" role="table" aria-label="Chi tiết từng thẻ">
          <div className="sd-r hd" role="row">
            {['Thẻ', 'Nghĩa', 'Học lại', 'Khoảng ôn', 'Đánh giá cuối'].map((h) => (
              <span key={h} role="columnheader">
                {h}
              </span>
            ))}
          </div>
          {logs.map((l) => {
            const [cls, label] = RATING[l.rating] ?? ['good', l.rating];
            return (
              <div key={l.key} className="sd-r" role="row">
                <span role="cell" className="jp" lang="ja">
                  {l.frontText}
                </span>
                <span role="cell">{l.meaning}</span>
                <span role="cell" className="tnum">
                  {l.again}
                </span>
                <span role="cell" className="tnum">
                  {l.before} → {l.after} ngày
                </span>
                <span role="cell">
                  <span className={`rt ${cls}`}>{label}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
};

export const TestDetailModal: React.FC<{ item: FlashcardQuizHistoryItem; onRetake: () => void; onClose: () => void }> = ({ item, onRetake, onClose }) => {
  const { data, error, retry } = useDetail<FlashcardQuizHistoryDetail>(() => flashcardQuizService.getHistoryDetail(item.attemptId));
  const answer = (value: string | null | undefined, type: string) =>
    type === 'true_false' ? (value === 'TRUE' ? 'Đúng' : value === 'FALSE' ? 'Sai' : value || '') : value || '';
  return (
    <Modal
      size="lg"
      title={item.setTitle}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" icon="replay" onClick={onRetake}>
            Làm lại bài
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </>
      }
    >
      <p className="dlg-k">
        {formatVnDateTime(item.completedAt)}. {formatDuration(item.durationSeconds)}. {item.correctCount}/{item.totalQuestions} câu đúng, điểm {item.scorePercent}%
      </p>
      {error ? (
        <Alert
          tone="danger"
          action={
            <Button size="sm" onClick={retry}>
              Thử lại
            </Button>
          }
        >
          {error}
        </Alert>
      ) : !data ? (
        <Loading />
      ) : (
        <ul className="tdl">
          {data.items.map((q) => {
            const res = q.isSkipped ? ['skip', 'remove_circle', 'Bỏ qua'] : q.isCorrect ? ['ok', 'check_circle', 'Đúng'] : ['bad', 'cancel', 'Sai'];
            return (
              <li key={q.itemLogId} className={res[0]}>
                <Icon name={res[1]} size={20} fill label={res[2]} />
                <span className="tdl-w">
                  <span className="jp" lang="ja">
                    {q.frontText}
                  </span>
                  <small>{q.meaning}</small>
                </span>
                <span className="tag">{QUESTION_TYPE_LABEL[q.questionType as keyof typeof QUESTION_TYPE_LABEL] ?? 'Câu hỏi'}</span>
                <span className="tdl-a">
                  <span>
                    Bạn trả lời: <b>{q.isSkipped ? 'Bỏ qua' : answer(q.userAnswer, q.questionType)}</b>
                  </span>
                  <span>
                    Đáp án: <b>{answer(q.correctAnswer, q.questionType)}</b>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
};
