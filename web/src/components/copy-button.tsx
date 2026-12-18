import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IconButton } from '@/components/icon-button';
import { useI18n } from '@/i18n';
import { copyText } from '@/lib/clipboard';

/** Kopiert Text in die Zwischenablage und bestätigt kurz mit einem Häkchen. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, 1500);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);
  return (
    <IconButton
      icon={copied ? Check : Copy}
      label={copied ? t('common.copied') : label}
      size="icon-sm"
      onClick={() => {
        void copyText(text).then(() => {
          setCopied(true);
        });
      }}
    />
  );
}
