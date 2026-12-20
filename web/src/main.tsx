import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/App';
import { AuthScreen, LegacyInstallation } from '@/auth';
import { DeviceScreen, isDeviceScreen } from '@/device/DeviceScreen';
import { I18nProvider } from '@/i18n';
import { JarvProvider, useJarvState, useRemote } from '@/jarv';
import { Onboarding } from '@/onboarding/Onboarding';
import { ThemeProvider } from '@/theme';
import { TooltipProvider } from '@/components/ui/tooltip';
import '@/index.css';

/**
 * Ohne gültige Sitzung zeigt die Oberfläche nur die Anmeldung, danach einmal je Person
 * das Onboarding. Solange die erste Verbindung steht, bleibt der Bildschirm leer, damit
 * nichts aufblitzt.
 */
function Gate() {
  const { status } = useJarvState();
  const { data: people, error } = useRemote('people.list', {}, 'access');
  if (status === 'unauthorized') return <AuthScreen />;
  const person = people?.find((p) => p.current);
  if (people && people.length > 1)
    return <LegacyInstallation canReset={person?.role === 'admin'} />;
  if (people && person && !person.onboarded) return <Onboarding person={person} people={people} />;
  if (!people && !error && status !== 'offline') return null;
  return <App />;
}

// Safari übergeht user-scalable=no; das Zoomen mit zwei Fingern endet deshalb hier.
const stopZoom = (event: Event) => {
  event.preventDefault();
};
for (const gesture of ['gesturestart', 'gesturechange']) {
  document.addEventListener(gesture, stopZoom, { passive: false });
}

const root = document.getElementById('root');
if (!root) throw new Error('#root fehlt');

createRoot(root).render(
  <StrictMode>
    <JarvProvider>
      <I18nProvider>
        <ThemeProvider>
          <TooltipProvider delayDuration={400}>
            {/* Der Bildschirm am Gerät braucht keine Anmeldung. */}
            {isDeviceScreen(location.hash) ? <DeviceScreen /> : <Gate />}
          </TooltipProvider>
        </ThemeProvider>
      </I18nProvider>
    </JarvProvider>
  </StrictMode>,
);
