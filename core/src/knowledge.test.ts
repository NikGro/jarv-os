import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Knowledge, LimitError } from './knowledge.js';

function createKnowledge(): Knowledge {
  return new Knowledge(join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'wissen'));
}

describe('Knowledge', () => {
  it('legt Charakter mit Standardtext und leeren Nutzer an', () => {
    const knowledge = createKnowledge();
    expect(knowledge.read('character')).not.toBe('');
    expect(knowledge.read('user')).toBe('');
  });

  it('speichert Inhalte und meldet die Auslastung', () => {
    const knowledge = createKnowledge();
    knowledge.write('user', '  Vegetarier.  ');
    expect(knowledge.read('user')).toBe('Vegetarier.');
    expect(knowledge.usage('user')).toEqual({ used: 11, limit: 3000 });
  });

  it('lehnt Inhalte über dem Limit ab, statt sie zu kürzen', () => {
    const knowledge = createKnowledge();
    knowledge.write('user', 'alt');
    expect(() => {
      knowledge.write('user', 'x'.repeat(3001));
    }).toThrow(LimitError);
    expect(knowledge.read('user')).toBe('alt');
  });
});
