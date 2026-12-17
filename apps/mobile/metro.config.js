// Expo erkennt das Monorepo selbst und löst die Pakete unter packages/ auf.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Die Workspace-Pakete importieren nach ESM-Art mit „./datei.js“, die Quelle
// ist aber TypeScript. Schlägt die Auflösung fehl, wird die Endung weggelassen.
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const next = resolve ?? context.resolveRequest;
  if (moduleName.startsWith('.') && moduleName.endsWith('.js')) {
    try {
      return next(context, moduleName, platform);
    } catch {
      return next(context, moduleName.slice(0, -3), platform);
    }
  }
  return next(context, moduleName, platform);
};

module.exports = config;
