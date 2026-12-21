import type { McpOAuth } from './mcp-oauth.js';
import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { JSONRPCMessageSchema } from '@modelcontextprotocol/sdk/types.js';
import type { Workspace } from './workspace.js';

export function endpoint(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    url.port ||
    !url.hostname.includes('.') ||
    isIP(url.hostname) ||
    url.hostname.startsWith('[')
  )
    throw new Error('Öffentliche HTTPS-Adresse ohne Zugangsdaten erforderlich.');
  return url;
}
// Validate the actual socket destination, including on reconnect. No second DNS lookup.
const dispatcher = new Agent({
  connect: {
    family: 4,
    lookup(host, _options, cb) {
      lookup(host, { family: 4 }, (err, ip) => {
        if (err || ipaddr.parse(ip).range() !== 'unicast') {
          cb(err ?? new Error('Keine öffentliche Adresse.'), '', 4);
          return;
        }
        cb(null, ip, 4);
      });
    },
  },
});
export function remote(address: string, token: string, authProvider?: McpOAuth) {
  const url = endpoint(address);
  return new StreamableHTTPClientTransport(url, {
    ...(authProvider ? { authProvider } : {}),
    requestInit: token ? { headers: { authorization: 'Bearer ' + token } } : {},
    fetch: (input, init) => {
      if (new URL(input).origin !== url.origin) throw new Error('Andere Herkunft.');
      const options = { ...init, dispatcher, redirect: 'error' as const };
      return fetch(input, options as unknown as RequestInit);
    },
  });
}
export function local(workspace: Workspace, command: string): Transport {
  let ws: ReturnType<Workspace['mcp']> | undefined;
  const transport: Transport = {
    start: () =>
      new Promise<void>((resolve, reject) => {
        const socket = workspace.mcp();
        ws = socket;
        socket.on('error', (error) => {
          reject(error);
          transport.onerror?.(error);
        });
        socket.on('close', () => {
          reject(new Error('Arbeitsplatz getrennt'));
          transport.onclose?.();
        });
        socket.on('open', () => {
          socket.send(command);
          resolve();
        });
        socket.on('message', (data) => {
          if (!Buffer.isBuffer(data)) {
            socket.terminate();
            return;
          }
          try {
            transport.onmessage?.(JSONRPCMessageSchema.parse(JSON.parse(data.toString())));
          } catch {
            socket.terminate();
          }
        });
      }),
    send: (message) =>
      new Promise<void>((resolve, reject) => {
        if (!ws) {
          reject(new Error('Arbeitsplatz getrennt'));
          return;
        }
        ws.send(JSON.stringify(message), (err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
    close: () => {
      ws?.terminate();
      return Promise.resolve();
    },
  };
  return transport;
}
