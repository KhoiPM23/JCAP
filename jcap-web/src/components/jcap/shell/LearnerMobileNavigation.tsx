import { learnerAccountStudyLinks, isLearnerLinkActive } from './learnerAccountLinks';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { requestLeave } from '../../../utils/leaveGuard';
import { Icon, Logo } from '..';
import { LearnerNotificationBell } from '../../learner/LearnerNotificationBell';
import { useLearnerAccount } from './useLearnerAccount';

const tabs = [
  { to: '/', label: 'Hành trình', icon: 'travel_explore', paths: ['/explore'] },
  { to: '/scenarios', label: 'Hội thoại AI', icon: 'forum', paths: ['/scenarios', '/roleplay'] },
  { to: '/shadowing', label: 'Shadowing', icon: 'record_voice_over', paths: ['/shadowing'] },
  { to: '/learning/plan', label: 'Tự học theo lịch', icon: 'calendar_month', paths: ['/learning/plan'] },
];

const learningLinks = [
  { to: '/learning/topics', label: 'Kho học liệu', icon: 'auto_stories', aliases: ['/learning/vocabularies', '/learning/grammars'] },
  { to: '/flashcards', label: 'Flashcard', icon: 'style' },
  { to: '/community', label: 'Diễn đàn', icon: 'groups', aliases: ['/forum'] },
];
const accountLinks = [
  { to: '/subscription', label: 'Gói & Credit', icon: 'toll', aliases: ['/credits'] },
  { to: '/profile', label: 'Hồ sơ', icon: 'person' },
  ...learnerAccountStudyLinks,
  { to: '/settings', label: 'Cài đặt', icon: 'settings' },
  { to: '/feedback', label: 'Hỗ trợ & Góp ý', icon: 'help', aliases: ['/help'] },
];

const groups = [{ label: 'Học tập', links: learningLinks }, { label: 'Tài khoản', links: accountLinks }];
const moreLinks = [...learningLinks, ...accountLinks];

function matches(path: string, prefix: string) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function LearnerMobileNavigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { credit } = useLearnerAccount();
  const sheet = useRef<HTMLDialogElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const extra = moreLinks.find(item => item.to === location.pathname)
    ?? moreLinks.find(item => isLearnerLinkActive(location.pathname, item));
  const tab = location.pathname === '/' ? tabs[0] : tabs.find(item => item.paths.some(path => matches(location.pathname, path)));
  const title = tab?.to === '/learning/plan' ? 'Tự học theo lịch' : extra?.label ?? tab?.label ?? 'Tổng quan';

  useEffect(() => {
    const closeSheet = () => sheet.current?.close();
    window.addEventListener('popstate', closeSheet);
    return () => window.removeEventListener('popstate', closeSheet);
  }, []);

  return (
    <>
      <header className="jx-mobile-header">
        <Link to="/" className="jx-mobile-home" aria-label="JCAP, về Hành trình"><Logo size={28} withName={false} /></Link>
        <span className="jx-mobile-title" data-wrap={tab?.to === '/learning/plan' || undefined}>{title}</span>
        <Link className="jx-mobile-credit" to="/subscription" aria-label={`${credit} Credit, xem gói và Credit`}>
          <Icon name="toll" size={19} />
          {new Intl.NumberFormat('vi-VN', { notation: 'compact' }).format(credit)}
        </Link>
        <LearnerNotificationBell />
      </header>
      <nav className="jx-mobile-nav" aria-label="Điều hướng học viên">
        {tabs.map(item => {
          const active = item === tab && !extra;
          return <Link key={item.to} to={item.to} aria-current={active ? 'page' : undefined}><Icon name={item.icon} size={23} fill={active} /><span>{item.label}</span></Link>;
        })}
        <button type="button" aria-haspopup="dialog" aria-current={extra ? 'true' : undefined} onClick={() => sheet.current?.showModal()}>
          <Icon name="more_horiz" size={23} /><span>Thêm</span>
        </button>
      </nav>
      <dialog ref={sheet} className="jx-mobile-more" aria-labelledby="jx-mobile-more-title" onClick={event => {
        if (event.target === event.currentTarget) sheet.current?.close();
      }}>
        <div className="jx-mobile-more-content">
          <div className="jx-mobile-more-heading">
            <h2 id="jx-mobile-more-title">Thêm</h2>
            <button type="button" aria-label="Đóng menu" onClick={() => sheet.current?.close()}><Icon name="close" size={24} /></button>
          </div>
          {groups.map(group => (
          <nav key={group.label} aria-label={group.label}>
            <h3 className="mx-2 mt-2 text-xs font-semibold text-sumi-muted">{group.label}</h3>
            {group.links.map(item => (
              <Link key={item.to} to={item.to} onClick={() => sheet.current?.close()} aria-current={item === extra ? 'page' : undefined}>
                <Icon name={item.icon} size={22} /><span>{item.label}</span><Icon name="chevron_right" size={20} />
              </Link>
            ))}
          </nav>
          ))}
          <button type="button" className="jx-mobile-sign-out" disabled={signingOut} onClick={async () => {
            sheet.current?.close();
            if (!requestLeave('__logout__')) return;
            setSigningOut(true);
            await logout();
            navigate('/login', { replace: true });
          }}><Icon name="logout" size={22} />{signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</button>
        </div>
      </dialog>
    </>
  );
}
