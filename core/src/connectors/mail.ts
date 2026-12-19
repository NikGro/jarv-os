import type { Draft, MailSummary } from './types.js';

/** Macht aus HTML lesbaren Text, grob, aber ohne Abhängigkeit. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Ein Entwurf als Mail im Format RFC 822, Betreff nach RFC 2047 kodiert. */
export function rfc822({ to, subject, body }: Draft): string {
  const encoded = `=?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`;
  return [
    `To: ${to}`,
    `Subject: ${encoded}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
  ].join('\r\n');
}

/** Eine neue Mail als Zeile für den Ereignis-Wächter. */
export function mailLine(mail: MailSummary): string {
  return `New mail from ${mail.from}: "${mail.subject}" — ${mail.snippet.slice(0, 200)}`;
}
