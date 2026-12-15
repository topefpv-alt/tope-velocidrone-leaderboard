import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import '@fontsource/chakra-petch/500.css';
import '@fontsource/chakra-petch/700.css';
import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './styles.css';
import App from './App.jsx';

// GitHub Pages can't send anti-framing headers, so refuse to run inside another site's frame
// (stops "clickjacking": a hidden copy of the admin page under a fake button).
let framed = false;
try { framed = window.top !== window.self; } catch { framed = true; }

if (framed) {
  document.getElementById('root').textContent = 'Open the Failsafe Racing League site directly.';
  try { window.top.location.href = window.location.href; } catch { /* the other site blocks it */ }
} else {
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <HashRouter>
        <App />
      </HashRouter>
    </React.StrictMode>,
  );
}
