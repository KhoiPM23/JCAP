import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { resolveMediaUrl } from '../../../utils/apiBase';
import { Icon } from '../Icon';
import { Logo } from '../Logo';
import { cx } from '../utils';

interface AdminNav {
  id: string;
  label: string;
  icon: string;
  to: string;
  match: (path: string, search: string) => boolean;
}

const isAudio = (p: string, s: string) => p.startsWith('/admin/audio') || (p === '/admin/shadowing' && s.includes('tab=audio'));

const GROUPS: { cap: string; items: AdminNav[] }[] = [
  {
    cap: 'Tổng quan',
    items: [{ id: 'dash', label: 'Dashboard', icon: 'dashboard', to: '/admin/dashboard', match: (p) => p === '/admin' || p.startsWith('/admin/dashboard') }],
  },
  {
    cap: 'Nội dung',
    items: [
      { id: 'scn', label: 'Kịch bản Hội thoại', icon: 'forum', to: '/admin/scenarios', match: (p) => p.startsWith('/admin/scenarios') },
      { id: 'shd', label: 'Quản lý Shadowing', icon: 'record_voice_over', to: '/admin/shadowing', match: (p, s) => p.startsWith('/admin/shadowing') && !isAudio(p, s) },
      { id: 'aud', label: 'Kho Âm thanh', icon: 'graphic_eq', to: '/admin/shadowing?tab=audio', match: isAudio },
      {
        id: 'lib',
        label: 'Kho học liệu',
        icon: 'auto_stories',
        to: '/admin/topics',
        match: (p) => ['/admin/topics', '/admin/vocabularies', '/admin/grammars'].some((x) => p === x || p.startsWith(`${x}/`)),
      },
      { id: 'exp', label: 'Bản đồ Khám phá', icon: 'travel_explore', to: '/admin/explore', match: (p) => p.startsWith('/admin/explore') },
    ],
  },
  {
    cap: 'Hệ thống',
    items: [
      { id: 'usr', label: 'Học viên', icon: 'group', to: '/admin/users', match: (p) => p.startsWith('/admin/users') },
      { id: 'fb', label: 'Hỗ trợ & Góp ý', icon: 'support_agent', to: '/admin/feedback', match: (p) => p.startsWith('/admin/feedback') },
      { id: 'com', label: 'Diễn đàn', icon: 'groups', to: '/admin/community', match: (p) => p.startsWith('/admin/community') },
      { id: 'crd', label: 'Gói & Credit', icon: 'toll', to: '/admin/credits/packages', match: (p) => p.startsWith('/admin/credits') },
      { id: 'noti', label: 'Thông báo', icon: 'campaign', to: '/admin/notifications', match: (p) => p.startsWith('/admin/notifications') },
    ],
  },
];

export interface AdminSidebarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

/** Thanh bên của Admin: dùng chung bộ CSS jx-side với học viên (thu gọn 72px, tooltip, theme sáng/tối) */
export const AdminSidebar: React.FC<AdminSidebarProps> = ({ collapsed, onToggleCollapsed }) => {
  const navigate = useNavigate();
  const { pathname: path, search } = useLocation();
  const { user, logout } = useAuth();
  const { isDark, themeFor } = useTheme();
  const [acctOpen, setAcctOpen] = useState(false);
  const acctRef = useRef<HTMLDivElement>(null);

  useEffect(() => setAcctOpen(false), [path, search]);
  useEffect(() => {
    if (!acctOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!acctRef.current?.contains(e.target as Node)) setAcctOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAcctOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [acctOpen]);

  const go = (to: string) => navigate(to);
  const name = user?.fullName || user?.email || 'Quản trị viên';
  const initial = name.trim().charAt(0).toUpperCase();
  const theme = isDark ? themeFor('learn') : 'hoc-tap';
  const avatarUrl = resolveMediaUrl((user as { avatarUrl?: string } | null)?.avatarUrl);

  return (
    <aside className="jx-side" data-theme={theme} aria-label="Thanh điều hướng quản trị">
      <span className="jx-shell jx-shell--float" data-theme={theme} aria-hidden="true" />
      <span className="jx-shell jx-shell--dock" data-theme={theme} aria-hidden="true" />
      <div className="jx-side-body">
        <div className="jx-side-top">
          <div className="jx-brand">
            <button
              type="button"
              className="jx-ib jx-brand-logo"
              onClick={collapsed ? onToggleCollapsed : () => go('/admin/dashboard')}
              aria-label={collapsed ? 'Mở thanh bên' : 'JCAP Admin'}
            >
              <span className="jx-bl-mark">
                <Logo size={36} withName={false} />
              </span>
              <span className="jx-bl-open">
                <Icon name="left_panel_open" size={22} />
              </span>
              <span className="jx-tip" role="tooltip">
                Mở thanh bên
              </span>
            </button>
            <button type="button" className="jx-lbl jx-brand-name" onClick={() => go('/admin/dashboard')} tabIndex={collapsed ? -1 : 0}>
              JCAP
              <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: 'var(--shu)', verticalAlign: 'middle' }}>Admin</span>
            </button>
            <button type="button" className="jx-ib jx-brand-close" onClick={onToggleCollapsed} tabIndex={collapsed ? -1 : 0} aria-label="Đóng thanh bên">
              <Icon name="left_panel_close" size={22} />
              <span className="jx-tip" role="tooltip">
                Đóng thanh bên
              </span>
            </button>
          </div>

          <nav aria-label="Điều hướng quản trị" className="jx-group jx-nav-scroll">
            {GROUPS.map((g) => (
              <React.Fragment key={g.cap}>
                <span className="jx-lbl jx-cap" style={{ marginTop: 6 }}>
                  {g.cap}
                </span>
                {g.items.map((n) => {
                  const on = n.match(path, search);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      className={cx('jx-row', on && 'on')}
                      style={{ color: 'var(--sumi)' }}
                      onClick={() => go(n.to)}
                      aria-current={on ? 'page' : undefined}
                      title={n.label}
                    >
                      <Icon name={n.icon} size={22} fill={on} />
                      <span className="jx-lbl">{n.label}</span>
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </nav>
        </div>

        <div className="jx-group jx-side-bot" style={{ gap: 4, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
          <div ref={acctRef} className={cx('jx-acct', acctOpen && 'is-open')}>
            <div className="jx-acct-menu" role="menu" aria-label="Tài khoản">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px 10px', marginBottom: 4, borderBottom: '1px solid var(--line)' }}>
                <span className="jx-avatar" style={{ width: 36, height: 36 }}>
                  {avatarUrl ? <img src={avatarUrl} alt="" /> : initial}
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700 }} className="truncate">
                    {name}
                  </span>
                  <span style={{ fontSize: 12, lineHeight: '16px', color: 'var(--sumi-muted)' }} className="truncate">
                    {user?.email}
                  </span>
                </span>
              </div>
              <MenuItem icon="person" label="Hồ sơ cá nhân" on={path.startsWith('/profile')} onClick={() => go('/profile')} />
              <MenuItem icon="settings" label="Cài đặt hệ thống" on={path.startsWith('/admin/settings')} onClick={() => go('/admin/settings')} />
              <span style={{ height: 1, margin: '4px 0', background: 'var(--line)' }} />
              <button type="button" role="menuitem" className="jx-mi" style={{ color: 'var(--danger)' }} onClick={() => logout()}>
                <Icon name="logout" size={20} />
                <span style={{ flexGrow: 1 }}>Đăng xuất</span>
              </button>
            </div>
            <button
              type="button"
              className={cx('jx-row', (path.startsWith('/profile') || path.startsWith('/admin/settings')) && 'on')}
              onClick={() => setAcctOpen(!acctOpen)}
              aria-haspopup="menu"
              aria-expanded={acctOpen}
              title="Tài khoản"
              style={{ height: 48, paddingLeft: 8, color: 'var(--sumi)' }}
            >
              <span className="jx-avatar" style={{ width: 32, height: 32 }}>
                {avatarUrl ? <img src={avatarUrl} alt="" /> : initial}
              </span>
              <span className="jx-lbl" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 14, lineHeight: '20px' }} className="truncate">
                  {name}
                </span>
                <span style={{ fontSize: 12, lineHeight: '16px', fontWeight: 600, color: 'var(--shu)' }}>Quản trị viên</span>
              </span>
              <span className="jx-lbl jx-lbl-fixed jx-acct-chev">
                <Icon name="expand_less" size={20} />
              </span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};

const MenuItem: React.FC<{ icon: string; label: string; on?: boolean; onClick: () => void }> = ({ icon, label, on, onClick }) => (
  <button type="button" role="menuitem" className={cx('jx-mi', on && 'on')} onClick={onClick} aria-current={on ? 'page' : undefined}>
    <Icon name={icon} size={20} />
    <span style={{ flexGrow: 1 }}>{label}</span>
  </button>
);
