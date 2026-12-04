import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { slideInClass } from '../../utils/pageSlide';
import { SegmentedControl } from '../../components/jcap';
import { ConversationHistoryView } from '../ConversationHistoryView';
import { ShadowingHistoryPanel } from '../shadowing/ShadowingHistoryPanel';
import '../../styles/ket-qua-theme.css';
import './results.css';
import { useTheme } from '../../contexts/ThemeContext';

type ResultsTab = 'roleplay' | 'shadowing';

/** Bộ lọc vệt mực cho triện hạng (CSS dùng url(#kq-inkfx)); đặt một lần cho trang */
const InkFilter: React.FC = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
    <defs>
      <filter id="kq-inkfx" x="-6%" y="-6%" width="112%" height="112%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={4} result="n1" />
        <feDisplacementMap in="SourceGraphic" in2="n1" scale={1.7} result="d" />
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves={3} seed={11} result="n2" />
        <feColorMatrix in="n2" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.6 2.75" result="m" />
        <feComposite in="d" in2="m" operator="in" />
      </filter>
    </defs>
  </svg>
);

/**
 * Trang Kết quả (/roleplay/results), HANDOFF mục 9f vòng 4 hướng B: hai tab Hội thoại AI và Shadowing.
 * Tab đang xem nằm trên URL (?tab=shadowing) để link từ trang Shadowing mở đúng tab và nút Back hoạt động.
 */
export const ResultsView: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const { themeFor } = useTheme();
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Nền trang do khung ứng dụng (.jx-page) vẽ: cho khung dùng bảng màu Kết quả khi đang ở trang này, rời trang thì gỡ
  useEffect(() => {
    const page = rootRef.current?.closest('.jx-page');
    if (!page) return;
    page.classList.add('kq-theme');
    return () => page.classList.remove('kq-theme');
  }, []);
  // Về từ trang chi tiết: trượt vào từ trái (chỉ lần vào đầu, không chạy lại khi đổi tab)
  const [enter] = useState(() => slideInClass(location.state, 'kq'));
  const tab: ResultsTab = searchParams.get('tab') === 'shadowing' ? 'shadowing' : 'roleplay';

  const changeTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'shadowing') params.set('tab', 'shadowing');
    else params.delete('tab');
    setSearchParams(params);
  };

  return (
    <div ref={rootRef} className={`kql kq-theme jx-touch-page pb-6${enter}`} data-theme={themeFor('learn')}>
      <InkFilter />
      <div className="lb-in">
        <header className="lb-head">
          <h1>Kết quả</h1>
          <SegmentedControl
            size="sm"
            ariaLabel="Loại kết quả"
            value={tab}
            onChange={changeTab}
            options={[
              { value: 'roleplay', label: 'Hội thoại AI', icon: 'forum' },
              { value: 'shadowing', label: 'Shadowing', icon: 'record_voice_over' },
            ]}
          />
        </header>

        {tab === 'shadowing' ? <ShadowingHistoryPanel /> : <ConversationHistoryView />}
      </div>
    </div>
  );
};
