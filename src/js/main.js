import { App } from './ui/app.js';

const start = () => { window.pounce = new App(); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
