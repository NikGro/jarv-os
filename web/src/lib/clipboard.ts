/**
 * Kopiert Text. Die Clipboard-API gibt es nur in sicheren Kontexten; im Heimnetz über http
 * hilft ein unsichtbares Textfeld.
 */
export async function copyText(text: string): Promise<void> {
  if (window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  // execCommand ist veraltet, aber der einzige Weg ohne sicheren Kontext.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  document.execCommand('copy');
  area.remove();
}
