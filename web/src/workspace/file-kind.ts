import {
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  type LucideIcon,
} from 'lucide-react';

const icons: readonly [LucideIcon, RegExp][] = [
  [FileImage, /\.(png|jpe?g|gif|webp|svg|heic|avif|bmp|tiff?)$/i],
  [FileSpreadsheet, /\.(csv|tsv|xlsx?|ods|numbers)$/i],
  [FileText, /\.(pdf|docx?|odt|txt|md|rtf|pages|epub)$/i],
  [FileArchive, /\.(zip|tar|t?gz|bz2|xz|7z|rar)$/i],
  [FileAudio, /\.(mp3|wav|ogg|m4a|flac|opus)$/i],
  [FileVideo, /\.(mp4|mov|mkv|webm|avi)$/i],
  [FileCode, /\.(m?[jt]sx?|cjs|py|sh|html?|css|json|ya?ml|toml|xml|sql|go|rs|c|cpp|java)$/i],
];

/** Das Symbol zur Endung einer Datei. */
export function fileIcon(name: string): LucideIcon {
  return icons.find(([, pattern]) => pattern.test(name))?.[0] ?? File;
}

const imageTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

/** Der Bildtyp einer Datei, die jeder Browser anzeigt; sonst `null`. */
export function imageType(name: string): string | null {
  return imageTypes[name.split('.').at(-1)?.toLowerCase() ?? ''] ?? null;
}
