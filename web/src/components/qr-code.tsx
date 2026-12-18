import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { qrPath } from '@/pairing/qr';

/** Ein QR-Code als SVG, schwarz auf weiß, damit ihn jede Kamera liest. */
export function QrCode({
  text,
  label,
  className,
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const { size, path } = useMemo(() => qrPath(text), [text]);
  return (
    <svg
      className={cn('size-48 shrink-0 rounded-xl border bg-white p-2', className)}
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      role="img"
    >
      <title>{label}</title>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
