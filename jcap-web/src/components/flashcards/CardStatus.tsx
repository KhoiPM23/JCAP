import React from 'react';
import { Icon } from '../jcap';

const LOOK = {
  due: { icon: 'event_repeat', cls: 'due' },
  learn: { icon: 'check_circle', cls: 'learn' },
  new: { icon: 'radio_button_unchecked', cls: 'new' },
  fresh: { icon: 'fiber_new', cls: 'new' },
} as const;

/** Trạng thái học của một thẻ: luôn có cả icon và chữ */
export const CardStatus: React.FC<{ kind: keyof typeof LOOK; children: React.ReactNode }> = ({ kind, children }) => (
  <span className={`cs ${LOOK[kind].cls}`}>
    <Icon name={LOOK[kind].icon} size={15} />
    {children}
  </span>
);
