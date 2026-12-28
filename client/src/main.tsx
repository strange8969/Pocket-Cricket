import '@fontsource/bowlby-one/400.css';
import '@fontsource/kalam/700.css';
import '@fontsource-variable/anek-latin/wdth.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { game } from './game.ts';

game.start();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
