import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/pixelFonts.css';
import './ui/styles.css';
import './ui/villagePanel.css';
import './ui/villageLog.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
