import { describe, expect, it } from 'vitest';
import { nextBirthday } from '@/profile/birthday';

const today = new Date('2026-12-17T10:00:00');

describe('nextBirthday', () => {
  it('zählt die Tage bis zum nächsten Geburtstag', () => {
    expect(nextBirthday('1990-12-24', today)).toEqual({ days: 7, age: 36 });
    expect(nextBirthday('1990-12-17', today)).toEqual({ days: 0, age: 36 });
    expect(nextBirthday('1990-01-02', today)).toEqual({ days: 16, age: 37 });
  });

  it('ignoriert ungültige Angaben und Tage in der Zukunft', () => {
    expect(nextBirthday('kein datum', today)).toBeNull();
    expect(nextBirthday('2030-01-01', today)).toBeNull();
  });
});
