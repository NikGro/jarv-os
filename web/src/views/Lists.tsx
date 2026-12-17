import { objectsOfKind } from '@jarvos/sdk';
import { AddForm, ErrorNote } from '../components.js';
import { useI18n } from '../i18n.js';
import { useJarvState } from '../jarv.js';
import { useAction } from '../useAction.js';
import { ListCard } from '../widgets/ListCard.js';

export function Lists() {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { run, error } = useAction();
  // Neueste zuerst; nach Anlage statt Änderung, damit beim Abhaken nichts springt.
  const lists = objectsOfKind(objects, 'list').reverse();

  return (
    <div className="page wide">
      <header className="view-header">
        <h1>{t('lists.title')}</h1>
        <span className="muted">{t('lists.count', { count: lists.length })}</span>
      </header>
      <AddForm
        placeholder={t('lists.add.placeholder')}
        onSubmit={(title) => run({ type: 'object.create', kind: 'list', data: { title } })}
      />
      <ErrorNote error={error} />
      {lists.length === 0 ? (
        <p className="muted empty-state">{t('lists.empty')}</p>
      ) : (
        <div className="list-grid">
          {lists.map((list) => (
            <ListCard key={list.id} list={list} />
          ))}
        </div>
      )}
    </div>
  );
}
