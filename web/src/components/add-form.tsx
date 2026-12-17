import { Plus } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';

/** Eingabezeile mit Absenden-Knopf, leert sich nach dem Absenden. */
export function AddForm({
  placeholder,
  onSubmit,
  disabled = false,
}: {
  placeholder: string;
  onSubmit: (text: string) => Promise<unknown>;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText('');
    void onSubmit(value);
  };
  return (
    <form className="flex items-center gap-2" onSubmit={submit}>
      <Input
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={disabled}
        className="rounded-full px-4"
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <Button
        type="submit"
        size="icon"
        className="rounded-full"
        aria-label={t('common.add')}
        title={t('common.add')}
        disabled={disabled || !text.trim()}
      >
        <Plus />
      </Button>
    </form>
  );
}
