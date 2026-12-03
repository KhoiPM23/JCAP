import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '../../components/jcap';
import { ConversationHistoryView } from '../ConversationHistoryView';
import { ShadowingHistoryPanel } from '../shadowing/ShadowingHistoryPanel';
import './results.css';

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
 * Trang Kết quả (/roleplay/results), HANDOFF mục 9f vòng 3: hai tab Hội thoại AI và Shadowing.
 * Tab đang xem nằm trên URL (?tab=shadowing) để link từ trang Shadowing mở đúng tab và nút Back hoạt động.
 */
export const ResultsView: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: ResultsTab = searchParams.get('tab') === 'shadowing' ? 'shadowing' : 'roleplay';

  const changeTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'shadowing') params.set('tab', 'shadowing');
    else params.delete('tab');
    setSearchParams(params);
  };

  return (
    <div className="kq jx-touch-page pb-6">
      <InkFilter />
      <div className="kq-head">
        <div>
          <h1>Kết quả</h1>
          <p>Xem lại các buổi đã luyện và điểm của từng buổi.</p>
        </div>
        <SegmentedControl
          ariaLabel="Chọn loại kết quả"
          value={tab}
          onChange={changeTab}
          options={[
            { value: 'roleplay', label: 'Hội thoại AI', icon: 'forum' },
            { value: 'shadowing', label: 'Shadowing', icon: 'record_voice_over' },
          ]}
        />
      </div>

      {tab === 'shadowing' ? <ShadowingHistoryPanel /> : <ConversationHistoryView />}
    </div>
  );
};
