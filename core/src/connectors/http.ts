/** Ein Fehler eines Anbieters, dessen Text die Person und der Agent sehen dürfen. */
export class ConnectorError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
  }
}

/** So lange wartet der Core höchstens auf einen Anbieter. */
const TIMEOUT_MS = 20_000;

export interface RequestOptions {
  method?: string;
  token?: string;
  headers?: Record<string, string>;
  /** Objekte gehen als JSON, Zeichenketten unverändert, `URLSearchParams` als Formular. */
  body?: unknown;
}

/** Eine Anfrage an einen Anbieter; die Antwort als Text, Fehler als `ConnectorError`. */
export async function request(url: string, options: RequestOptions = {}): Promise<string> {
  const { method = 'GET', token, body } = options;
  const headers: Record<string, string> = { ...options.headers };
  if (token) headers.authorization = `Bearer ${token}`;
  let payload: string | undefined;
  if (body instanceof URLSearchParams) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    payload = body.toString();
  } else if (typeof body === 'string') {
    payload = body;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: payload ?? null,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new ConnectorError(
      `Anbieter nicht erreichbar: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const text = await response.text();
  if (!response.ok) {
    throw new ConnectorError(
      `Anbieter antwortet ${String(response.status)}: ${text.slice(0, 300)}`,
      response.status,
    );
  }
  return text;
}

export async function requestJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const text = await request(url, options);
  return (text ? JSON.parse(text) : {}) as T;
}

/** Hängt Suchparameter an eine Adresse; leere Werte fallen weg. */
export function withQuery(url: string, query: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${url}?${search}` : url;
}
