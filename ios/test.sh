#!/bin/sh
# Prüft den Tunnel der App gegen den echten Core und Projekt-Server, zuhause und unterwegs.
# Braucht macOS mit Xcode und die gebaute Oberfläche (pnpm --filter ./web build).
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
export JARVOS_DATA_DIR="$work/data" JARVOS_HOST=127.0.0.1 JARVOS_PORT=8940
export JARVOS_RELAY_HOST=127.0.0.1 JARVOS_RELAY_PORT=8941 JARVOS_RELAY_URL=http://127.0.0.1:8941

swiftc -swift-version 5 -parse-as-library -o "$work/test" \
  ios/Sources/Pairing.swift ios/Sources/Session.swift ios/Sources/Link.swift \
  ios/Sources/NewsProgress.swift ios/Sources/Log.swift \
  ios/Sources/Tunnel.swift ios/Tests/TunnelTest.swift

(cd relay && exec node --import tsx src/main.ts) & relay=$!
(cd core && exec node --import tsx src/main.ts) & core=$!
trap 'kill $relay $core 2>/dev/null || true' EXIT
for _ in $(seq 30); do
  curl -fsS http://127.0.0.1:8940/health && break
  sleep 1
done
sleep 2

link() {
  (cd core && node --import tsx --input-type=module -e "
    import { encodeInvite } from '@jarvos/tunnel';
    import { loadDeviceKey } from './src/remote.js';
    const { publicKey } = loadDeviceKey('$work/data/geheim/geraet-schluessel');
    console.log(encodeInvite({ publicKey, local: $1, relay: $2 }));")
}
"$work/test" "$(link "'http://127.0.0.1:8940'" null)"
"$work/test" "$(link null "'$JARVOS_RELAY_URL'")"
# Zuhause nicht erreichbar: Der Projekt-Server springt ein.
"$work/test" "$(link "'http://127.0.0.1:9'" "'$JARVOS_RELAY_URL'")"

# Woran es liegt, sagt die App richtig: Der Projekt-Server fehlt, das Gerät hat einen neuen
# Schlüssel, oder das Gerät ist aus.
"$work/test" "$(link null "'http://127.0.0.1:9'")" server
stranger=$(cd core && node --import tsx --input-type=module -e "
  import { createDeviceKey, encodeInvite } from '@jarvos/tunnel';
  const { publicKey } = createDeviceKey();
  console.log(encodeInvite({ publicKey, local: 'http://127.0.0.1:8940', relay: null }));")
"$work/test" "$stranger" pairing
away=$(link null "'$JARVOS_RELAY_URL'")
kill $core
sleep 2
"$work/test" "$away" device
