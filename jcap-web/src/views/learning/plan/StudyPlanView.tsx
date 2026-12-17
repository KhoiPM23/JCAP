import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Icon } from '../../../components/jcap';
import { studyPlanService } from '../../../services/studyPlanService';
import { LearnerLearningError } from '../../../services/learnerLearningService';
import type { StudyPlanAdjustment, StudyPlanDashboard } from '../../../types/studyPlan';
import { StudyPlanPreferencesForm } from './StudyPlanPreferencesForm';
import { StudyPlanSchedule, TaskEditDialog, type TaskChangeInput, type TaskEdit } from './StudyPlanSchedule';
import { StudyPlanReport } from './StudyPlanReport';
import { StudyPlanNotebook } from './StudyPlanNotebook';
import { StudyPlanTrajectory } from './StudyPlanTrajectory';
import { goals, shortDate, weekDate } from './studyPlanPresentation';
import { usePhoneViewport } from '../../../hooks/usePhoneViewport';
import './studyPlan.css';

const sections = [
  { id: 'schedule', label: 'Lịch học', icon: 'calendar_month' },
  { id: 'notebook', label: 'Sổ tra lỗi', icon: 'edit_note' },
  { id: 'report', label: 'Tổng kết tuần', icon: 'bar_chart' },
  { id: 'trajectory', label: 'Tổng kết quá trình', icon: 'monitoring' },
] as const;

export function StudyPlanView() {
  const mobile = usePhoneViewport();
  const [search, setSearch] = useSearchParams();
  const viewedWeek = weekDate(search.get('week'));
  const requestedTab = search.get('tab');
  const active = sections.find(section => section.id === requestedTab)?.id ?? 'schedule';
  const [data, setData] = useState<StudyPlanDashboard | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [taskEdit, setTaskEdit] = useState<TaskEdit | null>(null);
  const [pauseDate, setPauseDate] = useState('');
  const [showPause, setShowPause] = useState(false);
  const [notice, setNotice] = useState('');
  const [adjustmentError, setAdjustmentError] = useState('');
  const pendingRead = useRef<AbortController | null>(null);
  const pendingWrite = useRef(false);

  const refresh = useCallback(async (quiet = false) => {
    if (pendingWrite.current) return;
    pendingRead.current?.abort();
    const request = new AbortController();
    pendingRead.current = request;
    if (!quiet) setLoading(true);
    setReadError('');
    try {
      const result = await (viewedWeek ? studyPlanService.get(viewedWeek, request.signal) : studyPlanService.sync(request.signal));
      if (!request.signal.aborted) setData(result);
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof LearnerLearningError && error.status === 409 && !viewedWeek) {
        // Two tabs can prepare a week at the same time. The winning request already saved it.
        try {
          const next = await studyPlanService.sync(request.signal);
          if (!request.signal.aborted) setData(next);
          return;
        } catch (retryError) {
          if (!request.signal.aborted) setReadError(messageOf(retryError));
        }
      } else setReadError(messageOf(error));
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [viewedWeek]);

  useEffect(() => {
    void refresh();
    const focus = () => { if (!viewedWeek) void refresh(true); };
    window.addEventListener('focus', focus);
    return () => {
      pendingRead.current?.abort();
      window.removeEventListener('focus', focus);
    };
  }, [refresh, viewedWeek]);

  function updateLocation(key: 'week' | 'tab', value: string) {
    setSearch(current => {
      const next = new URLSearchParams(current);
      if (next.get('tab') === 'upcoming') next.delete('tab');
      if (key === 'tab' && next.get('week') === 'next') next.delete('week');
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  }

  async function run(
    operation: () => Promise<StudyPlanDashboard>, done: (state: StudyPlanDashboard) => void,
  ) {
    if (pendingWrite.current) return;
    pendingWrite.current = true;
    pendingRead.current?.abort();
    setLoading(false);
    setBusy(true);
    setActionError('');
    setNotice('');
    let conflict = false;
    try {
      const result = await operation();
      setData(result);
      setReadError('');
      done(result);
    } catch (error) {
      setActionError(messageOf(error));
      conflict = error instanceof LearnerLearningError && error.status === 409;
    } finally {
      pendingWrite.current = false;
      setBusy(false);
      if (conflict) void refresh(true);
    }
  }

  function changeTask(input: TaskChangeInput) {
    if (!taskEdit || !data?.preferences) return;
    const revision = data.preferences.revision;
    if (input.action === 'add') {
      void run(() => studyPlanService.add({ ...input, revision }), () => {
        setSelectedDate(input.date);
        setTaskEdit(null);
        setNotice('Đã thêm việc vào lịch.');
      });
      return;
    }
    if (taskEdit.action === 'add') return;
    void run(() => studyPlanService.change(taskEdit.task.id, { ...input, revision }), () => {
      if (input.date) setSelectedDate(input.date);
      setTaskEdit(null);
      setNotice(input.action === 'reviewed' ? 'Đã ghi nhận việc đọc học liệu.' : 'Đã cập nhật lịch học.');
    });
  }

  function applyAdjustment(adjustment: StudyPlanAdjustment) {
    if (!data?.preferences || pendingWrite.current) return;
    const revision = data.preferences.revision;
    setAdjustmentError('');
    void run(async () => {
      try {
        return await studyPlanService.applyAdjustment(adjustment, revision);
      } catch (error) {
        setAdjustmentError(messageOf(error));
        throw error;
      }
    }, () => {
      setSelectedDate(adjustment.scheduledOn);
      setNotice('Đã áp dụng đề xuất vào lịch.');
    });
  }

  const prefs = data?.preferences;
  const week = data?.week;
  const currentDisplayedWeek = viewedWeek || data?.currentWeek || '';
  const [acknowledged, setAcknowledged] = useState('');
  const backlogDays = new Set(week?.days.flatMap(day => day.tasks.filter(t =>
    (t.status === 'overdue' || t.status === 'planned') && t.originallyScheduledOn < (data?.today ?? '')
  ).map(t => t.originallyScheduledOn)));
  const missedDays = Math.max(backlogDays.size, week?.previousMissedDays ?? 0);
  const backlogKey = prefs && week ? 'jcap:missed:' + week.startsOn + ':' + prefs.revision : '';
  const summary = week?.summary;
  const activeWeek = week?.startsOn === currentDisplayedWeek ? week : null;

  return (
    <div className="study-plan" aria-busy={loading}>
      <header className="sp-hero">
        <div className="sp-hero-content">
          <h1>Tự học theo kế hoạch <span lang="ja">学習計画</span></h1>
          {prefs ? (
            <p><strong>{goals[prefs.goal].title}</strong>{!mobile && ' · '}{prefs.targetLevel} · {prefs.minutesPerDay} phút/ngày · {String(Math.floor((prefs.startMinute ?? 1200) / 60)).padStart(2, '0')}:{String((prefs.startMinute ?? 1200) % 60).padStart(2, '0')}
              {prefs.targetDate && <> · Mục tiêu {shortDate(prefs.targetDate)}</>}</p>
          ) : <p>Sắp lịch luyện tiếng Nhật theo mục tiêu và thời gian của bạn.</p>}
        </div>
        <div className="sp-hero-actions">
          {prefs && <Button variant="secondary" icon={editing && mobile ? "close" : "tune"} disabled={busy}
            aria-label={editing ? "Đóng cài đặt" : "Chỉnh kế hoạch"} aria-expanded={editing}
            onClick={() => { setEditing(value => !value); setShowPause(false); setActionError(''); }}>
            {!mobile && (editing ? 'Đóng cài đặt' : 'Chỉnh kế hoạch')}
          </Button>}
          {prefs && !viewedWeek && <Button variant="ghost" disabled={busy}
            icon={prefs.pausedThrough ? 'play_arrow' : 'pause'}
            aria-label={prefs.pausedThrough ? 'Tiếp tục kế hoạch' : 'Tạm nghỉ'} onClick={() => {
              if (prefs.pausedThrough) {
                void run(() => studyPlanService.pause(prefs.revision, null), () => setNotice('Đã tiếp tục kế hoạch.'));
              } else {
                setEditing(false);
                setShowPause(value => !value);
              }
            }}>{!mobile && (prefs.pausedThrough ? 'Tiếp tục kế hoạch' : 'Tạm nghỉ')}</Button>}
          {prefs && !viewedWeek && <Button variant="ghost" icon="sync" aria-label="Cập nhật tiến độ" disabled={loading || busy}
            onClick={() => void refresh()}>{!mobile && 'Cập nhật tiến độ'}</Button>}
          {!prefs && <Link to="/learning/recommendations" className="jc-btn jc-btn--ghost sp-action-link">
            <Icon name="lightbulb" size={18} /> Đề xuất nội dung</Link>}
        </div>
      </header>

      {prefs?.pausedThrough && <p className="sp-notice" role="status">Tạm nghỉ đến hết {shortDate(prefs.pausedThrough)}.</p>}
      {showPause && prefs && data && !viewedWeek && !prefs.pausedThrough && <form className="sp-form sp-pause" onSubmit={event => {
        event.preventDefault();
        void run(() => studyPlanService.pause(prefs.revision, pauseDate), () => setShowPause(false));
      }}>
        <label className="sp-field">Tạm nghỉ đến hết ngày<input type="date" required min={data.today} max={new Date(Date.parse(data.today) + 29 * 86400000).toISOString().slice(0, 10)} value={pauseDate} onChange={event => setPauseDate(event.target.value)} /></label>
        <Button type="submit" disabled={busy}>Lưu</Button>
      </form>}
      {actionError && !taskEdit && !editing && <p role="alert" className="sp-error">{actionError}</p>}
      {readError && <div className="sp-error-panel" role="alert">
        <p>{readError}</p><Button size="sm" variant="ghost" onClick={() => void refresh()}>Thử lại</Button></div>}
      {loading && <p role="status" className="sp-loading">Đang tải kế hoạch…</p>}
      {notice && <p className="sp-notice" role="status"><Icon name="check_circle" size={18} /> {notice}</p>}

      {data && (!prefs || editing) && (
        <StudyPlanPreferencesForm suggestedLevel={data.suggestedLevel} preferences={prefs ?? null} today={data.today} busy={busy} error={actionError}
          onCancel={prefs ? () => { setEditing(false); setActionError(''); } : undefined}
          onSave={input => void run(() => studyPlanService.save(input), result => {
            setEditing(false);
            setSelectedDate(result.today);
            setNotice(prefs ? (result.preferences?.pausedThrough ? 'Đã lưu cài đặt trong thời gian tạm nghỉ.' : 'Đã xếp lại lịch từ hôm nay đến hết tuần.') : 'Đã tạo kế hoạch tuần này.');
            setSearch({});
          })} />
      )}

      {data && prefs && !editing && (
        <>
          <nav className="sp-tabs" aria-label="Các mục của kế hoạch">
            {sections.map(section => (
              <button key={section.id} type="button" onClick={() => updateLocation('tab', section.id === 'schedule' ? '' : section.id)}
                aria-label={section.label} aria-current={active === section.id ? 'page' : undefined} disabled={busy}>
                <Icon name={section.icon} size={19} /> {section.label}
              </button>
            ))}
          </nav>
          {active === 'trajectory' && <StudyPlanTrajectory />}
          {active === 'notebook' && <StudyPlanNotebook />}
          {(active === 'schedule' || active === 'report') && (
            <>
              {active === 'schedule' && !viewedWeek && !prefs.pausedThrough && missedDays >= 2 && acknowledged !== backlogKey && sessionStorage.getItem(backlogKey) !== 'keep' && (
                <section className="sp-agenda">
                  <h2>Bạn muốn giữ nhịp học hiện tại?</h2>
                  <p>Bạn còn bài từ {missedDays} ngày học gần đây. Nếu lịch quá dày hoặc bài quá khó, bạn có thể giảm thời lượng hoặc đổi trình độ. Nếu đang bận, hãy chọn Tạm nghỉ.</p>
                  <Button onClick={() => { sessionStorage.setItem(backlogKey, 'keep'); setAcknowledged(backlogKey); }}>Giữ lịch hiện tại</Button>
                  <Button variant="secondary" onClick={() => setShowPause(true)}>Tôi đang bận · Tạm nghỉ</Button>
                  <Button variant="secondary" onClick={() => setEditing(true)}>Bài quá dày hoặc khó · Chỉnh kế hoạch</Button>
                </section>
              )}
              <div className="sp-week-toolbar">
                <label className="sp-field">
                  <span className="sr-only">Tuần đang xem</span>
                  <select value={viewedWeek} disabled={loading || busy} onChange={event => {
                    setSelectedDate('');
                    updateLocation('week', event.target.value);
                  }}>
                    <option value="">Tuần hiện tại · {shortDate(data.currentWeek)}</option>
                    {data.availableWeeks.filter(start => start !== data.currentWeek || start === viewedWeek).map(start =>
                      <option key={start} value={start}>Tuần từ {shortDate(start)} · {start.slice(0, 4)}</option>)}
                    {viewedWeek && !data.availableWeeks.includes(viewedWeek) &&
                      <option value={viewedWeek}>Tuần từ {shortDate(viewedWeek)}</option>}
                  </select>
                </label>
                {active === 'schedule' && activeWeek && summary && (
                  <div className="sp-week-progress">
                    <span>{summary.completedMinutes}/{summary.plannedMinutes} {mobile ? 'phút' : 'phút theo lịch'}</span>
                    <progress max={Math.max(1, summary.plannedMinutes)} value={summary.completedMinutes} aria-label="Tiến độ tuần" />
                  </div>
                )}
              </div>

              {active === 'schedule' && activeWeek && (activeWeek.adjustments?.length > 0 || adjustmentError) && (
                <section className="sp-agenda sp-adjustments" aria-labelledby="sp-adjustments-title">
                  <header className="sp-section-header"><div><h2 id="sp-adjustments-title">Gợi ý điều chỉnh lịch</h2>
                    <p>Dựa trên việc quá lịch và kết quả luyện trong tuần.</p></div></header>
                  {adjustmentError && <p className="sp-error" role="alert">{adjustmentError}</p>}
                  <ul className="sp-task-list">
                    {activeWeek.adjustments?.map(adjustment => (
                      <li className="sp-adjustment-row" key={adjustment.code}>
                        <div>
                          <strong>{adjustment.title}</strong>
                          <p>{adjustment.reason}</p>
                          <small>{shortDate(adjustment.scheduledOn)} · {adjustment.level}
                            {adjustment.replacesTitle && <> · Thay «{adjustment.replacesTitle}»</>}</small>
                        </div>
                        <Button variant="secondary" size="sm" disabled={busy}
                          onClick={() => applyAdjustment(adjustment)}>Áp dụng</Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!activeWeek && !loading && !readError && <p className="sp-empty-inline">Chưa có dữ liệu kế hoạch cho tuần này.</p>}
              {activeWeek && (active === 'schedule'
                ? <StudyPlanSchedule week={prefs.pausedThrough ? { ...activeWeek, editable: false } : activeWeek} today={data.today} selectedDate={selectedDate} onDay={setSelectedDate}
                  onEdit={edit => { setTaskEdit(edit); setActionError(''); }} />
                : <StudyPlanReport week={activeWeek} />)}
            </>
          )}
        </>
      )}

      {taskEdit && activeWeek && data && (
        <TaskEditDialog key={taskEdit.action === 'add' ? `add-${taskEdit.date}` : `${taskEdit.task.id}-${taskEdit.action}`} edit={taskEdit} budget={prefs?.minutesPerDay ?? 30} week={activeWeek} today={data.today}
          busy={busy} error={actionError} onSave={changeTask} onClose={() => setTaskEdit(null)} />
      )}
    </div>
  );
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Chưa thể tải kế hoạch học. Hãy thử lại.';
}
