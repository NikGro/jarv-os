import { describe, expect, it } from 'vitest';
import { formatSize, joinPath, parentOf, parseWorkspaceParam } from '@/workspace/paths';

describe('Arbeitsplatz in der Oberfläche', () => {
  it('liest Reiter, Ordner und Datei aus dem Unterpfad', () => {
    expect(parseWorkspaceParam(null)).toEqual({ tab: 'files', folder: '', file: null, skills: '' });
    expect(parseWorkspaceParam('terminal')).toEqual({
      tab: 'terminal',
      folder: '',
      file: null,
      skills: '',
    });
    expect(parseWorkspaceParam('desktop')).toEqual({
      tab: 'desktop',
      folder: '',
      file: null,
      skills: '',
    });
    expect(parseWorkspaceParam('watchers')).toEqual({
      tab: 'watchers',
      folder: '',
      file: null,
      skills: '',
    });
    expect(parseWorkspaceParam('skills/tools/catalog')).toEqual({
      tab: 'skills',
      folder: '',
      file: null,
      skills: 'tools/catalog',
    });
    expect(parseWorkspaceParam('files/a/b')).toEqual({
      tab: 'files',
      folder: 'a/b',
      file: null,
      skills: '',
    });
    expect(parseWorkspaceParam('file/a/b.txt')).toEqual({
      tab: 'files',
      folder: '',
      file: 'a/b.txt',
      skills: '',
    });
  });

  it('baut Pfade relativ zum Zuhause', () => {
    expect(joinPath('', ' notizen ')).toBe('notizen');
    expect(joinPath('a/b', '/c.txt')).toBe('a/b/c.txt');
    expect(parentOf('a/b/c.txt')).toBe('a/b');
    expect(parentOf('c.txt')).toBe('');
  });

  it('zeigt Dateigrößen lesbar', () => {
    expect(formatSize(36, 'de')).toBe('36 B');
    expect(formatSize(1536, 'de')).toBe('1,5 KB');
    expect(formatSize(25 * 1024 * 1024, 'en')).toBe('25 MB');
  });
});
