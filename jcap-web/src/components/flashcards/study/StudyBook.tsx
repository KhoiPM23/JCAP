import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useFlashcardSession } from '../../../hooks/useFlashcardSession';
import { useLeaveGuard } from '../../../hooks/useLeaveGuard';
import { usePhoneViewport } from '../../../hooks/usePhoneViewport';
import { Button, Modal, Toast } from '../../jcap';
import { typeLabel } from '../bookLogic';
import { CardStatus } from '../CardStatus';
import { edgeTabs } from '../edgeTabs';
import { FlashcardBook, PageSkeleton } from '../FlashcardBook';
import { SAVED_EXTRA_URL, bookUrl, testUrl } from '../paths';
import { cardKey, ratingHints, readStudyParams, sessionModeLabel, waitingCount } from './sessionLogic';
import { RatingButtons, StudyCard } from './StudyCard';
import { StudyEmpty, StudyEnd, type EndKind } from './StudyEnd';
import { StudyLeft } from './StudyLeft';

const WINDOW = 24;

/** Phòng ôn thẻ nằm trong cuốn sổ */
export const StudyBook: React.FC<{ topicId: string; contentType?: string; savedCount: number }> = ({ topicId, contentType, savedCount }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [query] = useSearchParams();
  const phone = usePhoneViewport();
  const [params] = useState(() => readStudyParams(topicId, contentType, query));
  const s = useFlashcardSession(params);
  /** Hộp xác nhận thoát; dest: đang muốn sang tab khác */
  const [leaving, setLeaving] = useState<{ dest?: string } | null>(null);
  const busy = useRef(false);

  const set = { topicId: params.isDemo ? ('demo' as const) : params.topicId, contentType: params.contentType === 'Grammar' ? ('Grammar' as const) : ('Vocabulary' as const) };
  const fromState = (location.state as { from?: string } | null)?.from;
  const fromPlan = query.get('from') === 'plan';
  const back =
    fromState ?? (fromPlan ? '/learning/plan' : undefined) ??
    (params.isRecommendation
      ? '/learning/recommendations'
      : params.isBookmarkSource
        ? '/flashcards/bookmarks'
        : params.isDueReview || params.isDemo ? '/flashcards' : bookUrl({ topic: set }));
  const backLabel = fromPlan ? 'Về kế hoạch học' : back.startsWith('/flashcards/history')
    ? 'Về lịch sử'
    : back.startsWith('/flashcards/bookmarks')
      ? 'Về thẻ đã lưu'
      : back.startsWith('/flashcards/test')
        ? 'Về kiểm tra'
        : params.isRecommendation ? 'Về trang đề xuất' : 'Về sổ từ vựng';

  const { card, session, completed, earlyExit, miniRound, flipped } = s;
  const extra = params.isExtraPractice;
  const hasCards = !!session && s.queue.length > 0;
  const studying = !s.loading && hasCards && !completed && !!card;
  const ended = hasCards && (completed || !card);
  const waiting = extra ? 0 : waitingCount(s.queue, s.index, s.againMap);
  const againCount = card ? s.againMap[cardKey(card)] || 0 : 0;

  const leaveNow = async (dest?: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const result = await s.exit();
      if (dest) navigate(dest);
      else if (result === 'leave') navigate(back);
    } finally {
      busy.current = false;
    }
  };
  /** Điện thoại luôn hỏi trước khi rời phiên đang ôn; máy tính hỏi khi đã đánh giá thẻ */
  const askLeave = (dest?: string) => {
    if (studying && (phone || s.hasProgress)) setLeaving({ dest });
    else if (studying) void leaveNow(dest);
    else navigate(dest ?? back);
  };

  // Đang ôn thì mọi cách rời trang trong app (thanh bên, thanh dưới, liên kết khác) cũng qua askLeave;
  // đóng hoặc tải lại tab thì trình duyệt hỏi lại khi đã đánh giá thẻ
  useLeaveGuard(studying, (dest) => askLeave(dest), studying && s.hasProgress);

  // Thông báo "Cần chú ý" tự tắt sau vài giây
  const { notice, clearNotice } = s;
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(clearNotice, 3200);
    return () => window.clearTimeout(t);
  }, [notice, clearNotice]);

  useEffect(() => {
    if (!studying || phone || leaving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select')) return;
      if (e.code === 'Space') {
        if (target?.closest('button, a')) return; // nút đang được chọn tự xử lý
        e.preventDefault();
        (document.querySelector('.fcb .kcard') as HTMLButtonElement | null)?.click();
      } else if (extra && e.key === 'ArrowLeft') {
        e.preventDefault();
        s.previous();
      } else if (extra && (e.key === 'ArrowRight' || (e.key === 'Enter' && !target?.closest('button, a')))) {
        e.preventDefault();
        s.forward();
      } else if (!extra && (e.key === '1' || e.key === '2' || e.key === '3')) {
        e.preventDefault();
        void s.rate(e.key === '1' ? 'Again' : e.key === '2' ? 'Good' : 'Easy');
      } else if (e.key.toLowerCase() === 'a') s.playTarget();
      else if (e.key.toLowerCase() === 'e') s.playExample();
      else if (e.key.toLowerCase() === 'b') void s.toggleBookmark();
      else if (e.key === 'Escape') {
        e.preventDefault();
        askLeave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const tabs = edgeTabs('study', savedCount, (url) => askLeave(url));
  const typeText = params.isBookmarkSource ? 'Kho cá nhân' : typeLabel(session?.contentType || params.contentType);
  const level = !params.isDueReview && !params.isBookmarkSource ? (card ?? s.queue[0])?.jlptLevel : undefined;
  const total = extra ? s.queue.length : s.totalCards;
  const done = extra ? (ended ? s.queue.length : s.index + 1) : s.resolved;
  const mode = sessionModeLabel(params, miniRound);

  // ---- trang phải
  let right: React.ReactNode;
  if (s.loading) right = <PageSkeleton label="Đang chuẩn bị phiên ôn…" />;
  else if (!hasCards) {
    const reason = session?.emptyReason;
    const canExtra =
      !params.isDueReview && !params.isRecommendation && !extra && (session?.totalEligibleInSource ?? 0) > 0 && (reason !== 'QuotaExhausted' || (session?.learnedCardsInSource ?? 0) > 0);
    right = (
      <StudyEmpty
        session={session}
        error={s.loadError}
        canExtra={canExtra}
        unlocking={s.unlocking}
        unlockError={s.unlockError}
        onUnlock={() => void s.unlockQuota()}
        onExtra={() => navigate(params.isBookmarkSource ? SAVED_EXTRA_URL : `/flashcards/study/${params.topicId}/${params.contentType.toLowerCase()}?extraPractice=true`, { state: { from: back } })}
        onRetry={s.reload}
        onBack={() => navigate(back)}
      />
    );
  } else if (ended) {
    const kind: EndKind = earlyExit ? 'pause' : extra ? 'extra' : miniRound ? 'mini' : 'complete';
    const fromSet = params.sourceType === 'TopicSet';
    right = (
      <StudyEnd
        kind={kind}
        total={s.totalCards}
        seen={s.queue.length}
        recorded={s.summary?.reviewedCardsCount ?? s.resolved}
        left={s.summary?.unreviewedCardsCount ?? Math.max(0, s.totalCards - s.resolved)}
        waiting={earlyExit ? waitingCount(s.queue, s.index - 1, s.againMap) : 0}
        counts={s.counts}
        seconds={earlyExit ? undefined : s.summary?.durationSeconds}
        leech={s.leech}
        demo={params.isDemo}
        actions={
          <>
            {earlyExit && (
              <Button variant="primary" icon="play_arrow" onClick={s.resume}>
                Tiếp tục ôn tập phiên này
              </Button>
            )}
            {!extra && !miniRound && s.leech.length > 0 && (
              <Button variant="secondary" icon="bolt" onClick={s.startMiniRound}>
                Ôn nhanh {s.leech.length} thẻ cần chú ý
              </Button>
            )}
            {!earlyExit && fromSet && (
              <Button className="book-quiz-action" icon="quiz" onClick={() => navigate(testUrl(set), { state: { from: back } })}>
                Làm bài kiểm tra
              </Button>
            )}
            <Button variant={earlyExit || fromSet ? 'secondary' : 'primary'} icon="menu_book" onClick={() => navigate(back)}>
              {backLabel}
            </Button>
            {!earlyExit && !params.isDueReview && !params.isRecommendation && (
              <Button
                variant="secondary"
                icon={params.isDemo ? 'replay' : 'all_inclusive'}
                onClick={() =>
                  navigate(
                    params.isDemo
                      ? `/flashcards/study/demo/${params.contentType.toLowerCase()}`
                      : params.isBookmarkSource
                        ? SAVED_EXTRA_URL
                        : `/flashcards/study/${params.topicId}/${params.contentType.toLowerCase()}?mode=extra`,
                    { state: { from: back } },
                  )
                }
              >
                {params.isDemo ? 'Học lại bộ mẫu' : 'Ôn tập tự do bộ này'}
              </Button>
            )}
          </>
        }
      />
    );
  } else if (card) {
    const status = card.srsState === 'Due' ? ['due', 'Đến hạn'] : card.srsState === 'Learning' ? ['learn', 'Đang học'] : ['new', 'Thẻ mới'];
    const position = extra ? s.index + 1 : Math.min(s.totalCards, s.resolved + 1);
    right = (
      <article className="pg-r ss-r" aria-label={`Thẻ ${position} trên ${total}`}>
        <header className="ss-h2">
          <p className="tp-k">
            <CardStatus kind={status[0] as 'due' | 'learn' | 'new'}>{status[1]}</CardStatus>
            {!extra && againCount > 0 && <span className="tag warn">Lặp lại lần {againCount}/2</span>}
            {waiting > 0 && <span className="tag">{`${waiting} chờ ôn`}</span>}
            {session?.isResumedSession && <span className="tag">Tiếp tục phiên dở</span>}
          </p>
          <p className="tp-no tnum">
            Thẻ {position} / {total}
          </p>
        </header>
        <StudyCard
          key={`${s.index}-${cardKey(card)}`}
          card={card}
          grammar={s.isGrammarCard}
          flipped={flipped}
          step={s.index}
          phone={phone}
          onFlip={s.flip}
          onListen={s.playTarget}
          onExample={s.playExample}
          onSave={() => void s.toggleBookmark()}
        />
        {extra ? (
          <div className="ss-free" role="group" aria-label="Chuyển thẻ">
            <Button variant="secondary" icon="arrow_back" disabled={s.index === 0} onClick={s.previous}>
              Thẻ trước
            </Button>
            <Button variant="primary" iconRight="arrow_forward" onClick={s.forward}>
              {s.index < s.queue.length - 1 ? 'Thẻ tiếp theo' : 'Hoàn thành'}
            </Button>
          </div>
        ) : (
          <RatingButtons locked={!flipped || s.pending} hints={ratingHints(card, againCount)} phone={phone} onRate={(r) => void s.rate(r)} />
        )}
      </article>
    );
  }

  // ---- dải dưới
  const current = card ? s.initialKeys.indexOf(cardKey(card)) : -1;
  const start = Math.max(0, Math.min(current - 11, s.initialKeys.length - WINDOW));
  const strip = (
    <div className="strip ss-strip">
      <Button size="sm" icon={studying ? 'close' : 'arrow_back'} onClick={() => askLeave()}>
        {studying ? 'Thoát phiên' : backLabel}
      </Button>
      {studying && (
        <>
          <div className="dots ss-dots" role="img" aria-label={`${extra ? 'Đã xem' : 'Đã học'} ${done} trên ${total} thẻ`}>
            {start > 0 && <span className="dt-more">…</span>}
            {s.initialKeys.slice(start, start + WINDOW).map((key, i) => {
              const r = s.results[key];
              const mark = extra ? '' : r === 'Good' ? ' sg' : r === 'Easy' ? ' se' : r === 'Again' ? ' sa' : '';
              return <i key={`${key}-${i}`} className={`dt${mark}${start + i === current ? ' on' : ''}`} />;
            })}
            {start + WINDOW < s.initialKeys.length && <span className="dt-more">…</span>}
          </div>
          <span className="dt-pos tnum">
            {done} / {total}
          </span>
          <p className="kh">
            <kbd>Space</kbd> lật{' '}
            {extra ? (
              <>
                <kbd>←</kbd>
                <kbd>→</kbd> đổi thẻ
              </>
            ) : (
              <>
                <kbd>1</kbd>
                <kbd>2</kbd>
                <kbd>3</kbd> đánh giá
              </>
            )}{' '}
            <kbd>A</kbd> nghe <kbd>E</kbd> ví dụ <kbd>B</kbd> lưu
          </p>
        </>
      )}
    </div>
  );

  const rated = s.counts.again + s.counts.good + s.counts.easy;
  return (
    <FlashcardBook
      tabs={tabs}
      strip={strip}
      left={
        s.loading ? (
          <PageSkeleton label="" side="l" />
        ) : (
          <StudyLeft
            level={level}
            typeText={typeText}
            total={total}
            mode={mode}
            title={session?.setTitle || 'Phiên ôn'}
            done={hasCards ? done : 0}
            extra={extra}
            counts={s.counts}
            waiting={waiting}
            leech={s.leech.length}
            upcoming={studying ? s.queue.slice(s.index + 1, s.index + 5).map((c, i) => ({ card: c, number: s.index + i + 2, again: !extra && (s.againMap[cardKey(c)] || 0) > 0 })) : []}
            ended={!studying}
            empty={!hasCards}
          />
        )
      }
      right={right}
    >
      {leaving && (
        <Modal
          title={!extra && rated === 0 ? 'Thoát khỏi phiên ôn?' : 'Thoát phiên ôn?'}
          onClose={() => setLeaving(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setLeaving(null)}>
                Ở lại
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  const dest = leaving.dest;
                  setLeaving(null);
                  void leaveNow(dest);
                }}
              >
                Thoát phiên
              </Button>
            </>
          }
        >
          <p className="dlg-s">
            {params.isDemo
              ? 'Phiên học thử không được lưu.'
              : extra
                ? 'Ôn thêm tự do không đổi lịch ôn của thẻ. Bạn có thể xem lại bộ này bất cứ lúc nào.'
                : rated === 0
                  ? 'Bạn chưa đánh giá thẻ nào nên chưa có gì để ghi lại. Bạn có thể bắt đầu lại bất cứ lúc nào.'
                  : 'Thẻ bạn đã đánh giá được giữ lại. Phiên sẽ nằm trong Lịch sử để bạn tiếp tục sau.'}
          </p>
        </Modal>
      )}
      {studying && s.notice && (
        <div className="fcb-toast">
          <Toast tone="warning" onClose={s.clearNotice}>
            {s.notice}
          </Toast>
        </div>
      )}
    </FlashcardBook>
  );
};
