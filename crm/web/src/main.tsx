import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { CRMProvider } from './state/CRMContext';
import './styles.css';

createRoot(document.getElementById('crm-root')!).render(
  <StrictMode>
    <BrowserRouter basename="/crm">
      <CRMProvider>
        <App />
      </CRMProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/crm/sw.js', { scope: '/crm/' });
  });
}
