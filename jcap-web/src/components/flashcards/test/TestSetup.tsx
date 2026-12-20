import React from 'react';
import type { FlashcardTestState } from '../../../hooks/useFlashcardTest';
import { Button, Icon, JlptBadge, Switch } from '../../jcap';
import type { Jlpt } from '../../jcap';
import { QUESTION_TYPE_LABEL } from '../bookLogic';
import { eligibleCards, enabledTypes, recommendationQuestionTypes, typeCounts, type AnswerDirection, type CardScope, type QuizConfig } from './quizLogic';

const KINDS: { key: keyof QuizConfig; type: keyof typeof QUESTION_TYPE_LABEL; hint: string }[] = [
  { key: 'includeTrueFalse', type: 'true_false', hint: 'Một thuật ngữ ghép với một nghĩa.' },
  { key: 'includeMultipleChoice', type: 'multiple_choice', hint: 'Chọn 1 trong 4 đáp án.' },
  { key: 'includeMatching', type: 'matching', hint: 'Chọn mảnh ghép từ ngân hàng chung.' },
  { key: 'includeWritten', type: 'written', hint: 'Gõ đáp án.' },
];
const SCOPES: { value: CardScope; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'learned', label: 'Đã học' },
  { value: 'due', label: 'Đến hạn hôm nay' },
  { value: 'bookmarked', label: 'Đã lưu' },
];
const DIRECTIONS: { value: AnswerDirection; label: string; best?: boolean }[] = [
  { value: 'ja_to_vi', label: 'Nhật → Việt', best: true },
  { value: 'vi_to_ja', label: 'Việt → Nhật' },
  { value: 'mixed', label: 'Kết hợp' },
];

const canStart = (t: FlashcardTestState) => t.eligible.length > 0 && enabledTypes(t.config).length > 0;

/** Trang trái khi thiết lập: tóm tắt đề và nút bắt đầu */
export const TestSummary: React.FC<{ test: FlashcardTestState; typeText: string }> = ({ test, typeText }) => {
  const count = Math.min(test.config.questionCount, test.maxQuestions);
  const mix = typeCounts(count, test.config);
  return (
    <div className="pg-l tl">
      <p className="tl-k">
        {/^N\d$/.test(test.level) && <JlptBadge level={test.level as Jlpt} size="sm" />}
        <span className="tag">{typeText}</span>
        <span className="tnum">{test.cards.length} thẻ</span>
      </p>
      <h2 className="tl-h">
        <span className="jp" lang="ja">
          小テスト
        </span>
        <span>Kiểm tra nhanh</span>
      </h2>
      <p className="tl-t">{test.title}</p>
      <div className="sum">
        <p className="sum-n">
          <b className="tnum">{count}</b>
          <span>câu</span>
        </p>
        <p className="sum-s tnum" role="status">
          {test.eligible.length ? `Đề gồm ${count} câu từ ${test.eligible.length} thẻ.` : 'Phạm vi đang chọn chưa có thẻ.'}
        </p>
        <ul className="mix">
          {KINDS.map((k) => (
            <li key={k.type} className={test.config[k.key] ? undefined : 'off'}>
              <span>{QUESTION_TYPE_LABEL[k.type]}</span>
              <span className="mix-d" aria-hidden="true" />
              <b className="tnum">{test.config[k.key] ? `${mix[k.type] ?? 0} câu` : 'Không chọn'}</b>
            </li>
          ))}
        </ul>
      </div>
      <ul className="rules">
        <li>Đề sinh tự động từ thẻ, đáp án nhiễu cũng lấy từ thẻ.</li>
        <li>Làm bao nhiêu lần cũng được, không tốn Credit.</li>
        <li>Không đổi lịch ôn của thẻ.</li>
      </ul>
      <div className="tl-go">
        <Button variant="primary" size="lg" icon="edit" disabled={!canStart(test)} onClick={test.start}>
          Bắt đầu làm bài
        </Button>
      </div>
    </div>
  );
};

/** Trang phải khi thiết lập */
export const TestSetup: React.FC<{ test: FlashcardTestState; onHistory: () => void }> = ({ test, onHistory }) => {
  const { config, setConfig, cards, eligible } = test;
  const max = test.maxQuestions;
  const supported = test.isRecommendation ? recommendationQuestionTypes(cards) : null;
  const count = Math.min(config.questionCount, Math.max(1, max));
  const quick = [5, 10, 15, 20].filter((n) => n < max).concat(max ? [max] : []);
  const set = (patch: Partial<QuizConfig>) => setConfig((c) => ({ ...c, ...patch }));
  return (
    <section className="pg-r ko" aria-label="Cấu hình bài kiểm tra">
      <section className="opt">
        <h3 className="opt-h">Phạm vi thẻ</h3>
        <div className="radios" role="radiogroup" aria-label="Phạm vi thẻ">
          {SCOPES.map((s) => {
            const n = eligibleCards(cards, s.value).length;
            const on = config.cardScope === s.value;
            return (
              <button key={s.value} type="button" role="radio" aria-checked={on} disabled={!n && !on} className={`ro${on ? ' on' : ''}`} onClick={() => set({ cardScope: s.value })}>
                <span className="rd" aria-hidden="true" />
                <span className="rl">{s.label}</span>
                <span className="dots2" aria-hidden="true" />
                <span className="tnum rn">{n} thẻ</span>
              </button>
            );
          })}
        </div>
        {max === 0 && (
          <p className="warn" role="alert">
            <Icon name="error" size={18} />
            Phạm vi này chưa có thẻ nào. Hãy chọn phạm vi khác.
          </p>
        )}
      </section>
      <section className="opt">
        <h3 className="opt-h">
          Số câu <small className="tnum">tối đa {max}</small>
        </h3>
        <div className="qn">
          <b className="tnum qn-v">{max ? count : 0}</b>
          <input
            className="rng"
            type="range"
            min={1}
            max={Math.max(1, max)}
            value={count}
            disabled={!max}
            aria-label="Số câu"
            style={{ ['--p' as string]: `${max > 1 ? Math.round((100 * (count - 1)) / (max - 1)) : 100}%` }}
            onChange={(e) => set({ questionCount: parseInt(e.target.value, 10) || 1 })}
          />
          <div className="chips">
            {quick.map((n) => (
              <button key={n} type="button" aria-pressed={count === n} className={`ch${count === n ? ' on' : ''}`} onClick={() => set({ questionCount: n })}>
                {n === eligible.length ? 'Tất cả' : n}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="opt">
        <h3 className="opt-h">Chiều hỏi</h3>
        <div className="chips" role="radiogroup" aria-label="Chiều hỏi">
          {DIRECTIONS.map((d) => (
            <button key={d.value} type="button" role="radio" aria-checked={config.direction === d.value} className={`ch${config.direction === d.value ? ' on' : ''}`} onClick={() => set({ direction: d.value })}>
              <span>{d.label}</span>
              {d.best && <small>nên dùng</small>}
            </button>
          ))}
        </div>
      </section>
      <section className="opt">
        <h3 className="opt-h">
          Dạng câu <small>chọn ít nhất một</small>
        </h3>
        <div className="kinds" role="group" aria-label="Dạng câu">
          {KINDS.map((k) => {
            const on = !!config[k.key];
            const unavailable = supported !== null && !supported.includes(k.type);
            return (
              <button key={k.type} type="button" role="checkbox" aria-checked={on} disabled={unavailable} className={`kd${on ? ' on' : ''}`} title={unavailable ? 'Cần thêm thẻ có đáp án khác nhau.' : k.hint} onClick={() => set({ [k.key]: !on })}>
                <span className="cb" aria-hidden="true">
                  {on && <Icon name="check" size={15} />}
                </span>
                <span className="kd-t">{QUESTION_TYPE_LABEL[k.type]}</span>
              </button>
            );
          })}
        </div>
        {enabledTypes(config).length === 0 && (
          <p className="warn" role="alert">
            <Icon name="error" size={18} />
            Chọn ít nhất một dạng câu.
          </p>
        )}
      </section>
      <section className="opt">
        <h3 className="opt-h">Khi làm bài</h3>
        <div className="sws">
          <Switch label="Chấm ngay" description="Hiện đúng sai và đáp án sau mỗi câu." checked={config.instantFeedback} onChange={(v) => set({ instantFeedback: v })} />
          <Switch label="Chế độ nghe" description="Ẩn chữ Nhật, nghe để trả lời." checked={config.listeningMode} onChange={(v) => set({ listeningMode: v })} />
        </div>
      </section>
      <p className="fcb-setup-foot">
        <button type="button" className="more-b" onClick={onHistory}>
          Lịch sử kiểm tra
        </button>
      </p>
    </section>
  );
};
