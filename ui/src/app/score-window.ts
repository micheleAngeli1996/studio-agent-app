// Finestra separata della partitura («disancorata»): solo la partitura del brano, da mettere sull'altro monitor
// o a schermo intero. I file si rileggono ogni pochi secondi, così le partiture rigenerate dall'agente compaiono da sole.
import { Component, ChangeDetectionStrategy, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { api, Song } from './api';
import { ScoreView } from './score';

@Component({
  selector: 'app-root',
  imports: [ScoreView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (song(); as s) { <app-score [song]="s.name" [files]="s.files" [detached]="true" (changed)="refresh()" /> }
    @else { <p class="dim" style="padding: 24px">{{ msg() }}</p> }`,
  host: { class: 'score-window', '(window:focus)': 'refresh()' },
})
export class ScoreWindow implements OnInit, OnDestroy {
  name = signal(new URLSearchParams(location.hash.split('?')[1] ?? '').get('song') ?? '');
  private songs = signal<Song[]>([]);
  song = computed(() => this.songs().find((s) => s.name === this.name()));
  msg = signal('Carico la partitura…');
  private timer = 0;
  private off: (() => void) | null = null;

  ngOnInit() {
    document.title = 'Partitura · ' + this.name();
    void this.refresh();
    this.timer = window.setInterval(() => void this.refresh(), 4000);
    this.off = api.onScoreEvent((t, song) => { if (t === 'song' && song) { this.name.set(song); document.title = 'Partitura · ' + song; void this.refresh(); } });
  }
  ngOnDestroy() { clearInterval(this.timer); this.off?.(); }

  async refresh() {
    try {
      const list = await api.listSongs();
      const old = this.songs().find((s) => s.name === this.name());
      const neu = list.find((s) => s.name === this.name());
      // aggiorna solo se cambiano i file: evita di ridisegnare la partitura ogni 4 secondi
      if (!old || !neu || JSON.stringify(old.files) !== JSON.stringify(neu.files)) this.songs.set(list);
      if (!neu) this.msg.set(`Il brano «${this.name()}» non c'è più nella cartella dei brani.`);
    } catch { this.msg.set('Non riesco a leggere i brani.'); }
  }
}
