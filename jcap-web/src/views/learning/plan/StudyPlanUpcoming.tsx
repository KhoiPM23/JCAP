import { useMemo, useState } from 'react';
import { usePhoneViewport } from '../../../hooks/usePhoneViewport';
import { Button, Icon } from '../../../components/jcap';
import { LearnerLearningError } from '../../../services/learnerLearningService';
import { studyPlanService } from '../../../services/studyPlanService';
import type { StudyWeekOutlook } from '../../../types/studyPlan';
import { LevelBadge, useLearningResource } from '../LearningShared';
import { activities, dayLabel, shortDate } from './studyPlanPresentation';



export function StudyPlanUpcoming({ onSaved }: { onSaved: () => void }) {
  const mobile = usePhoneViewport();
  const { data, loading, error, reload } = useLearningResource<StudyWeekOutlook>('plan/next-week');
  const [saved, setSaved] = useState<StudyWeekOutlook | null>(null);
  const [preview, setPreview] = useState<{ key: string; plan: StudyWeekOutlook } | null>(null);
  const [selection, setSelected] = useState<string[] | null>(null);
  const [rebuild, setRebuild] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [filter, setFilter] = useState('');
  const base = saved ?? data;
  const selected = selection ?? (saved ? [] : base?.placedCarryOverIds ?? []);
  const settingsKey = `${[...selected].sort().join(',')}|${rebuild}`;
  const needsPreview = selection !== null || rebuild;
  const freshPreview = base && preview?.key === settingsKey && preview.plan.revision === base.revision
    && preview.plan.startsOn === base.startsOn ? preview.plan : null;
  const shown = freshPreview ?? base;
  const total = useMemo(() => shown?.days.flatMap(day => day.tasks) ?? [], [shown]);

  function toggle(id: string) {
    setMessage('');
    setFailure('');
    setSelected(selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id]);
  }

  async function send(mode: 'preview' | 'save') {
    if (!base || busy || (mode === 'save' && needsPreview && !freshPreview)) return;
    setFailure('');
    setMessage('');
    setBusy(mode);
    try {
      const result = await studyPlanService.prepareUpcoming({
        revision: base.revision, startsOn: base.startsOn, carryOverTaskIds: selected, rebuild,
      }, mode === 'preview');
      if (mode === 'preview') {
        setPreview({ key: settingsKey, plan: result });
      } else {
        setSaved(result);
        setSelected(null);
        setRebuild(false);
        setPreview(null);
        setMessage(result.placedCarryOverIds.length
          ? `Đã lưu lịch tuần tới và chuyển ${result.placedCarryOverIds.length} việc học.`
          : 'Đã lưu lịch tuần tới.');
        onSaved();
      }
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Chưa thể chuẩn bị lịch tuần tới.');
      if (cause instanceof LearnerLearningError && cause.status === 409) {
        setSaved(null);
        setSelected(null);
        setRebuild(false);
        setPreview(null);
        reload();
      }
    } finally {
      setBusy(null);
    }
  }

  if (!base || !shown) {
    return <section className="sp-agenda lc-paper" aria-labelledby="sp-upcoming-title">
      <h2 id="sp-upcoming-title">Chuẩn bị tuần tới</h2>
      {loading && <p role="status" className="sp-loading">Đang xếp bản xem trước…</p>}
      {error && <div className="sp-error-panel" role="alert"><p>{error.message}</p>
        <Button variant="ghost" onClick={reload}>Thử lại</Button></div>}
    </section>;
  }

  const visibleBacklog = base.backlog.filter(task => !filter || task.kind === filter);
  const rejected = new Map<string, string>(shown.unplaced.map(entry => [entry.taskId, entry.reason]));
  const pendingChanges = needsPreview && !freshPreview;

  return (
    <div className="sp-outlook">
      <section className="sp-agenda lc-paper" aria-labelledby="sp-upcoming-title">
        <header className="sp-section-header">
          <div><h2 id="sp-upcoming-title">Chuẩn bị tuần tới</h2>
            <p>Tuần từ {shortDate(shown.startsOn)}. Cân đối phần luyện mới và phần còn dở trong {shown.minutesPerDay} phút/ngày.</p></div>
          <span className="sp-status">{shown.isSaved && !freshPreview ? 'Đã lưu' : 'Xem trước'}</span>
        </header>
        <div className="sp-outlook-stat">
          <span><strong>{total.length}</strong> việc đã xếp</span>
          <span><strong>{shown.days.filter(day => day.tasks.length > 0).length}</strong> ngày học</span>
          <span><strong>{total.reduce((time, task) => time + task.minutes, 0)}</strong> phút dự kiến</span>
        </div>
      </section>

      <section className="sp-agenda" aria-labelledby="sp-backlog-title">
        <header className="sp-section-header">
          <div><h2 id="sp-backlog-title">Việc có thể chuyển</h2>
            <p>Chọn bài còn dở của tuần này để xếp vào thời gian trống tuần tới.</p></div>
          <span className="sp-small-count">{selected.length} đã chọn</span>
        </header>
        {base.backlog.length > 0 && <>
          <label className="sp-field sp-backlog-filter"><span>Loại hoạt động</span>
            <select value={filter} disabled={Boolean(busy)} onChange={event => setFilter(event.target.value)}>
              <option value="">Tất cả</option>
              {Object.entries(activities).map(([key, activity]) => <option value={key} key={key}>{activity.name}</option>)}
            </select>
          </label>
          <ul className="sp-backlog-list">
            {visibleBacklog.map(task => (
              <li key={task.id}>
                <label>
                  <input type="checkbox" checked={selected.includes(task.id)} onChange={() => toggle(task.id)}
                    disabled={Boolean(busy)} />
                  <span><strong>{task.title}</strong>
                    <small>{activities[task.kind].name} · Hạn cũ {shortDate(task.dueDate)} · {task.minutes} phút</small>
                    {rejected.has(task.id) && <small className="sp-backlog-warning">{rejected.get(task.id)}</small>}
                  </span>
                  <LevelBadge level={task.level} />
                </label>
              </li>
            ))}
          </ul>
          {visibleBacklog.length === 0 && <p className="sp-notebook-note">Không có việc quá lịch ở nhóm này.</p>}
        </>}
        {base.backlog.length === 0 && <p className="sp-empty-inline">Hiện không có việc quá lịch để chuyển.</p>}
        {base.isSaved && (
          <label className="sp-rebuild sp-next-rebuild">
            <input type="checkbox" checked={rebuild} disabled={Boolean(busy)} onChange={event => {
              setFailure('');
              setMessage('');
              setRebuild(event.target.checked);
            }} />
            <span><strong>Xếp lại các việc hệ thống đã tự chọn</strong>
              <small>Giữ các việc đã chuyển sang. Sắp lịch lại để có chỗ cho việc luyện bù mới.</small></span>
          </label>
        )}
      </section>

      <section className="sp-agenda" aria-labelledby="sp-outlook-days">
        <header className="sp-section-header">
          <div><h2 id="sp-outlook-days">{shown.isSaved && !freshPreview ? 'Lịch tuần tới' : 'Xem trước lịch'}</h2>
            {pendingChanges && <p role="status">Lựa chọn đã đổi. Hãy xem trước lại để biết các việc nào xếp được.</p>}</div>
        </header>
        <div className="sp-outlook-days">
          {shown.days.map(day => {
            const date = dayLabel(day.date, { weekday: 'long', day: 'numeric', month: 'numeric' });
            const tasks = day.tasks.length ? <ul>{day.tasks.map(task => <li key={task.id}>
              <span><Icon name={activities[task.kind].icon} size={18} /> <strong>{task.title}</strong></span>
              <small>{task.level} · {task.minutes} phút{task.isCarriedIn && <> · Luyện bù</>}</small>
            </li>)}</ul> : <p>{day.isPreferredDay ? 'Chưa xếp việc' : 'Ngày nghỉ'}</p>;
            if (mobile && day.tasks.length) {
              return (
                <details key={day.date} className="sp-outlook-day preferred">
                  <summary>{date}<span>{day.tasks.length} việc · {day.tasks.reduce((sum, task) => sum + task.minutes, 0)} phút</span></summary>
                  {tasks}
                </details>
              );
            }
            return (
              <div key={day.date} className={`sp-outlook-day${day.isPreferredDay ? ' preferred' : ''}`}>
                <h3>{date}</h3>
                {tasks}
              </div>
            );
          })}
        </div>
        {freshPreview && freshPreview.unplaced.length > 0 && <p className="sp-notebook-note" role="status">
          {freshPreview.unplaced.length} việc chưa xếp được. Bản lưu chỉ chuyển các việc có chỗ trong lịch.
        </p>}
        {failure && <p className="sp-error" role="alert">{failure}</p>}
        {message && <p className="sp-notice" role="status"><Icon name="check_circle" size={18} /> {message}</p>}
        <div className="sp-form-actions">
          {needsPreview && <Button variant="secondary" disabled={Boolean(busy)} onClick={() => void send('preview')}>
            {busy === 'preview' ? 'Đang xếp thử…' : 'Xem trước lựa chọn'}
          </Button>}
          <Button variant="primary" icon="event_available" disabled={Boolean(busy) || pendingChanges || (base.isSaved && !needsPreview)}
            onClick={() => void send('save')}>
            {busy === 'save' ? 'Đang lưu…' : 'Lưu lịch tuần tới'}
          </Button>
        </div>
      </section>
    </div>
  );
}
