import React from 'react';
import type { FlashcardSetSummary } from '../../types/flashcard';
import { SegmentedControl } from '../jcap';
import { topicKey, topicState, topicStateText, type TypeFilter } from './bookLogic';

const WINDOW = 24;

/** Dãy chấm chọn trang: mọi chấm cùng cỡ; nhiều hơn 24 trang thì hiện cửa sổ quanh trang đang mở */
export const PageDots: React.FC<{ list: FlashcardSetSummary[]; current: number; onSelect: (i: number) => void }> = ({ list, current, onSelect }) => {
  const start = Math.max(0, Math.min(current - 11, list.length - WINDOW));
  return (
    <div className="dots" role="group" aria-label="Chọn trang chủ đề">
      {start > 0 && (
        <span className="dt-more" aria-hidden="true">
          …
        </span>
      )}
      {list.slice(start, start + WINDOW).map((s, k) => {
        const i = start + k;
        const state = topicState(s);
        return (
          <button
            key={topicKey(s)}
            type="button"
            className={`dt${i === current ? ' on' : ''}${state === 'new' ? '' : ` ${state}`}`}
            aria-current={i === current ? 'page' : undefined}
            aria-label={`Trang ${i + 1}: ${s.topicTitle}, ${topicStateText(s)}`}
            title={s.topicTitle}
            onClick={() => onSelect(i)}
          />
        );
      })}
      {start + WINDOW < list.length && (
        <span className="dt-more" aria-hidden="true">
          …
        </span>
      )}
    </div>
  );
};

export const BookPager: React.FC<{
  list: FlashcardSetSummary[];
  current: number;
  tocOpen: boolean;
  type: TypeFilter;
  onView: (showList: boolean) => void;
  onType: (t: TypeFilter) => void;
  onSelect: (i: number) => void;
}> = ({ list, current, tocOpen, type, onView, onType, onSelect }) => (
  <div className="strip">
    {list.length > 0 && (
      <SegmentedControl
        className="book-view-switch"
        size="sm"
        ariaLabel="Cách xem chủ đề"
        value={tocOpen ? 'list' : 'detail'}
        onChange={(v) => onView(v === 'list')}
        options={[
          { value: 'list', label: 'Danh sách chủ đề', icon: 'list' },
          { value: 'detail', label: 'Chi tiết chủ đề', icon: 'menu_book' },
        ]}
      />
    )}
    <SegmentedControl
      size="sm"
      ariaLabel="Loại bộ"
      value={type}
      onChange={(v) => onType(v as TypeFilter)}
      options={[
        { value: 'all', label: 'Tất cả' },
        { value: 'vocabulary', label: 'Từ vựng' },
        { value: 'grammar', label: 'Ngữ pháp' },
      ]}
    />
    {!tocOpen && <PageDots list={list} current={current} onSelect={onSelect} />}
    {!tocOpen && list.length > 0 && (
      <span className="dt-pos tnum">
        {current + 1} / {list.length}
      </span>
    )}
    {!tocOpen && list.length > 1 && <p className="kh">
      <kbd>←</kbd>
      <kbd>→</kbd> lật trang
    </p>}
  </div>
);
