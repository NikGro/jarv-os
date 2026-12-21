import { spawn } from 'node:child_process';
import type { WebSocket } from 'ws';

/** One authenticated workspace channel per local stdio server. */
export function openMcp(ws: WebSocket, home: string) {
  const stop = () => {
    ws.terminate();
  };
  ws.once('message', (raw, binary) => {
    if (binary || !Buffer.isBuffer(raw) || !raw.length || raw.length > 4096 || raw.includes(0)) {
      stop();
      return;
    }
    const child = spawn('bash', ['-lc', raw.toString()], {
      cwd: home,
      detached: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: { HOME: home, PATH: process.env.PATH, LANG: 'C.UTF-8' },
    });
    let pending = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text: string) => {
      pending += text;
      if (pending.length > 1024 * 1024) {
        stop();
        return;
      }
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (ws.bufferedAmount > 1024 * 1024) {
          stop();
          return;
        }
        if (line.trim()) ws.send(line);
      }
    });
    child.on('error', stop);
    child.on('exit', stop);
    child.stdin.on('error', stop);
    ws.on('message', (message, isBinary) => {
      if (
        isBinary ||
        !Buffer.isBuffer(message) ||
        message.length > 1024 * 1024 ||
        message.includes(10) ||
        child.stdin.writableLength > 1024 * 1024
      ) {
        stop();
        return;
      }
      child.stdin.write(message.toString() + '\n');
    });
    ws.once('close', () => {
      if (child.pid)
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          /* Already stopped. */
        }
    });
  });
}
