import React from 'react';

interface RoomAvatarProps {
  className?: string;
}

/** Chân dung nhân vật AI (vẽ bằng token). Nhóm bd/hd/ey và miệng m0/m1 để CSS .so-pres tạo cử động. */
export const RoomAvatar: React.FC<RoomAvatarProps> = ({ className }) => (
  <svg className={className} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    <circle cx="60" cy="60" r="60" fill="var(--nami-soft)" />
    <g className="bd">
      <path d="M18 120 C22 94 42 86 60 86 C78 86 98 94 102 120 Z" fill="var(--ai)" />
      <path d="M49 87 L60 101 L71 87 Z" fill="var(--paper-50)" />
      <rect x="53" y="74" width="14" height="14" rx="5" fill="var(--sora)" />
      <g className="hd">
        <circle cx="60" cy="56" r="24" fill="var(--sora-soft)" stroke="var(--sora)" strokeWidth="1.5" />
        <path d="M35 56 C34 36 47 28 60 28 C73 28 86 36 85 56 C81 45 71 41 60 41 C49 41 39 45 35 56 Z" fill="var(--sumi)" />
        <rect x="34" y="40" width="52" height="8" rx="4" fill="var(--paper-50)" stroke="var(--line-strong)" strokeWidth="1" />
        <path d="M83 43 l9 -5 l-2 8 z" fill="var(--paper-50)" stroke="var(--line-strong)" strokeWidth="1" />
        <circle cx="60" cy="44" r="2.4" fill="var(--shu)" />
        <g className="ey">
          <circle cx="51" cy="58" r="2.5" fill="var(--sumi)" />
          <circle cx="69" cy="58" r="2.5" fill="var(--sumi)" />
        </g>
        <circle cx="46" cy="65" r="3.2" fill="var(--shu-soft)" />
        <circle cx="74" cy="65" r="3.2" fill="var(--shu-soft)" />
        <path className="m0" d="M54 67 Q60 72 66 67" fill="none" stroke="var(--sumi)" strokeWidth="2.2" strokeLinecap="round" />
        <ellipse className="m1" cx="60" cy="69" rx="4.5" ry="3.6" fill="var(--sumi)" />
      </g>
    </g>
  </svg>
);
