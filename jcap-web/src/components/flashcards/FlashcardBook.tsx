import React, { useEffect, useRef } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconButton, TextField } from '../jcap';
import './flashcardBook.css';

export interface EdgeTab {
  id: string;
  label: string;
  count?: number;
  on: boolean;
  onSelect: () => void;
}

/** Tab ở cạnh sổ: tab đang mở tô đặc và thò ra ngoài; điện thoại thành hàng chip trên đầu */
export const BookEdgeTabs: React.FC<{ tabs: EdgeTab[] }> = ({ tabs }) => {
  const CLASS: Record<string, string> = { N5: 'n5', N4: 'n4', N3: 'n3', saved: 'sv', history: 'hs', test: 'kt', study: 'ks' };
  const nav = useRef<HTMLElement>(null);
  const active = tabs.find((t) => t.on)?.id;
  // Điện thoại: hàng chip cuộn ngang, đưa chip đang chọn vào khung
  useEffect(() => {
    const box = nav.current;
    const chip = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !chip || box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft += chip.getBoundingClientRect().right - box.getBoundingClientRect().right + 16;
  }, [active]);
  return (
    <nav ref={nav} className="tabs2" aria-label="Phần của sổ">
      {tabs.map((t) => (
        <button key={t.id} type="button" className={`t2 ${CLASS[t.id] ?? ''}${t.on ? ' on' : ''}`} aria-current={t.on ? 'page' : undefined} onClick={t.onSelect}>
          {t.label}
          {t.count !== undefined && <span className="t2-n tnum">{t.count}</span>}
        </button>
      ))}
    </nav>
  );
};

export interface FlashcardBookProps {
  /** Ô tìm chủ đề trên đầu trang; không truyền thì ẩn */
  search?: { value: string; onChange: (v: string) => void };
  left: React.ReactNode;
  right: React.ReactNode;
  tabs: EdgeTab[];
  strip?: React.ReactNode;
  /** Nút lật về trang trước ở gáy sổ (máy tính) */
  turnBack?: { label: string; onClick: () => void };
  /** Hộp thoại, thông báo */
  children?: React.ReactNode;
}

/** Khung cuốn sổ cao đúng màn hình: trang trái, trang phải, tab ở cạnh và dải dưới */
export const FlashcardBook: React.FC<FlashcardBookProps> = ({ search, left, right, tabs, strip, turnBack, children }) => {
  const { themeFor, isDark } = useTheme();
  return (
    <div className="fcb" data-theme={isDark ? themeFor('learn') : themeFor('map')}>
      <header className="ph">
        <h1 className="ph-t">
          Flashcard{' '}
          <span className="jp" lang="ja">
            単語カード
          </span>
        </h1>
        {search && (
          <div className="ph-r">
            <TextField
              className="fcb-search"
              icon="search"
              type="search"
              aria-label="Tìm chủ đề theo tên hoặc mô tả"
              placeholder="Tìm chủ đề theo tên hoặc mô tả"
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              trailing={search.value ? <IconButton icon="close" label="Xoá tìm kiếm" size="sm" onClick={() => search.onChange('')} /> : undefined}
            />
          </div>
        )}
      </header>
      <div className="book">
        <div className="spread">
          {left}
          <div className="pg-wrap">
            <span className="edge e2" aria-hidden="true" />
            <span className="edge e1" aria-hidden="true" />
            {right}
          </div>
          {turnBack && (
            <button type="button" className="turn l" onClick={turnBack.onClick} aria-label={turnBack.label} title={turnBack.label}>
              <Icon name="arrow_back" size={22} />
            </button>
          )}
        </div>
        <BookEdgeTabs tabs={tabs} />
      </div>
      {strip}
      {children}
    </div>
  );
};

/** Trang phải khi đang tải, lỗi hoặc không có gì để hiện */
export const PageMessage: React.FC<{ icon: string; title: string; text?: string; children?: React.ReactNode; big?: boolean }> = ({
  icon,
  title,
  text,
  children,
  big,
}) => (
  <div className={`pg-empty${big ? ' pg-r big' : ' sm'}`} role="status">
    <span className="fcb-round">
      <Icon name={icon} size={28} />
    </span>
    <p>
      <b>{title}</b>
    </p>
    {text && <p className="mut">{text}</p>}
    {children}
  </div>
);

/** Khung chờ của một trang */
export const PageSkeleton: React.FC<{ label: string; side?: 'l' | 'r' }> = ({ label, side = 'r' }) => (
  <div className={`pg-${side} ld`} aria-busy="true">
    <i className="jc-skel s1" />
    <i className="jc-skel s2" />
    <i className="jc-skel s3" />
    <i className="jc-skel s3" />
    <i className="jc-skel s3" />
    <i className="jc-skel s4" />
    <p className="mut">{label}</p>
  </div>
);
