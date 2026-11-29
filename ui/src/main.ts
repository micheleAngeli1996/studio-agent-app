import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// #score?song=… → finestra separata con la sola partitura (vedi score-window.ts)
if (location.hash.startsWith('#score')) {
  import('./app/score-window').then(({ ScoreWindow }) => bootstrapApplication(ScoreWindow, appConfig)).catch((err) => console.error(err));
} else {
  bootstrapApplication(App, appConfig).catch((err) => console.error(err));
}
