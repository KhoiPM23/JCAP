import React from 'react';

/**
 * Mở/thu có chiều cao chạy mượt (grid-template-rows 0fr ↔ 1fr, HANDOFF 9m "Chuyển động").
 * Khi đóng nội dung có visibility: hidden nên trình đọc màn hình không đọc phần đang ẩn.
 */
export const Collapse: React.FC<{ open: boolean; id?: string; className?: string; children: React.ReactNode }> = ({ open, id, className, children }) => (
  <div id={id} className={`kb-col${open ? ' open' : ''}${className ? ` ${className}` : ''}`}>
    <div className="kb-colin">{children}</div>
  </div>
);
