import type { JarvObject } from '@jarvos/schema';
import { AddForm, ConfirmButton, ErrorNote, IconButton, InlineEdit } from '../components.js';
import { useI18n } from '../i18n.js';
import { useAction } from '../useAction.js';

/** Eine Liste mit allen Funktionen: abhaken, bearbeiten, ergänzen, aufräumen, umbenennen. */
export function ListCard({
  list,
  embedded = false,
}: {
  list: JarvObject<'list'>;
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const { id, data } = list;
  const done = data.items.filter((item) => item.done).length;
  const total = data.items.length;

  return (
    <section className={`card list-card${embedded ? ' embedded' : ''}`}>
      <header className="card-header">
        <h2>
          <InlineEdit
            value={data.title}
            label={t('lists.rename')}
            onSave={(title) => void run({ type: 'object.update', id, changes: { title } })}
          />
        </h2>
        <span className="muted">{t('lists.progress', { done, total })}</span>
      </header>
      {total > 0 && (
        <div
          className="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={t('lists.progress', { done, total })}
        >
          <span style={{ width: `${String((done / total) * 100)}%` }} />
        </div>
      )}
      {total === 0 ? (
        <p className="muted empty">{t('lists.items.empty')}</p>
      ) : (
        <ul className="items">
          {data.items.map((item) => (
            <li key={item.id} className={item.done ? 'done' : ''}>
              <input
                type="checkbox"
                checked={item.done}
                aria-label={item.text}
                onChange={() =>
                  void run({
                    type: 'list.item.update',
                    listId: id,
                    itemId: item.id,
                    changes: { done: !item.done },
                  })
                }
              />
              <InlineEdit
                value={item.text}
                label={t('lists.item.edit')}
                className="item-text"
                onSave={(text) =>
                  void run({
                    type: 'list.item.update',
                    listId: id,
                    itemId: item.id,
                    changes: { text },
                  })
                }
              />
              <IconButton
                icon="close"
                label={t('lists.item.delete')}
                className="reveal"
                onClick={() => void run({ type: 'list.item.remove', listId: id, itemId: item.id })}
              />
            </li>
          ))}
        </ul>
      )}
      <AddForm
        placeholder={t('lists.item.placeholder')}
        onSubmit={(text) => run({ type: 'list.item.add', listId: id, text })}
      />
      <footer className="card-footer">
        {done > 0 && (
          <button
            type="button"
            className="link-button"
            onClick={() => void run({ type: 'list.item.removeDone', listId: id })}
          >
            {t('lists.clear_done', { count: done })}
          </button>
        )}
        {embedded ? (
          <a className="link-button" href="#lists">
            {t('lists.open')}
          </a>
        ) : (
          <ConfirmButton
            label={t('lists.delete')}
            onConfirm={() => void run({ type: 'object.delete', id })}
          />
        )}
      </footer>
      <ErrorNote error={error} />
    </section>
  );
}
