// Jarv-OS nutzt nur lokale Benachrichtigungen. Die Push-Berechtigung, die
// expo-notifications einträgt, lässt sich mit SideStore nicht signieren.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withoutPush(config) {
  return withEntitlementsPlist(config, (entitlements) => {
    delete entitlements.modResults['aps-environment'];
    return entitlements;
  });
};
