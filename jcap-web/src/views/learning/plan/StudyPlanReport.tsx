import { Icon } from '../../../components/jcap';
import type { StudyWeek } from '../../../types/studyPlan';
import { activities, shortDate, weekdays } from './studyPlanPresentation';

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function StudyPlanReport({ week }: { week: StudyWeek }) {
  const report = week.summary;
  const completion = report.plannedMinutes > 0 ? Math.round(100 * report.completedMinutes / report.plannedMinutes) : 0;
  return (
    <div className="sp-report">
      <div className="sp-report-tiles lc-paper">
        <Metric icon="task_alt" name="Tiến độ tuần" value={`${completion}%`} description={`${report.completedTasks}/${report.plannedTasks} việc hoàn thành`} />
        <Metric icon="event_available" name="Ngày có luyện tập" value={String(report.activeDays)} description={`${report.skippedTasks} việc đã bỏ qua`} />
        <Metric icon="schedule" name="Thời lượng theo kế hoạch" value={`${report.completedMinutes} phút`} description={`Ước tính của các việc đã làm trên ${report.plannedMinutes} phút lên lịch`} />
      </div>

      <section className="sp-agenda" aria-labelledby="sp-completion-days">
        <header className="sp-section-header"><div><h2 id="sp-completion-days">Tiến độ theo ngày</h2><p>Trên mỗi cột là số việc đã hoàn thành theo ngày được lên lịch.</p></div></header>
        <div className="sp-week-bars">
          {week.days.map((day, index) => {
            const planned = day.tasks.filter(task => task.status !== 'skipped').length;
            const completed = day.tasks.filter(task => task.status === 'completed').length;
            return (
              <div className="sp-week-bar" key={day.date}
                aria-label={`${shortDate(day.date)}: ${completed} trên ${planned} việc hoàn thành`}>
                <span>{completed}/{planned}</span>
                <div aria-hidden="true"><span style={{ height: planned ? `${completed / planned * 100}%` : '0%' }} /></div>
                <strong>{weekdays[index]}</strong>
              </div>
            );
          })}
        </div>
      </section>

      <section className="sp-agenda" aria-labelledby="sp-skill-summary">
        <header className="sp-section-header">
          <div><h2 id="sp-skill-summary">Tiến độ theo hoạt động</h2><p>Điểm trung bình chỉ tính những lần có điểm đã lưu.</p></div>
        </header>
        {report.skills.length ? (
          <ul className="sp-skill-list">
            {report.skills.map(skill => {
              const activity = activities[skill.kind];
              const delta = skill.averageScore != null && skill.previousAverageScore != null
                ? Math.round((skill.averageScore - skill.previousAverageScore) * 10) / 10 : null;
              return (
                <li key={skill.kind}>
                  <Icon name={activity.icon} size={20} className="sp-heading-icon" />
                  <div>
                    <span>{activity.name}</span>
                    <progress max={skill.planned} value={skill.completed} aria-label={`Tiến độ ${activity.name}`} />
                  </div>
                  <div className="sp-skill-score">
                    <strong>{skill.completed}/{skill.planned}</strong>
                    {skill.averageScore != null && (
                      <small>
                        {number.format(skill.averageScore)}/100 · {skill.scoredAttempts} lượt chấm
                        {delta != null && <> · {delta > 0 ? '+' : ''}{number.format(delta)} điểm so với tuần trước</>}
                      </small>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="sp-empty-inline">Chưa có hoạt động lên lịch trong tuần này.</p>}
      </section>

      {report.nextFocusKind && (
        <aside className="sp-next-focus">
          <Icon name="target" size={26} />
          <div><h2>Nên dành thêm thời gian cho {activities[report.nextFocusKind].name}</h2>
            <p>Gợi ý dựa trên số việc còn lại trong tuần và điểm các lần đã luyện.</p></div>
        </aside>
      )}
    </div>
  );
}

function Metric({ icon, name, value, description }: { icon: string; name: string; value: string; description: string }) {
  return <div className="sp-metric">
    <Icon name={icon} size={22} />
    <span>{name}</span>
    <strong>{value}</strong>
    <small>{description}</small>
  </div>;
}
