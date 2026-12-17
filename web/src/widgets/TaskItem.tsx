import type { JarvObject } from '@jarvos/schema';
import { useId, useState } from 'react';
import { ConfirmButton, ErrorNote, Segmented } from '../components.js';
import { daysFromToday, formatDue } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useAction } from '../useAction.js';

type Task = JarvObject<'task'>;
type TaskChanges = Partial<Task['data']>;

function dueTone(task: Task): string {
  if (!task.data.due || task.data.done) return '';
  const days = daysFromToday(task.data.due);
  if (days < 0) return ' overdue';
  if (days === 0) return ' today';
  return '';
}

function TaskDetails({
  task,
  creatureName,
  update,
  remove,
}: {
  task: Task;
  creatureName: string;
  update: (changes: TaskChanges) => void;
  remove: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  // Entwürfe sind `null`, solange nichts bearbeitet wird; dann gilt der aktuelle Stand,
  // auch wenn er gerade von einem anderen Gerät kommt.
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<string | null>(null);

  return (
    <div className="task-details">
      <label className="field">
        <span>{t('tasks.field.title')}</span>
        <input
          value={titleDraft ?? task.data.title}
          onChange={(e) => {
            setTitleDraft(e.target.value);
          }}
          onBlur={() => {
            const next = titleDraft?.trim();
            if (next && next !== task.data.title) update({ title: next });
            setTitleDraft(null);
          }}
        />
      </label>
      <div className="field-row">
        <label className="field" htmlFor={`${id}-due`}>
          <span>{t('tasks.field.due')}</span>
          <span className="date-field">
            <input
              id={`${id}-due`}
              type="date"
              value={task.data.due ?? ''}
              onChange={(e) => {
                update({ due: e.target.value || null });
              }}
            />
            {task.data.due && (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  update({ due: null });
                }}
              >
                {t('tasks.due.clear')}
              </button>
            )}
          </span>
        </label>
        <div className="field">
          <span>{t('tasks.field.assignee')}</span>
          <Segmented
            label={t('tasks.field.assignee')}
            value={task.data.assignee}
            options={[
              { value: 'user', label: t('tasks.assignee.user') },
              { value: 'agent', label: creatureName },
            ]}
            onChange={(assignee) => {
              update({ assignee });
            }}
          />
        </div>
      </div>
      <label className="field">
        <span>{t('tasks.field.notes')}</span>
        <textarea
          value={notesDraft ?? task.data.notes}
          rows={3}
          placeholder={t('tasks.notes.placeholder')}
          onChange={(e) => {
            setNotesDraft(e.target.value);
          }}
          onBlur={() => {
            if (notesDraft !== null && notesDraft !== task.data.notes)
              update({ notes: notesDraft });
            setNotesDraft(null);
          }}
        />
      </label>
      <div className="details-actions">
        <ConfirmButton label={t('tasks.delete')} showLabel onConfirm={remove} />
      </div>
    </div>
  );
}

/** Eine Aufgabe: abhaken, Fälligkeit sehen, aufklappen zum Bearbeiten. */
export function TaskItem({ task, creatureName }: { task: Task; creatureName: string }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const [open, setOpen] = useState(false);
  const { id, data } = task;
  const update = (changes: TaskChanges) => void run({ type: 'object.update', id, changes });

  return (
    <li className={`task-item${data.done ? ' done' : ''}${open ? ' open' : ''}`}>
      <div className="task-row">
        <input
          type="checkbox"
          checked={data.done}
          aria-label={data.title}
          onChange={() => {
            update({ done: !data.done });
          }}
        />
        <button
          type="button"
          className="task-title"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <span className="task-text">{data.title}</span>
          <span className="task-meta">
            {data.due && (
              <span className={`chip${dueTone(task)}`}>
                <Icon name="calendar" size={13} />
                {formatDue(data.due, locale)}
              </span>
            )}
            {data.assignee === 'agent' && (
              <span className="chip accent">
                {t('tasks.assignee.agent', { name: creatureName })}
              </span>
            )}
            {data.notes && (
              <span className="chip" title={t('tasks.field.notes')}>
                <Icon name="file" size={13} />
              </span>
            )}
          </span>
        </button>
        <Icon name="chevron" size={16} className="task-chevron" />
      </div>
      {open && (
        <TaskDetails
          task={task}
          creatureName={creatureName}
          update={update}
          remove={() => void run({ type: 'object.delete', id })}
        />
      )}
      <ErrorNote error={error} />
    </li>
  );
}
