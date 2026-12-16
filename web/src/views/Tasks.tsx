import { objectsOfKind } from '@jarvos/sdk';
import { AddForm, Card, DeleteButton, ErrorNote } from '../components.js';
import { useI18n } from '../i18n.js';
import { useJarvState } from '../jarv.js';
import { useAction } from '../useAction.js';

export function Tasks({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { run, error } = useAction();
  const tasks = objectsOfKind(objects, 'task').sort(
    (a, b) => Number(a.data.done) - Number(b.data.done),
  );
  const open = tasks.filter((task) => !task.data.done).length;

  return (
    <Card>
      <header className="card-header">
        <h2>{t('tasks.title')}</h2>
        <span className="muted">{t('tasks.open', { count: open })}</span>
      </header>
      <AddForm
        placeholder={t('tasks.add.placeholder')}
        onSubmit={(title) => run({ type: 'object.create', kind: 'task', data: { title } })}
      />
      <ErrorNote error={error} />
      {tasks.length === 0 ? (
        <p className="muted empty">{t('tasks.empty')}</p>
      ) : (
        <ul className="items">
          {tasks.map(({ id, data }) => (
            <li key={id} className={data.done ? 'done' : ''}>
              <label>
                <input
                  type="checkbox"
                  checked={data.done}
                  onChange={() =>
                    void run({ type: 'object.update', id, changes: { done: !data.done } })
                  }
                />
                <span>{data.title}</span>
              </label>
              {data.assignee === 'agent' && (
                <span className="chip">{t('tasks.assignee.agent', { name: creatureName })}</span>
              )}
              <DeleteButton
                label={t('tasks.delete')}
                onClick={() => void run({ type: 'object.delete', id })}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
