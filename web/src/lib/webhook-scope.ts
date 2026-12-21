/** Classify the address itself. No DNS, probing or disclosure of webhook secrets. */
export function webhookScope(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    /^127\.\d+\.\d+\.\d+$/.test(host)
  )
    return 'loopback';
  if (host.startsWith('['))
    return /^\[(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(host) ? 'local' : 'unknown';
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.home.arpa')) return 'local';
  const octets = host.split('.').map(Number);
  if (octets.length === 4 && octets.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)) {
    const [a, b = 0] = octets;
    if (
      a === 10 ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    )
      return 'local';
  }
  return 'unknown';
}
