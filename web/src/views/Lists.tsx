import type { JarvObject } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { AddForm, Card, DeleteButton, ErrorNote } from '../components.js';
import { useI18n } from '../i18n.js';
import { useJarvState } from '../jarv.js';
import { useAction } from '../useAction.js';

function ListCard({ list }: { list: JarvObject<'list'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const { id, data } = list;
  const done = data.items.filter((item) => item.done).length;

  return (
    <Card>
      <header className="card-header">
        <h2>{data.title}</h2>
        <span className="muted">{t('lists.progress', { done, total: data.items.length })}</span>
        <DeleteButton
          label={t('lists.delete')}
          onClick={() => void run({ type: 'object.delete', id })}
        />
      </header>
      <ul className="items">
        {data.items.map((item) => (
          <li key={item.id} className={item.done ? 'done' : ''}>
            <label>
              <input
                type="checkbox"
                checked={item.done}
                onChange={() =>
                  void run({
                    type: 'list.item.update',
                    listId: id,
                    itemId: item.id,
                    changes: { done: !item.done },
                  })
                }
              />
              <span>{item.text}</span>
            </label>
            <DeleteButton
              label={t('lists.item.delete')}
              onClick={() => void run({ type: 'list.item.remove', listId: id, itemId: item.id })}
            />
          </li>
        ))}
      </ul>
      <AddForm
        placeholder={t('lists.item.placeholder')}
        onSubmit={(text) => run({ type: 'list.item.add', listId: id, text })}
      />
      <ErrorNote error={error} />
    </Card>
  );
}

export function Lists() {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { run, error } = useAction();
  const lists = objectsOfKind(objects, 'list');

  return (
    <div className="stack">
      <Card>
        <header className="card-header">
          <h2>{t('lists.title')}</h2>
        </header>
        <AddForm
          placeholder={t('lists.add.placeholder')}
          onSubmit={(title) => run({ type: 'object.create', kind: 'list', data: { title } })}
        />
        <ErrorNote error={error} />
        {lists.length === 0 && <p className="muted empty">{t('lists.empty')}</p>}
      </Card>
      {lists.map((list) => (
        <ListCard key={list.id} list={list} />
      ))}
    </div>
  );
}
