import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/App';
import { AuthScreen } from '@/auth';
import { I18nProvider } from '@/i18n';
import { JarvProvider, useJarvState } from '@/jarv';
import { ThemeProvider } from '@/theme';
import { TooltipProvider } from '@/components/ui/tooltip';
import '@/index.css';

/** Ohne gültige Sitzung zeigt die Oberfläche nur die Anmeldung. */
function Gate() {
  const { status } = useJarvState();
  return status === 'unauthorized' ? <AuthScreen /> : <App />;
}

const root = document.getElementById('root');
if (!root) throw new Error('#root fehlt');

createRoot(root).render(
  <StrictMode>
    <JarvProvider>
      <I18nProvider>
        <ThemeProvider>
          <TooltipProvider delayDuration={400}>
            <Gate />
          </TooltipProvider>
        </ThemeProvider>
      </I18nProvider>
    </JarvProvider>
  </StrictMode>,
);
