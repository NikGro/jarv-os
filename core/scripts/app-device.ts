/**
 * Ein eingerichtetes Jarv-OS für den Test der App (ios/start.sh, ios/use.sh): `setup` legt Konto und Gespräch
 * an, `link` nennt den Kopplungs-Link, `run` startet den Core und schreibt alle paar Sekunden als Jarv.
 */
import { join } from 'node:path';
import { Access } from '../src/access.js';
import { loadDeviceKey } from '../src/remote.js';
import { Store } from '../src/store.js';
import { encodeInvite } from '@jarvos/tunnel';

const dir = process.env.JARVOS_DATA_DIR;
if (!dir) throw new Error('JARVOS_DATA_DIR fehlt');
const secrets = join(dir, 'geheim');

function say(store: Store, conversationId: string, role: 'user' | 'agent', text: string): void {
  store.dispatch(
    { type: 'object.create', kind: 'message', data: { conversationId, role, text } },
    role,
  );
}

switch (process.argv[2]) {
  case 'setup': {
    const access = new Access(secrets);
    await access.setup('anna', 'richtig-geheim', { kind: 'browser', name: 'Test' });
    access.finishOnboarding();
    const store = new Store(join(dir, 'jarvos.db'));
    const { id } = store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { kind: 'main' } },
      'system',
    );
    for (let day = 1; day <= 8; day++) {
      say(store, id, 'user', `Was steht am ${String(day)}. an?`);
      say(store, id, 'agent', 'Vormittags der Zahnarzt, danach hast du frei. Abends kommt Besuch.');
    }
    break;
  }
  case 'link': {
    const { publicKey } = loadDeviceKey(join(secrets, 'geraet-schluessel'));
    console.log(encodeInvite({ publicKey, local: 'http://127.0.0.1:8940', relay: null }));
    break;
  }
  case 'run': {
    await import('../src/main.js');
    const store = new Store(join(dir, 'jarvos.db'));
    setInterval(() => {
      const main = store.byKind('conversation').find(({ data }) => data.kind === 'main');
      if (main) say(store, main.id, 'agent', 'Der Besuch hat **abgesagt**.');
    }, 4000);
  }
}
