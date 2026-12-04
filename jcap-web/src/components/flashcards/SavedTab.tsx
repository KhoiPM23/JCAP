import React, { useEffect, useRef, useState } from 'react';
import type { FlashcardBookData } from '../../hooks/useFlashcardBook';
import { flashcardService } from '../../services/flashcardService';
import type { BookmarkItem } from '../../types/flashcard';
import { Button, IconButton, JlptBadge, JpText, SegmentedControl, TextField, Toast } from '../jcap';
import type { Jlpt } from '../jcap';
import { LOCAL_SAVED_KEY, filterSaved, isLocalBookmark, removeLocalBookmark, typeLabel, type TypeFilter } from './bookLogic';
import { CardStatus } from './CardStatus';
import { PageMessage } from './FlashcardBook';
import { SAVED_TEST_URL } from './paths';
import { speakJa } from './speech';

const status = (it: BookmarkItem) =>
  it.srsState === 'Due' ? (
    <CardStatus kind="due">Đến hạn</CardStatus>
  ) : it.srsState === 'Learning' ? (
    <CardStatus kind="learn">Lặp lại ({it.intervalDays} ngày)</CardStatus>
  ) : (
    <CardStatus kind="fresh">Mới</CardStatus>
  );

const SavedRow: React.FC<{ item: BookmarkItem; onRemove: () => void }> = ({ item, onRemove }) => (
  <li className="cr sv">
    <span className="cr-w">
      <span className="jp" lang="ja">
        {item.frontText}
      </span>
      {item.readingOrFormation && item.readingOrFormation !== item.frontText && (
        <span className="cr-r jp" lang="ja">
          {item.readingOrFormation}
        </span>
      )}
    </span>
    <span className="cr-m">{item.meaning}</span>
    <span className="cr-mt">
      <JlptBadge level={(item.jlptLevel || 'N5') as Jlpt} size="sm" />
      <span className="tag">{typeLabel(item.itemType)}</span>
      {status(item)}
    </span>
    {item.exampleSentence && <JpText className="cr-xe" text={item.exampleSentence} />}
    <span className="cr-a">
      <IconButton size="sm" icon="volume_up" label={`Nghe ${item.frontText}`} onClick={() => speakJa(item.frontText)} />
      <IconButton size="sm" icon="bookmark" className="fcb-saved" label={`Bỏ lưu ${item.frontText}`} active onClick={onRemove} />
    </span>
  </li>
);

const readLocal = () => {
  try {
    return localStorage.getItem(LOCAL_SAVED_KEY);
  } catch {
    return null;
  }
};
const writeLocal = (raw: string) => {
  try {
    localStorage.setItem(LOCAL_SAVED_KEY, raw);
  } catch {
    /* trình duyệt chặn lưu trữ thì bỏ qua */
  }
};

/** Tab Đã lưu: kho thẻ cá nhân, lọc loại và cấp, tìm, bỏ lưu có Hoàn tác */
export const SavedTab: React.FC<{ data: FlashcardBookData; onPractice: () => void; onTest: (url: string) => void; onBrowse: () => void }> = ({
  data,
  onPractice,
  onTest,
  onBrowse,
}) => {
  const [type, setType] = useState<TypeFilter>('all');
  const [level, setLevel] = useState('all');
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState<{ text: string; undo?: () => void; tone: 'success' | 'danger' } | null>(null);
  const timer = useRef(0);
  const busy = useRef(new Set<string>());

  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = (next: NonNullable<typeof toast>) => {
    window.clearTimeout(timer.current);
    setToast(next);
    timer.current = window.setTimeout(() => setToast(null), next.undo ? 5000 : 3200);
  };

  const { saved, savedStatus } = data;
  const found = filterSaved(saved, type, level, query);
  const filtered = type !== 'all' || level !== 'all' || !!query.trim();

  const remove = async (item: BookmarkItem) => {
    const key = `${item.itemType}-${item.frontText}`;
    if (busy.current.has(key)) return;
    busy.current.add(key);
    const localOnly = isLocalBookmark(item);
    // Thẻ chỉ lưu trong trình duyệt không có mã thật trên máy chủ nên không gọi API (gọi sẽ thành lưu nhầm thẻ khác)
    if (!localOnly) {
      const res = await flashcardService.toggleBookmark(item.itemType, item.itemId);
      if (!res.success) {
        busy.current.delete(key);
        show({ text: res.message || 'Chưa bỏ lưu được thẻ. Thử lại sau.', tone: 'danger' });
        return;
      }
    }
    const { raw, removed } = removeLocalBookmark(readLocal(), item);
    if (removed.length) writeLocal(raw);
    data.setSaved((list) => list.filter((x) => x.bookmarkId !== item.bookmarkId));
    busy.current.delete(key);
    show({
      text: `Đã bỏ lưu ${item.frontText}`,
      tone: 'success',
      undo: async () => {
        setToast(null);
        if (!localOnly) {
          const res = await flashcardService.toggleBookmark(item.itemType, item.itemId);
          if (!res.success) {
            show({ text: res.message || 'Chưa hoàn tác được.', tone: 'danger' });
            return;
          }
        }
        if (removed.length) {
          try {
            const now = JSON.parse(readLocal() || '[]');
            writeLocal(JSON.stringify([...(Array.isArray(now) ? now : []), ...removed]));
          } catch {
            writeLocal(JSON.stringify(removed));
          }
        }
        await data.reloadSaved();
      },
    });
  };

  return (
    <section className="pg-r saved" aria-labelledby="fc-saved-title">
      <h2 id="fc-saved-title" className="pg-h">
        Kho thẻ cá nhân đã lưu
      </h2>
      <p className="pg-hs tnum" role="status">
        {filtered ? `${found.length} trên ${saved.length} thẻ` : saved.length ? `${saved.length} thẻ` : 'Chưa có thẻ nào'}
      </p>
      {savedStatus === 'loading' ? (
        <div className="fcb-rows-loading" aria-busy="true" aria-label="Đang tải thẻ đã lưu">
          {Array.from({ length: 5 }, (_, i) => (
            <i key={i} className="jc-skel" />
          ))}
        </div>
      ) : savedStatus === 'error' ? (
        <PageMessage icon="cloud_off" title="Chưa tải được thẻ đã lưu">
          <Button icon="refresh" onClick={() => void data.reloadSaved()}>
            Thử lại
          </Button>
        </PageMessage>
      ) : saved.length === 0 ? (
        <PageMessage icon="bookmark_add" title="Bạn chưa lưu thẻ nào" text="Bấm biểu tượng lưu trên thẻ khi học, trong phòng Hội thoại AI hoặc ở trang kết quả. Thẻ đã lưu sẽ gom về đây.">
          <button type="button" className="more-b" onClick={onBrowse}>
            Xem bộ thẻ theo chủ đề
          </button>
        </PageMessage>
      ) : (
        <>
          <div className="sv-a">
            <Button variant="primary" icon="play_arrow" onClick={onPractice}>
              Luyện tập ngay ({saved.length} thẻ)
            </Button>
            <Button variant="secondary" icon="quiz" onClick={() => onTest(SAVED_TEST_URL)}>
              Kiểm tra ({saved.length} thẻ)
            </Button>
          </div>
          <div className="sv-f">
            <SegmentedControl
              size="sm"
              ariaLabel="Loại thẻ"
              value={type}
              onChange={(v) => setType(v as TypeFilter)}
              options={[
                { value: 'all', label: 'Tất cả' },
                { value: 'vocabulary', label: 'Từ vựng' },
                { value: 'grammar', label: 'Ngữ pháp' },
              ]}
            />
            <SegmentedControl
              size="sm"
              ariaLabel="Cấp JLPT"
              value={level}
              onChange={setLevel}
              options={[
                { value: 'all', label: 'Mọi cấp' },
                { value: 'N5', label: 'N5' },
                { value: 'N4', label: 'N4' },
                { value: 'N3', label: 'N3' },
              ]}
            />
          </div>
          <TextField
            className="fcb-find"
            icon="search"
            type="search"
            aria-label="Tìm trong thẻ đã lưu"
            placeholder="Tìm chữ, cách đọc hoặc nghĩa"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            trailing={query ? <IconButton icon="close" label="Xoá ô tìm" size="sm" onClick={() => setQuery('')} /> : undefined}
          />
          {found.length > 0 ? (
            <ul className="cl2">
              {found.map((it) => (
                <SavedRow key={it.bookmarkId} item={it} onRemove={() => void remove(it)} />
              ))}
            </ul>
          ) : (
            <PageMessage icon="filter_alt_off" title="Không có thẻ nào khớp bộ lọc">
              <button
                type="button"
                className="more-b"
                onClick={() => {
                  setType('all');
                  setLevel('all');
                  setQuery('');
                }}
              >
                Xoá bộ lọc
              </button>
            </PageMessage>
          )}
        </>
      )}
      {toast && (
        <div className="fcb-toast">
          <Toast
            tone={toast.tone}
            onClose={() => setToast(null)}
            action={
              toast.undo && (
                <Button size="sm" variant="ghost" onClick={toast.undo}>
                  Hoàn tác
                </Button>
              )
            }
          >
            {toast.text}
          </Toast>
        </div>
      )}
    </section>
  );
};
