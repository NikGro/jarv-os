import { describe, expect, it } from 'vitest';
import { parseUiBlocks, splitUiFences, uiBlocksToText } from './blocks.js';

describe('UI-Bausteine', () => {
  it('liest einen Baustein oder eine Liste und ergänzt Vorgaben', () => {
    expect(parseUiBlocks('{"type":"progress","label":"Upload","value":40}')).toEqual([
      { type: 'progress', label: 'Upload', value: 40 },
    ]);
    const blocks = parseUiBlocks(
      '[{"type":"callout","text":"Hinweis"},{"type":"card","title":"Wetter","blocks":[{"type":"badges","items":[{"label":"sonnig"}]}]}]',
    );
    expect(blocks).toMatchObject([
      { type: 'callout', tone: 'info' },
      { type: 'card', blocks: [{ type: 'badges', items: [{ label: 'sonnig', tone: 'neutral' }] }] },
    ]);
  });

  it('lehnt Unfertiges, Unbekanntes und unsichere Links ab', () => {
    expect(parseUiBlocks('{"type":"progress","label":')).toBeNull();
    expect(parseUiBlocks('{"type":"marquee","text":"x"}')).toBeNull();
    expect(
      parseUiBlocks('{"type":"links","items":[{"title":"x","url":"javascript:alert(1)"}]}'),
    ).toBeNull();
    // Karten enthalten keine Karten.
    expect(
      parseUiBlocks(
        '{"type":"card","blocks":[{"type":"card","blocks":[{"type":"callout","text":"x"}]}]}',
      ),
    ).toBeNull();
  });

  it('kennt Raster, Kacheln, Tabellen und Fakten samt Textfassung', () => {
    const [grid] =
      parseUiBlocks(
        JSON.stringify({
          type: 'grid',
          blocks: [
            { type: 'tiles', items: [{ title: 'Strom', value: '42 €', icon: 'bolt' }] },
            { type: 'table', columns: ['Tarif', 'Preis'], rows: [['Grün', '31 ct']] },
            { type: 'facts', items: [{ label: 'Zähler', value: '1234' }] },
          ],
        }),
      ) ?? [];
    expect(grid).toMatchObject({ type: 'grid', columns: 2 });
    expect(uiBlocksToText('```ui\n' + JSON.stringify(grid) + '\n```')).toBe(
      '- Strom: 42 €\nTarif | Preis\nGrün | 31 ct\nZähler: 1234',
    );
    expect(parseUiBlocks('{"type":"tiles","items":[{"title":"x","icon":"rakete"}]}')).toBeNull();
  });

  it('zerlegt Antworten an ui-Blöcken, auch mitten im Streamen', () => {
    expect(splitUiFences('Hallo\n```ui\n{}\n```\nTschüss\n```ui\n{"ty')).toEqual([
      { kind: 'markdown', text: 'Hallo' },
      { kind: 'ui', source: '{}', closed: true },
      { kind: 'markdown', text: 'Tschüss' },
      { kind: 'ui', source: '{"ty', closed: false },
    ]);
    // Andere Codeblöcke bleiben Markdown.
    expect(splitUiFences('```js\nx\n```')).toEqual([{ kind: 'markdown', text: '```js\nx\n```' }]);
  });

  it('macht aus Bausteinen im Text eine Textfassung und lässt Ungültiges stehen', () => {
    const text = [
      'Hier der Stand:',
      '```ui',
      '{"type":"stats","items":[{"label":"Strom","value":"312 kWh","hint":"Dezember"}]}',
      '```',
      '```ui',
      'kaputt',
      '```',
    ].join('\n');
    expect(uiBlocksToText(text)).toBe(
      'Hier der Stand:\nStrom: 312 kWh (Dezember)\n```ui\nkaputt\n```',
    );
  });
});
