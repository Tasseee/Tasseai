import React from 'react';
import { createRoot } from 'react-dom/client';
import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import App from './App.jsx';
import './styles.css';

// Force Monaco to use the locally installed package; do not load its default CDN assets.
loader.config({ monaco });

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
