import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Notebook, NotebookError } from './notebook.js';

function createNotebook(): Notebook {
  return new Notebook(join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'notizbuch'));
}

describe('Notebook', () => {
  it('legt Dateien samt Ordnern an und listet Ordner zuerst', () => {
    const notebook = createNotebook();
    notebook.write('index.md', '# Notizbuch');
    notebook.write('projekte/umzug/index.md', '# Umzug');
    expect(notebook.read('index.md')).toBe('# Notizbuch\n');
    expect(notebook.list()).toEqual([
      { path: 'projekte', type: 'folder' },
      { path: 'index.md', type: 'file' },
    ]);
    expect(notebook.list('', true)).toContainEqual({
      path: 'projekte/umzug/index.md',
      type: 'file',
    });
  });

  it('bleibt innerhalb des Notizbuchs und nimmt nur Markdown an', () => {
    const notebook = createNotebook();
    expect(() => {
      notebook.write('../ausbruch.md', 'x');
    }).toThrow(NotebookError);
    expect(() => notebook.read('/etc/passwd.md')).toThrow(NotebookError);
    expect(() => {
      notebook.write('skript.sh', 'x');
    }).toThrow(NotebookError);
    expect(() => {
      notebook.delete('');
    }).toThrow(NotebookError);
    expect(() => notebook.read('fehlt.md')).toThrow(NotebookError);
  });

  it('löscht Dateien und Ordner', () => {
    const notebook = createNotebook();
    notebook.write('recherchen/fahrrad/modelle.md', 'x');
    notebook.delete('recherchen/fahrrad');
    expect(notebook.list('recherchen')).toEqual([]);
  });

  it('sucht ohne Beachtung der Groß- und Kleinschreibung', () => {
    const notebook = createNotebook();
    notebook.write('ortskunde/home-assistant.md', '# Home Assistant\nLäuft auf dem NAS.');
    expect(notebook.search('nas')).toEqual([
      { path: 'ortskunde/home-assistant.md', line: 2, text: 'Läuft auf dem NAS.' },
    ]);
  });
});
