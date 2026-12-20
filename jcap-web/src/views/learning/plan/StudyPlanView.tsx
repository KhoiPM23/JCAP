import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icon } from '../../../components/jcap';
import { studyPlanService } from '../../../services/studyPlanService';
import { LearnerLearningError } from '../../../services/learnerLearningService';
import type { StudyKind, StudyPlanDashboard, StudyTask } from '../../../types/studyPlan';
import { StudyPlanPreferencesForm } from './StudyPlanPreferencesForm';
import { activities, shortDate, taskLocation } from './studyPlanPresentation';
import { StudyPlanReport } from './StudyPlanReport';
import './studyPlan.css';



export function StudyPlanView() {
  const [report, setReport] = useState(false);
  const [data, setData] = useState<StudyPlanDashboard | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState('');
  const [actionError, setActionError] = useState('');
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
      const result = await studyPlanService.sync(request.signal);
      if (!request.signal.aborted) setData(result);
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof LearnerLearningError && error.status === 409) {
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
  }, []);

  useEffect(() => {
    void refresh();
    const focus = () => { void refresh(true); };
    window.addEventListener('focus', focus);
    return () => {
      pendingRead.current?.abort();
      window.removeEventListener('focus', focus);
    };
  }, [refresh]);

  async function run(
    operation: () => Promise<StudyPlanDashboard>, done: (state: StudyPlanDashboard) => void,
  ) {
    if (pendingWrite.current) return;
    pendingWrite.current = true;
    pendingRead.current?.abort();
    setLoading(false);
    setBusy(true);
    setActionError('');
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


  const prefs = data?.preferences;
  const days = data?.week?.days ?? [];
  const day = days.find(d => d.date === data?.today);
  const streak = data?.streak ?? 0;
  return <main className="study-plan">
    <header className="sp-hero"><div><h1>Tự học theo lịch</h1>
      {prefs && <p>{prefs.minutesPerDay} phút/ngày · {String(Math.floor((prefs.startMinute ?? 1200) / 60)).padStart(2,'0')}:{String((prefs.startMinute ?? 1200) % 60).padStart(2,'0')}</p>}
    </div>{prefs && <Button variant="secondary" icon="tune" onClick={() => setEditing(!editing)}>Chỉnh lịch</Button>}</header>
    {loading && !data && <p role="status">Đang tải lịch học…</p>}
    {readError && <div role="alert">{readError} <Button onClick={() => void refresh()}>Thử lại</Button></div>}
    {data && (!prefs || editing) && <StudyPlanPreferencesForm preferences={prefs} suggestedLevel={data.suggestedLevel}
      today={data.today} busy={busy} error={actionError} onCancel={prefs ? () => setEditing(false) : undefined}
      onSave={input => void run(() => studyPlanService.save(input), () => setEditing(false))} />}
    {prefs && !editing && <>
      <div className="sp-calendar-nav"><nav className="sp-tabs" aria-label="Kế hoạch học">{['Lịch học', 'Tiến độ tuần'].map((text, index) =>
        <button key={text} aria-current={report === Boolean(index) ? 'page' : undefined} onClick={() => setReport(Boolean(index))}>{text}</button>)}</nav>
        <span className="sp-streak" data-strength={streak >= 7 ? "high" : streak ? "active" : "none"} title="Học đủ 80% mục tiêu ngày để tăng chuỗi, kể cả ngày nghỉ. Chuỗi chỉ ngắt khi hai ngày có lịch liên tiếp đều dưới 80%."><Icon name="local_fire_department" size={20} />{streak} ngày</span>
      </div>
      {report && data?.week ? <StudyPlanReport week={data.week} seconds={data.activitySeconds ?? {}} completed={data.weeklyActivities ?? []} /> :
      <section className="sp-agenda lc-paper">
          {day && <><h2>Bài học hôm nay · {shortDate(day.date)}</h2>
          <TodayActivities tasks={day.tasks} /></>}
      </section>}
    </>}
  </main>;
}

const todayActivityOrder: StudyKind[] = ['conversation', 'shadowing', 'quiz', 'flashcard', 'vocabulary', 'grammar'];

function TodayActivities({ tasks }: { tasks: StudyTask[] }) {
  const visible = tasks.filter(task => task.status !== 'skipped' && task.status !== 'carried');
  if (!visible.length) return <p>Hôm nay bạn có thể tự chọn bài học.</p>;

  return <div className="sp-today-groups">
    {todayActivityOrder.map(kind => {
      const items = visible.filter(task => task.kind === kind);
      if (!items.length) return null;
      const completed = items.filter(task => task.status === 'completed').length;
      return <details key={kind} className="sp-today-group">
        <summary>
          <Icon name={activities[kind].icon} size={19} />
          <strong>{activities[kind].name}</strong>
          <span className="sp-group-count">{completed}/{items.length} đã học</span>
          <span aria-hidden="true" className="sp-group-arrow"><Icon name="expand_more" size={19} /></span>
        </summary>
        <ul className="sp-task-list">{items.map(task => (
          <li key={task.id} className="sp-today-item">
            <div><strong>{task.title}</strong>
              {task.kind !== 'vocabulary' && task.kind !== 'grammar' && <p>{task.reason}</p>}
            </div>
            {task.status === 'completed' ? <span>Đã học</span> : task.contentUnavailable ? <span>Tạm ẩn</span>
              : <Link className="jc-btn jc-btn--secondary jc-btn--sm" aria-label={'Học: ' + task.title} {...taskLocation(task)}>Học</Link>}
          </li>
        ))}</ul>
      </details>;
    })}
  </div>;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Chưa thể tải lịch học.';
}
