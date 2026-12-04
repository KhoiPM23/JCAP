import React from 'react';
import type { FlashcardTestState } from '../../../hooks/useFlashcardTest';
import { Button, Icon, IconButton } from '../../jcap';
import { QUESTION_TYPE_LABEL } from '../bookLogic';
import { formatClock } from '../format';
import { speakJa } from '../speech';
import { isAnswered, showAnswer, type QuizQuestion } from './quizLogic';

/** Nhãn ア イ ウ… của ngân hàng đáp án */
const KANA = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
export const bankLabel = (i: number) => KANA[i] ?? String(i + 1);
const DIRECTION = { ja_to_vi: 'Nhật → Việt', vi_to_ja: 'Việt → Nhật' } as const;
const HOW: Record<QuizQuestion['type'], string> = {
  true_false: 'Hai vế khớp nhau thì chọn Đúng, không khớp thì chọn Sai.',
  multiple_choice: 'Chọn một trong các đáp án.',
  matching: 'Chọn một mảnh trong ngân hàng đáp án. Mảnh đã dùng cho câu khác bị gạch.',
  written: 'Gõ đáp án rồi bấm Xác nhận.',
};

/** Trang trái khi làm bài: phiếu trả lời */
export const AnswerSheet: React.FC<{
  test: FlashcardTestState;
  current: number;
  onGo: (i: number) => void;
  onSubmit: () => void;
  onTune: () => void;
}> = ({ test, current, onGo, onSubmit, onTune }) => (
  <div className="pg-l tl doing">
    <p className="sh-h">
      <span className="jp" lang="ja">
        解答用紙
      </span>
      Phiếu trả lời
    </p>
    <div className="sh-top">
      <span className="tmr" role="timer" aria-label={`Đã làm ${formatClock(test.elapsed)}`}>
        <Icon name="timer" size={18} />
        <b className="tnum">{formatClock(test.elapsed)}</b>
      </span>
      <span className="done-n tnum">
        Đã làm {test.answered}/{test.questions.length}
      </span>
    </div>
    <ol className="sh-l">
      {test.questions.map((q, i) => {
        const rec = test.answers[q.id];
        const done = isAnswered(rec);
        const judged = test.isJudged(q);
        const value = rec?.userAnswer ?? '';
        const bubbles: [string, boolean, boolean?][] =
          q.type === 'true_false'
            ? [
                ['Đ', value === 'TRUE'],
                ['S', value === 'FALSE'],
              ]
            : q.type === 'multiple_choice'
              ? (q.options ?? []).map((o, k) => [String(k + 1), value === o])
              : q.type === 'matching'
                ? [[value ? bankLabel((q.matchingOptions ?? []).indexOf(value)) : 'Ghép', !!value, true]]
                : [[rec?.isSkipped ? 'Bỏ' : done ? 'Đã viết' : 'Viết', done, true]];
        return (
          <li key={q.id}>
            <button
              type="button"
              className={`shr${i === current ? ' cur' : ''}${done ? ' f' : ''}`}
              aria-current={i === current ? 'step' : undefined}
              aria-label={`Câu ${q.index}, ${judged ? (rec?.isCorrect ? 'đúng' : 'sai') : done ? 'đã làm' : 'chưa làm'}`}
              onClick={() => onGo(i)}
            >
              <span className="sh-n tnum">{q.index}</span>
              <span className="sh-b" aria-hidden="true">
                {bubbles.map(([t, filled, wide], k) => (
                  <i key={k} className={`${filled ? 'f' : ''}${wide ? ' w' : ''}`}>
                    {t}
                  </i>
                ))}
              </span>
              {judged && <span className={`sh-mk ${rec?.isCorrect ? 'ok' : 'bad'}`} aria-hidden="true" />}
            </button>
          </li>
        );
      })}
    </ol>
    <div className="sh-a">
      <Button variant="primary" onClick={onSubmit}>
        Nộp bài
      </Button>
      <Button variant="ghost" icon="tune" onClick={onTune}>
        Tuỳ chỉnh
      </Button>
    </div>
  </div>
);

/** Trang phải khi làm bài: một câu một trang */
export const TestQuestion: React.FC<{
  test: FlashcardTestState;
  current: number;
  turnClass: string;
  phone: boolean;
  onNext: () => void;
}> = ({ test, current, turnClass, phone, onNext }) => {
  const q = test.questions[current];
  const rec = test.answers[q.id];
  const judged = test.isJudged(q);
  const value = rec?.userAnswer ?? '';
  const jaPrompt = q.direction === 'ja_to_vi';
  const hidden = test.config.listeningMode && jaPrompt && q.type !== 'true_false' && !test.revealed[q.id];
  const sameKind = test.questions.filter((x) => x.type === q.type);
  const kinds = Array.from(new Set(test.questions.map((x) => x.type)));
  const optionClass = (v: string) => (judged ? (v === q.correctAnswer ? 'op right' : v === value ? 'op wrong' : 'op') : v === value ? 'op on' : 'op');
  const last = current === test.questions.length - 1;
  const usedAt = (option: string) =>
    test.questions.find((x) => x.type === 'matching' && x.id !== q.id && test.answers[x.id]?.userAnswer === option)?.index;

  const prompt = hidden ? (
    <div className="pl">
      <button type="button" className="play" onClick={() => speakJa(q.card.frontText)}>
        <Icon name="volume_up" size={20} fill />
        Nghe câu hỏi
      </button>
      <button type="button" className="hint" onClick={() => test.reveal(q.id)}>
        Hiện gợi ý mặt chữ
      </button>
    </div>
  ) : jaPrompt ? (
    <>
      <p className="pw jp" lang="ja">
        {q.promptText}
      </p>
      {q.promptSub && (
        <p className="qd jp" lang="ja">
          {q.promptSub}
        </p>
      )}
    </>
  ) : (
    <>
      <p className="pvi">{q.promptText}</p>
      {q.promptSub && <p className="qd">{q.promptSub}</p>}
    </>
  );

  return (
    <article className={`pg-r kq ${turnClass}`} aria-label={`Câu ${q.index}`}>
      <header className="kq-h">
        <p className="sec-h">
          <span className="sec-n jp" lang="ja">
            {['一、', '二、', '三、', '四、'][kinds.indexOf(q.type)]}
          </span>
          <span>{QUESTION_TYPE_LABEL[q.type]}</span>
          <small className="tnum">
            Câu {sameKind[0].index}
            {sameKind.length > 1 ? `–${sameKind[sameKind.length - 1].index}` : ''}
          </small>
        </p>
        <p className="tp-no tnum">
          Câu {q.index} / {test.questions.length}
        </p>
      </header>
      <p className="sec-d">{HOW[q.type]}</p>
      <div className="q">
        <div className="qh">
          <span className="qno tnum">{q.index}</span>
          <span className="qd">{DIRECTION[q.direction]}</span>
          {/* Chiều Việt → Nhật không cho nghe vì sẽ lộ đáp án */}
          {jaPrompt && <IconButton size="sm" icon="volume_up" label={`Nghe câu ${q.index}`} onClick={() => speakJa(q.card.frontText)} />}
          {judged && <span className={`red ${rec?.isCorrect ? 'ok' : 'bad'}`} role="img" aria-label={rec?.isCorrect ? 'Đúng' : 'Sai'} />}
        </div>

        {q.type === 'true_false' ? (
          <>
            <p className="tf">
              <span className={jaPrompt ? 'pw jp' : 'pvi'} lang={jaPrompt ? 'ja' : undefined}>
                {q.promptText}
              </span>
              <span className="eq">{jaPrompt ? 'có nghĩa là' : 'trong tiếng Nhật là'}</span>
              <span className={`tf-m${jaPrompt ? '' : ' jp'}`} lang={jaPrompt ? undefined : 'ja'}>
                “{q.displayedPairing}”
              </span>
            </p>
            <div className="ops two" role="group" aria-label="Chọn Đúng hoặc Sai">
              {(
                [
                  ['TRUE', 'Đúng', 'T', 'Đ'],
                  ['FALSE', 'Sai', 'F', 'S'],
                ] as const
              ).map(([v, label, key, mark]) => (
                <button key={v} type="button" className={optionClass(v)} aria-pressed={value === v} aria-disabled={judged} onClick={() => test.select(q, v)}>
                  <span className="bub" aria-hidden="true">
                    {mark}
                  </span>
                  <span>{label}</span>
                  {!phone && <kbd aria-hidden="true">{key}</kbd>}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="pr">{prompt}</div>
        )}

        {q.type === 'multiple_choice' && (
          <div className="ops" role="group" aria-label="Đáp án">
            {(q.options ?? []).map((o, i) => (
              <button key={o} type="button" className={optionClass(o)} aria-pressed={value === o} aria-disabled={judged} onClick={() => test.select(q, o)}>
                <span className="bub" aria-hidden="true">
                  {i + 1}
                </span>
                <span className={jaPrompt ? undefined : 'jp'} lang={jaPrompt ? undefined : 'ja'}>
                  {o}
                </span>
                {!phone && <kbd aria-hidden="true">{i + 1}</kbd>}
              </button>
            ))}
          </div>
        )}

        {q.type === 'matching' && (
          <>
            <button
              type="button"
              className={`slot${value ? ' filled' : ''}${judged ? (rec?.isCorrect ? ' right' : ' wrong') : ''}`}
              aria-label={value ? `Đã chọn ${value}. Bấm để bỏ chọn` : `Ô trả lời câu ${q.index}, chưa chọn`}
              onClick={() => value && test.clear(q)}
            >
              <span className="slot-k jp" lang="ja">
                {value ? bankLabel((q.matchingOptions ?? []).indexOf(value)) : ''}
              </span>
              <span className="slot-t">{value || 'Chọn một mảnh trong ngân hàng bên dưới'}</span>
            </button>
            <div className="bank">
              <p className="bank-h">
                <span className="jp" lang="ja">
                  語群
                </span>
                Ngân hàng đáp án dùng chung
              </p>
              <div className="bank-c" role="group" aria-label="Ngân hàng đáp án">
                {(q.matchingOptions ?? []).map((o, i) => {
                  const used = usedAt(o);
                  const on = value === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      className={`bki${on ? ' on' : used ? ' used' : ''}${judged && o === q.correctAnswer ? ' right' : ''}`}
                      aria-pressed={on}
                      aria-disabled={judged}
                      onClick={() => test.select(q, o)}
                    >
                      <span className="bk-k jp" lang="ja">
                        {bankLabel(i)}
                      </span>
                      <span>{o}</span>
                      {!on && used && <small className="tnum">câu {used}</small>}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {q.type === 'written' && (
          <>
            <form
              className="wr"
              onSubmit={(e) => {
                e.preventDefault();
                test.confirm(q);
              }}
            >
              <input
                key={q.id}
                className="wr-in jp"
                lang={jaPrompt ? 'vi' : 'ja'}
                aria-label={jaPrompt ? 'Nghĩa tiếng Việt của thẻ' : 'Câu trả lời bằng tiếng Nhật'}
                placeholder={jaPrompt ? 'Gõ nghĩa tiếng Việt' : 'Viết bằng kanji hoặc kana'}
                value={value}
                disabled={judged}
                autoComplete="off"
                onChange={(e) => test.type(q, e.target.value)}
                onKeyDown={(e) => {
                  // Đang gõ tiếng Nhật bằng bộ gõ thì Enter là chọn chữ, chưa nộp
                  if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
                }}
              />
              <Button type="submit" variant="primary" size="sm" disabled={judged || !value.trim()}>
                Xác nhận
              </Button>
              <Button size="sm" disabled={judged} onClick={() => test.skip(q)}>
                Không nhớ
              </Button>
            </form>
            <p className="wr-h">Bỏ qua dấu câu và chữ hoa, chữ thường.</p>
            {rec?.isSkipped && <p className="wr-y">Đã ghi: Không nhớ</p>}
          </>
        )}

        {judged && rec && (
          <div className={`fb${rec.isCorrect ? ' ok' : ''}`} role="status">
            <p className="fb-t">{rec.isCorrect ? 'Chính xác' : 'Chưa chính xác'}</p>
            {!rec.isCorrect && (
              <p className="fb-a">
                Đáp án đúng: <b>{showAnswer(q, q.correctAnswer)}</b>
              </p>
            )}
            <p className="fb-c">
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
            {q.card.explanation && <p className="fb-x">{q.card.explanation}</p>}
          </div>
        )}
      </div>
      <button type="button" className="curl" onClick={onNext}>
        <span>{last ? 'Nộp bài' : phone ? 'Câu tiếp theo' : `Câu ${q.index + 1}`}</span>
        <Icon name="arrow_forward" size={18} />
      </button>
    </article>
  );
};
