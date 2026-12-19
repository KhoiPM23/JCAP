import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getLearning } from '../../services/learnerLearningService';

export function StudyPlanReminder({ userId }: { userId: string }) {
  const [due, setDue] = useState<{ day: string; startMinute: number } | null>(null);
  const storageKey = 'jcap:study-plan-reminder:' + userId;
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function check() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const entry = await getLearning<typeof due>('plan/reminder', controller.signal);
        if (!controller.signal.aborted) setDue(entry && localStorage.getItem(storageKey) !== entry.day ? entry : null);
      } catch { /* Retry on the next tick. */ }
      finally { pending = false; }
    }
    void check();
    const timer = window.setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [storageKey]);
  if (!due) return null;
  const dismiss = () => { localStorage.setItem(storageKey, due.day); setDue(null); };
  return <aside role="status" className="fixed bottom-20 right-3 z-50 rounded-lg bg-white text-gray-900 shadow-lg border p-3">
    <strong>Lịch tự học lúc {String(Math.floor(due.startMinute / 60)).padStart(2, '0')}:{String(due.startMinute % 60).padStart(2, '0')}</strong>
    <div><Link className="underline" to="/learning/plan" onClick={dismiss}>Mở lịch hôm nay</Link>
    <button className="ml-4 p-2" onClick={dismiss}>Đóng</button></div>
  </aside>;
}
