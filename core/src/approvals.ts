import {
  APPROVAL_TIMEOUT_MS,
  type ApprovalGrant,
  type ApprovalRisk,
  type ApprovalScope,
  type ApprovalState,
  type JarvObject,
} from '@jarvos/schema';
import type { Knowledge } from './knowledge.js';
import { findSettings, type Settings } from './settings.js';
import type { Store } from './store.js';
import { fromWallClock, wallClock } from './time.js';

type DangerousRisk = Exclude<ApprovalRisk, 'command' | 'mcp'>;
type Settled = Exclude<ApprovalState, 'pending'>;

/** Erkennungsmuster für gefährliche Befehle, je Gefahr. */
const patterns: { risk: DangerousRisk; pattern: RegExp }[] = [
  { risk: 'delete', pattern: /\brm\b[^|;&\n]*\s(-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)\b/ },
  { risk: 'delete', pattern: /\bfind\b[^|;&\n]*\s(-delete|-exec\s+rm)\b/ },
  { risk: 'delete', pattern: /\bshred\b/ },
  {
    risk: 'disk',
    pattern:
      /\b(mkfs(\.\w+)?|wipefs|fdisk|parted)\b|\bdd\b[^|;&\n]*\bof=|>\s*\/dev\/(sd|nvme|vd|hd)/,
  },
  {
    risk: 'permissions',
    pattern: /\bsudo\b|\b(chmod|chown)\s+(-[a-zA-Z]*R|--recursive)\b|\bchmod\s+[0-7]?777\b/,
  },
  {
    risk: 'remote_script',
    pattern: /\b(curl|wget)\b[^;&\n]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|\b(ba)?sh\s+<\(\s*(curl|wget)\b/,
  },
  {
    risk: 'git_history',
    pattern:
      /\bgit\s+(push\b[^|;&\n]*\s(-f|--force)\b|reset\s+--hard\b|clean\s+-[a-zA-Z]*f|branch\s+-D\b)/,
  },
  {
    risk: 'processes',
    pattern: /\b(shutdown|reboot|halt|poweroff|killall|pkill)\b|\bkill\s+-9\s+-1\b|:\(\)\s*\{/,
  },
  {
    risk: 'containers',
    pattern: /\bdocker\s+(rm|rmi|system\s+prune|(volume|container|image)\s+(rm|prune))\b/,
  },
  {
    risk: 'database',
    pattern: /\b(drop\s+(table|database|schema)|truncate\s+table)\b|\bdelete\s+from\s+\w+\s*(;|$)/i,
  },
  { risk: 'scheduler', pattern: /\bcrontab\s+-r\b/ },
];

/** Wobei ein Befehl gefährlich ist; `null` für einen gewöhnlichen Befehl. */
export function riskOf(command: string): DangerousRisk | null {
  return patterns.find(({ pattern }) => pattern.test(command))?.risk ?? null;
}

/** Eine Sitzung endet, wenn im Gespräch so lange kein Befehl mehr kam. */
export const SESSION_IDLE_MS = 60 * 60_000;

export interface ApprovalRequest {
  command: string;
  /** Gefahr, die der Aufrufer schon kennt, etwa bei einem MCP-Werkzeug. */
  risk?: ApprovalRisk | undefined;
  conversationId: string;
  /** Hängt die Rückfrage als Widget an die laufende Antwort. */
  attach: (id: string) => void;
  /** Bricht das Warten ab, etwa wenn die Antwort gestoppt wird. */
  signal?: AbortSignal | undefined;
}

export type ApprovalVerdict = { ok: true } | { ok: false; state: 'denied' | 'expired' };

export interface ApprovalsOptions {
  decisions?: () => { owner: string; knowledge: Knowledge } | null;
  store: Store;
  timeZone: () => string;
  now?: () => Date;
}

/**
 * Freigaben für Befehle des Agenten. Je nach Modus fragt er vor gefährlichen oder vor
 * allen Befehlen nach; die Person erlaubt einmal, für diese Sitzung, für heute oder für
 * immer, oder lehnt ab. Ohne Antwort gilt ein Befehl nach einer Weile als abgelehnt.
 */
export class Approvals {
  readonly #store: Store;
  readonly #timeZone: () => string;
  readonly #now: () => Date;
  /** Freigaben je Gespräch für die laufende Sitzung. */
  readonly #sessions = new Map<string, { risks: Set<ApprovalRisk>; lastUsed: number }>();
  readonly #waiting = new Map<string, (state: Settled) => void>();

  readonly #decisions: ApprovalsOptions['decisions'];
  constructor({ store, timeZone, decisions, now = () => new Date() }: ApprovalsOptions) {
    this.#decisions = decisions;
    this.#store = store;
    this.#timeZone = timeZone;
    this.#now = now;
    // Was vor einem Neustart offen war, hat keinen wartenden Befehl mehr.
    for (const approval of this.#approvals()) {
      if (approval.data.state === 'pending') this.#settle(approval.id, 'expired', null);
    }
  }

  migrate() {
    const target = this.#decisions?.();
    const settings = this.#settings();
    if (!target || !settings.data.approvals.grants.length) return;
    for (const grant of settings.data.approvals.grants)
      if (!grant.until || Date.parse(grant.until) > this.#now().getTime())
        target.knowledge.grant(target.owner, grant);
    this.#store.dispatch(
      {
        type: 'object.update',
        id: settings.id,
        changes: { approvals: { ...settings.data.approvals, grants: [] } },
      },
      'system',
    );
  }
  /** Prüft einen Befehl; fragt nach und wartet, wenn er eine Freigabe braucht. */
  async check({
    command,
    conversationId,
    attach,
    signal,
    risk: known,
  }: ApprovalRequest): Promise<ApprovalVerdict> {
    const { mode, grants } = this.#settings().data.approvals;
    if (signal?.aborted) return { ok: false, state: 'expired' };
    if (mode === 'open') return { ok: true };
    const risk = known ?? riskOf(command) ?? (mode === 'strict' ? 'command' : null);
    if (!risk) return { ok: true };
    if (this.#granted(risk, conversationId, grants)) return { ok: true };

    const id = this.#store.dispatch(
      {
        type: 'object.create',
        kind: 'approval',
        data: { conversationId, command, risk },
      },
      'agent',
    ).id;
    const waiting = this.#wait(id, signal);
    attach(id);
    const state = await waiting;
    return state === 'approved' ? { ok: true } : { ok: false, state };
  }

  /** Die Entscheidung der Person: eine Reichweite der Freigabe oder `deny`. */
  decide(id: string, decision: ApprovalScope | 'deny'): void {
    const approval = this.#store.get(id) as JarvObject<'approval'> | undefined;
    if (approval?.kind !== 'approval' || approval.data.state !== 'pending') return;
    if (decision === 'deny') {
      this.#settle(id, 'denied', null);
      return;
    }
    const { risk, conversationId } = approval.data;
    if (decision === 'session') this.#session(conversationId).risks.add(risk);
    if (decision === 'day' || decision === 'always') {
      this.#grant({ risk, until: decision === 'day' ? this.#endOfDay() : null });
    }
    this.#settle(id, 'approved', decision);
  }

  #wait(id: string, signal: AbortSignal | undefined): Promise<Settled> {
    return new Promise((resolve) => {
      const expire = () => {
        this.#settle(id, 'expired', null);
      };
      const timer = setTimeout(expire, APPROVAL_TIMEOUT_MS);
      signal?.addEventListener('abort', expire);
      this.#waiting.set(id, (state) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', expire);
        this.#waiting.delete(id);
        resolve(state);
      });
    });
  }

  #settle(id: string, state: Settled, scope: ApprovalScope | null): void {
    if (this.#store.get(id)) {
      this.#store.dispatch({ type: 'object.update', id, changes: { state, scope } }, 'system');
    }
    this.#waiting.get(id)?.(state);
  }

  #granted(risk: ApprovalRisk, conversationId: string, grants: ApprovalGrant[]): boolean {
    const now = this.#now().getTime();
    const session = this.#session(conversationId);
    const fresh = now - session.lastUsed < SESSION_IDLE_MS;
    session.lastUsed = now;
    if (!fresh) session.risks.clear();
    if (session.risks.has(risk)) return true;
    const target = this.#decisions?.();
    if (this.#decisions)
      return !!target?.knowledge.decisions(target.owner, now).some((d) => d.grant === risk);
    return grants.some((g) => g.risk === risk && (g.until === null || Date.parse(g.until) > now));
  }

  #session(conversationId: string) {
    let session = this.#sessions.get(conversationId);
    if (!session) {
      session = { risks: new Set(), lastUsed: this.#now().getTime() };
      this.#sessions.set(conversationId, session);
    }
    return session;
  }

  /** Legt eine Freigabe ab und räumt abgelaufene und überholte weg. */
  #grant(grant: ApprovalGrant): void {
    if (this.#decisions) {
      const target = this.#decisions();
      if (target) target.knowledge.grant(target.owner, grant);
      return;
    }
    const settings = this.#settings();
    const now = this.#now().getTime();
    const kept = settings.data.approvals.grants.filter(
      (g) => g.risk !== grant.risk && (g.until === null || Date.parse(g.until) > now),
    );
    this.#store.dispatch(
      {
        type: 'object.update',
        id: settings.id,
        changes: { approvals: { ...settings.data.approvals, grants: [...kept, grant] } },
      },
      'system',
    );
  }

  /** Mitternacht am Ende des heutigen Tages in der Zeitzone von Jarv-OS. */
  #endOfDay(): string {
    const timeZone = this.#timeZone();
    const { year, month, day } = wallClock(this.#now(), timeZone);
    return fromWallClock(year, month, day + 1, 0, 0, timeZone).toISOString();
  }

  #settings(): Settings {
    const settings = findSettings(this.#store);
    if (!settings) throw new Error('Einstellungen fehlen');
    return settings;
  }

  #approvals(): JarvObject<'approval'>[] {
    return this.#store.byKind('approval');
  }
}
