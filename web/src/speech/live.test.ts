import { expect, it, vi } from 'vitest';
import { LiveTranscript } from './live';
const rate = 16000;
function deferred() {
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function audio(live: LiveTranscript, seconds: number, volume = 0.1) {
  for (let i = 0; i < Math.round(seconds * 20); i++)
    live.push(new Float32Array(rate / 20).fill(volume), rate, volume);
}
it('schickt nach einer Sprechpause nur noch den offenen Rest', async () => {
  const send = vi
    .fn<(pcm: Int16Array) => Promise<string>>()
    .mockResolvedValueOnce('Erster Satz.')
    .mockResolvedValueOnce('Zweiter Satz.');
  const preview = vi.fn();
  const live = new LiveTranscript(new AbortController().signal, send, preview);
  audio(live, 1.5);
  audio(live, 0.5, 0);
  await vi.waitFor(() => {
    expect(preview).toHaveBeenCalledWith('Erster Satz.');
  });
  audio(live, 1);
  expect(await live.finish()).toBe('Erster Satz. Zweiter Satz.');
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls.reduce((sum, [pcm]) => sum + pcm.length, 0)).toBe(3 * rate);
});
it('wartet bei Stopp auf dieselbe Auswertung und schickt Stille nicht erneut', async () => {
  const pending = deferred();
  const send = vi.fn(() => pending.promise);
  const live = new LiveTranscript(new AbortController().signal, send, vi.fn());
  audio(live, 1.2);
  audio(live, 1, 0);
  const result = live.finish();
  pending.resolve('Fertig');
  expect(await result).toBe('Fertig');
  expect(send).toHaveBeenCalledOnce();
});
it('ersetzt Zwischenstände bei durchgehendem Sprechen ohne parallele Aufträge', async () => {
  const pending = deferred();
  const send = vi
    .fn<(pcm: Int16Array) => Promise<string>>()
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue('Fertiger Satz');
  const preview = vi.fn();
  const live = new LiveTranscript(new AbortController().signal, send, preview);
  audio(live, 12);
  expect(send).toHaveBeenCalledOnce();
  pending.resolve('Vorläufig');
  await vi.waitFor(() => {
    expect(preview).toHaveBeenCalledWith('Vorläufig');
  });
  expect(await live.finish()).toBe('Fertiger Satz');
  expect(send.mock.calls[1]?.[0].length).toBe(12 * rate);
});
it('fällt nach einem Netzwerkfehler auf die vollständige Aufnahme zurück', async () => {
  const send = vi
    .fn<(pcm: Int16Array) => Promise<string>>()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue('Vollständig');
  const live = new LiveTranscript(new AbortController().signal, send, vi.fn());
  audio(live, 2);
  audio(live, 1, 0);
  audio(live, 1);
  expect(await live.finish()).toBe('Vollständig');
  expect(send.mock.calls[1]?.[0].length).toBe(4 * rate);
});
it('ignoriert verspätete Ergebnisse beim Verwerfen', async () => {
  const controller = new AbortController();
  const preview = vi.fn();
  const live = new LiveTranscript(controller.signal, () => Promise.resolve('Alt'), preview);
  audio(live, 4);
  controller.abort();
  await expect(live.finish()).rejects.toThrow();
  expect(preview).not.toHaveBeenCalled();
});

it('liefert bei einem fehlgeschlagenen Rest keinen unvollständigen Sendetext', async () => {
  const send = vi
    .fn<(pcm: Int16Array) => Promise<string>>()
    .mockResolvedValueOnce('Erster Teil')
    .mockRejectedValueOnce(new Error('Offline'));
  const live = new LiveTranscript(new AbortController().signal, send, vi.fn());
  audio(live, 1.5);
  audio(live, 0.5, 0);
  audio(live, 1);
  await expect(live.finish()).rejects.toThrow('Offline');
});
it('wertet die ganze Aufnahme aus, wenn der Rest leer erkannt wurde', async () => {
  const send = vi
    .fn<(pcm: Int16Array) => Promise<string>>()
    .mockResolvedValueOnce('Bitte senden')
    .mockResolvedValueOnce('')
    .mockResolvedValueOnce('Bitte senden Sie nichts.');
  const live = new LiveTranscript(new AbortController().signal, send, vi.fn());
  audio(live, 1.5);
  audio(live, 0.5, 0);
  audio(live, 1);
  expect(await live.finish()).toBe('Bitte senden Sie nichts.');
});
