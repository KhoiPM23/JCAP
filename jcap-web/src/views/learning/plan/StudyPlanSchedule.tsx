import { useEffect, useRef, useState, type FormEvent } from 'react';
import { usePhoneViewport } from '../../../hooks/usePhoneViewport';
import { Link } from 'react-router-dom';
import { Button, Icon, IconButton } from '../../../components/jcap';
import type { AddStudyTask, ChangeStudyTask, StudyActivityOption, StudyDay, StudyKind, StudyTask, StudyTaskAction, StudyWeek } from '../../../types/studyPlan';
import { LevelBadge } from '../LearningShared';
import { StudyPlanActivityPicker } from './StudyPlanActivityPicker';
import { activities, completionLabels, dayLabel, shortDate, shortTime, taskLocation, taskStatuses, weekdays } from './studyPlanPresentation';

export type TaskEdit = { task: StudyTask; action: StudyTaskAction } | { date: string; action: 'add' };
export type TaskChangeInput = Omit<ChangeStudyTask, 'revision'> | (Omit<AddStudyTask, 'revision'> & { action: 'add' });

interface ScheduleProps {
  week: StudyWeek;
  today: string;
  selectedDate: string;
  onDay: (date: string) => void;
  onEdit: (edit: TaskEdit) => void;
}

export function StudyPlanSchedule({ week, today, selectedDate, onDay, onEdit }: ScheduleProps) {
  const mobile = usePhoneViewport();
  const day = week.days.find(entry => entry.date === selectedDate) ?? week.days.find(entry => entry.date === today) ?? week.days[0];
  const openToday = day.tasks.filter(task => task.status === 'planned' || task.status === 'overdue');
  const catchUp = week.editable && day.date === today
    ? week.days.flatMap(entry => entry.date < today ? entry.tasks.filter(task => task.status === 'overdue') : [])
    : [];

  return (
    <div className="sp-schedule">
      <div className="sp-week-strip" role="group" aria-label="Chọn ngày trong tuần">
        {week.days.map((entry, index) => (
          <WeekDay key={entry.date} day={entry} label={weekdays[index]} selected={entry.date === day.date}
            isToday={entry.date === today} onChoose={() => onDay(entry.date)} />
        ))}
      </div>

      <div className="sp-agenda lc-paper">
        <header className="sp-section-header">
          <div>
            <h2>{day.date === today ? 'Việc hôm nay' : dayLabel(day.date, { weekday: 'long', day: 'numeric', month: 'numeric' })}</h2>
            <p>{openToday.length > 0
              ? `${openToday.length} việc còn lại · khoảng ${openToday.reduce((total, task) => total + task.estimatedMinutes, 0)} phút`
              : day.tasks.length > 0 ? 'Đã xem hết việc của ngày này.' : 'Lịch học của ngày đã chọn.'}</p>
          </div>
          <div className="sp-hero-actions">
            {day.date !== today && week.editable && <Button variant="ghost" size="sm" onClick={() => onDay(today)}>Về hôm nay</Button>}
            {week.editable && day.date >= today && (
              <Button variant="secondary" size="sm" icon="add" aria-label="Thêm việc học" onClick={() => onEdit({ action: 'add', date: day.date })}>{mobile ? 'Thêm' : 'Thêm việc học'}</Button>
            )}
          </div>
        </header>
        {day.tasks.length > 0 ? (
          <ul className="sp-task-list">
            {day.tasks.filter(task => task.kind !== 'vocabulary' && task.kind !== 'grammar').map(task => <TaskCard key={task.id} task={task} today={today} editable={week.editable} onEdit={onEdit} />)}
            {(['vocabulary', 'grammar'] as const).map(kind => {
              const items = day.tasks.filter(task => task.kind === kind && task.status !== 'skipped' && task.status !== 'carried');
              const completed = items.filter(task => task.status === 'completed').length;
              const next = items.find(task => !task.contentUnavailable && (task.status === 'planned' || task.status === 'overdue'));
              const all = day.tasks.filter(task => task.kind === kind);
              if (!all.length) return null;
              return <li key={kind}><details className="sp-reading-group"><summary>{activities[kind].name} · {completed}/{items.length} · {items.reduce((sum, item) => sum + item.estimatedMinutes, 0)} phút</summary>
                <ul className="sp-task-list">{all.map(task => <TaskCard key={task.id} task={task} today={today} editable={week.editable} onEdit={onEdit} />)}</ul></details>
                {next && week.editable && <Link className="jc-btn jc-btn--secondary jc-btn--sm" to={taskLocation(next).to} state={taskLocation(next).state}>Tiếp tục {kind === 'grammar' ? 'ngữ pháp' : 'từ vựng'}</Link>}</li>;
            })}
          </ul>
        ) : (
          <div className="sp-empty-inline">
            <Icon name={day.isPreferredDay ? 'event_available' : 'event_busy'} size={26} />
            <p>{day.isPreferredDay ? 'Ngày này chưa có việc trong kế hoạch.' : 'Bạn dành ngày này để nghỉ. Có thể dời việc từ ngày khác sang.'}</p>
          </div>
        )}
      </div>

      {catchUp.length > 0 && (
        <section className="sp-agenda" aria-labelledby="sp-catch-up">
          <header className="sp-section-header">
            <div>
              <h2 id="sp-catch-up">Việc quá lịch</h2>
              <p>Có thể hoàn thành trong tuần này hoặc dời sang ngày khác.</p>
            </div>
            <span className="sp-small-count">{catchUp.length}</span>
          </header>
          <ul className="sp-task-list">
            {catchUp.map(task => <TaskCard key={task.id} task={task} today={today} editable onEdit={onEdit} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

function WeekDay({ day, label, selected, isToday, onChoose }: {
  day: StudyDay;
  label: string;
  selected: boolean;
  isToday: boolean;
  onChoose: () => void;
}) {
  const active = day.tasks.filter(task => task.status !== 'skipped');
  const complete = active.filter(task => task.status === 'completed').length;
  return (
    <button type="button" className={`sp-day${selected ? ' selected' : ''}${isToday ? ' today' : ''}`}
      aria-pressed={selected} aria-label={`${dayLabel(day.date, { weekday: 'long', day: 'numeric', month: 'numeric' })}, ${complete} trên ${active.length} việc hoàn thành`}
      aria-current={isToday ? 'date' : undefined} onClick={onChoose}>
      <span className="sp-day-name">{label}<span className="sp-day-long">{isToday ? ' · Hôm nay' : ''}</span></span>
      <strong>{day.date.slice(-2)}</strong>
      <span className="sp-day-count">
        {active.length ? `${complete}/${active.length}` : <span aria-hidden="true">–</span>}
      </span>
    </button>
  );
}

function TaskCard({ task, today, editable, onEdit }: {
  task: StudyTask;
  today: string;
  editable: boolean;
  onEdit: (edit: TaskEdit) => void;
}) {
  const mobile = usePhoneViewport();
  const [showActions, setShowActions] = useState(false);
  const activity = activities[task.kind];
  const location = taskLocation(task);
  const isOpen = task.status === 'planned' || task.status === 'overdue';
  const isDue = task.scheduledOn <= today;
  const isReading = task.kind === 'vocabulary' || task.kind === 'grammar';
  return (
    <li className={`sp-task sp-task--${task.status}`}>
      <span className="sp-task-icon" data-kind={task.kind} aria-hidden="true"><Icon name={task.status === 'completed' ? 'check' : activity.icon} size={21} /></span>
      {mobile && editable && isOpen && !task.contentUnavailable && (
        <button type="button" className="jc-btn jc-btn--secondary sp-task-options"
          aria-expanded={showActions} aria-label={`Tùy chọn cho ${task.title}`} onClick={() => setShowActions(value => !value)}>
          <Icon name={showActions ? 'close' : 'more_horiz'} size={21} />
        </button>
      )}
      <div className="sp-task-main">
        <div className="sp-task-meta">
          <span>{activity.name}</span>
          <LevelBadge level={task.level} />
          <span>{task.estimatedMinutes} phút</span>
          {task.status !== 'planned' && <span className={`sp-status ${task.status}`}>{taskStatuses[task.status]}</span>}
        </div>
        <h3>{task.title}</h3>
        {editable && isOpen && task.autoMovedFrom && <p className="sp-task-evidence">Chuyển từ {shortDate(task.autoMovedFrom)} · <button type="button" className="jc-btn jc-btn--ghost jc-btn--sm" onClick={() => onEdit({ task, action: 'undo-move' })}>Hoàn tác</button></p>}
        <p>{task.reason}</p>
        {task.status === 'completed' && (
          <p className="sp-task-evidence">
            {completionLabels[task.completionSource ?? ''] ?? 'Đã hoàn thành'}
            {task.completedAt && <> · {shortTime(task.completedAt)}</>}
            {task.score != null && <> · {task.score}/100</>}
          </p>
        )}
        {task.status === 'overdue' && <p className="sp-task-evidence">Lịch ban đầu {shortDate(task.originallyScheduledOn)}</p>}
        {task.changes.length > 0 && (
          <details className="sp-changes">
            <summary>Lịch sử điều chỉnh ({task.changes.length})</summary>
            <ul>{task.changes.map((change, index) => (
              <li key={`${change.changedAt}-${index}`}>{shortTime(change.changedAt)} · {change.detail}</li>
            ))}</ul>
          </details>
        )}
        {editable && isOpen && (!mobile || showActions || task.contentUnavailable) && (
          <div className="sp-row-actions" aria-label={`Chỉnh ${task.title}`}>
            <button type="button" onClick={() => onEdit({ task, action: 'move' })}>Dời ngày</button>
            <button type="button" onClick={() => onEdit({ task, action: 'replace' })}>{task.contentUnavailable ? 'Chọn bài khác' : 'Đổi hoạt động'}</button>
            {isReading && !task.contentUnavailable && <button type="button" onClick={() => onEdit({ task, action: 'reviewed' })}>Đã đọc</button>}
            <button type="button" onClick={() => onEdit({ task, action: 'skip' })}>Bỏ qua</button>
          </div>
        )}
      </div>
      <div className="sp-task-side">
        {editable && isOpen && !task.contentUnavailable && (
          <Link className="jc-btn jc-btn--primary jc-btn--sm sp-action-link" to={location.to} state={location.state}>
            {!isDue ? 'Học trước' : isReading ? 'Mở học liệu' : 'Bắt đầu'} <Icon name="arrow_forward" size={17} />
          </Link>
        )}
        {task.status === 'completed' && task.resultPath && (
          <Link to={task.resultPath} className="jc-btn jc-btn--ghost jc-btn--sm sp-action-link">Xem kết quả</Link>
        )}
        {editable && task.status === 'skipped' && (
          <Button variant="secondary" size="sm" onClick={() => onEdit({ task, action: 'restore' })}>Khôi phục</Button>
        )}
      </div>
    </li>
  );
}

const labels: Record<TaskEdit['action'], { title: string; confirm: string; help: string }> = {
  add: { title: 'Thêm việc học', confirm: 'Thêm vào lịch', help: 'Chọn một bài ở trình độ mục tiêu hoặc hoạt động tự chọn.' },
  move: { title: 'Dời lịch', confirm: 'Lưu ngày mới', help: 'Chọn một ngày còn lại trong tuần này.' },
  replace: { title: 'Đổi hoạt động', confirm: 'Đổi hoạt động', help: 'Hệ thống chọn một bài phù hợp với hoạt động bạn muốn luyện.' },
  skip: { title: 'Bỏ qua việc học', confirm: 'Bỏ qua', help: 'Việc này sẽ được loại khỏi tiến độ tuần. Bạn có thể khôi phục lại.' },
  restore: { title: 'Khôi phục việc học', confirm: 'Khôi phục', help: 'Đưa hoạt động này trở lại kế hoạch tuần.' },
  'undo-move': { title: 'Hoàn tác dời tự động', confirm: 'Hoàn tác', help: 'Trả bài về ngày trước đó và giữ ngày này cho bạn tự sắp xếp.' },
  reviewed: { title: 'Xác nhận đã đọc', confirm: 'Đánh dấu đã đọc', help: 'Xác nhận này tính vào kế hoạch học. Kết quả ôn tập vẫn phụ thuộc vào bài bạn làm trong Flashcard hoặc Quiz.' },
};

export function TaskEditDialog({ edit, budget, week, today, busy, error, onSave, onClose }: {
  edit: TaskEdit;
  budget: number;
  week: StudyWeek;
  today: string;
  busy: boolean;
  error: string;
  onSave: (input: TaskChangeInput) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const task = edit.action === 'add' ? null : edit.task;
  const choosesActivity = edit.action === 'add' || edit.action === 'replace';
  const choices = week.days.filter(day => day.date >= today && day.date !== task?.scheduledOn);
  const [date, setDate] = useState(edit.action === 'add' ? edit.date : choices[0]?.date ?? '');
  const [kind, setKind] = useState<StudyKind>(task?.kind ?? 'vocabulary');
  const [option, setOption] = useState<StudyActivityOption | null>(null);
  const targetDate = edit.action === 'undo-move' ? task?.autoMovedFrom :
    edit.action === 'add' || edit.action === 'move' ? date : task?.scheduledOn;
  const targetDay = week.days.find(day => day.date === targetDate);
  const baseMinutes = targetDay?.tasks.filter(t => t.id !== task?.id && t.status !== 'skipped' && t.status !== 'carried')
    .reduce((sum, t) => sum + t.estimatedMinutes, 0) ?? 0;
  const projected = baseMinutes + (choosesActivity ? option?.estimatedMinutes ?? 0 : task?.estimatedMinutes ?? 0);
  const needsConfirmation = !['skip', 'reviewed'].includes(edit.action) && projected > budget && (!choosesActivity || !!option);
  const confirmationKey = [targetDate, option?.key, projected].join(':');
  const [confirmedKey, setConfirmedKey] = useState('');
  const confirmOverBudget = needsConfirmation && confirmedKey === confirmationKey;
  const label = labels[edit.action];
  const mobile = usePhoneViewport();
  const destination = week.days.find(day => day.date === date);
  const minutesAfterChange = (day: StudyDay) => day.tasks
    .filter(entry => entry.status !== 'skipped' && entry.status !== 'carried')
    .reduce((sum, entry) => sum + entry.estimatedMinutes, task?.estimatedMinutes ?? option?.estimatedMinutes ?? 0);
  const moveTotal = edit.action === 'move' && destination ? minutesAfterChange(destination) : null;
  const formatMinutes = (value: number) => value.toLocaleString('vi-VN') + ' phút';
  const addSummary = edit.action === 'add' && option && destination && (
    <p aria-live="polite">Sau khi thêm: {minutesAfterChange(destination)} phút · mục tiêu {budget} phút</p>
  );

  useEffect(() => {
    panel.current?.showModal();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || (needsConfirmation && !confirmOverBudget) || (choosesActivity && !option)) return;
    if (edit.action === 'add' && option) {
      onSave({ action: 'add', date, kind, option: option.key, confirmOverBudget });
    } else if (edit.action !== 'add') {
      onSave({ action: edit.action, confirmOverBudget, ...(edit.action === 'move' ? { date } : {}),
        ...(edit.action === 'replace' && option ? { kind, option: option.key } : {}) });
    }
  }

  return (
    <dialog ref={panel} className="sp-dialog" aria-labelledby="sp-dialog-title" onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      <form onSubmit={submit}>
        <header>
          <h2 id="sp-dialog-title">{label.title}</h2>
          <IconButton type="button" icon="close" label="Đóng" disabled={busy} onClick={onClose} />
        </header>
        <p className="sp-dialog-item">{edit.action === 'add' ? dayLabel(edit.date, { weekday: 'long', day: 'numeric', month: 'numeric' }) : task?.title}</p>
        <p className={choosesActivity ? "sp-picker-help" : undefined}>{label.help}</p>
        {edit.action === 'move' && (
          <div className="sp-field">
            <label htmlFor="sp-move-date">Dời bài sang ngày</label>
            {choices.length ? <select id="sp-move-date" value={date} disabled={busy} onChange={event => setDate(event.target.value)}>
              {choices.map(day => <option key={day.date} value={day.date}>
                {dayLabel(day.date, { weekday: 'long', day: 'numeric', month: 'numeric' })}
              </option>)}
            </select> : <small>Tuần này không còn ngày phù hợp.</small>}
            {moveTotal !== null && <div aria-live="polite" aria-atomic="true">
              <p>Sau khi dời bài, tổng thời gian học dự kiến của ngày này là <strong>{formatMinutes(moveTotal)}</strong>.</p>
            </div>}
          </div>
        )}
        {choosesActivity && <StudyPlanActivityPicker kind={kind} selected={option?.key ?? ''} disabled={busy}
          onKind={value => { setKind(value); setOption(null); }} onSelect={setOption} />}

        {needsConfirmation && <label><input type="checkbox" checked={confirmOverBudget}
          onChange={e => setConfirmedKey(e.target.checked ? confirmationKey : '')} /> Tôi đồng ý học {projected} phút ngày này (mức đã chọn {budget} phút).</label>}
        {error && <p className="sp-error" role="alert">{error}</p>}
        {!mobile && addSummary}
        <footer>
          {mobile && addSummary}
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Hủy</Button>
          <Button type="submit" variant="primary" disabled={busy || (needsConfirmation && !confirmOverBudget) || (edit.action === 'move' && !date) || (choosesActivity && !option)}>
            {busy ? 'Đang lưu…' : label.confirm}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
