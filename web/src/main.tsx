import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { AuthScreen } from './auth.js';
import { I18nProvider } from './i18n.js';
import { JarvProvider, useJarvState } from './jarv.js';
import { ThemeProvider } from './theme.js';
import './styles.css';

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
          <Gate />
        </ThemeProvider>
      </I18nProvider>
    </JarvProvider>
  </StrictMode>,
);
