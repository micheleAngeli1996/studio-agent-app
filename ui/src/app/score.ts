// Partitura integrata della fase Orchestrazione: legge score/*.musicxml con il MIDI gemello,
// la mostra (OpenSheetMusicDisplay) e la fa ascoltare con un soundfont GM o su una porta MIDI; il cursore segue l'ascolto.
import { Component, ChangeDetectionStrategy, ElementRef, OnDestroy, OnInit, computed, effect, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { api, isDemo, SongFile } from './api';
import { MidiInfo, MidiNote, MidiPart, ScorePair, barRanges, clock, diffBars, midiNotes, pairScores, quartersToSec, readMidi, secToQuarters, stepAt } from './score-time';
import { ScoreEngine } from './score-audio';
import { CONTROL_PORT, MMC, Player, PortPlayer } from './score-ports';

export interface BbcsoPart { part: string; port: string; preset: string | null; articulations: Record<string, number>; missing: string[]; }

const LS = 'studio-agent.ui.score';

function binaryString(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
}

/** La partitura è aperta in una finestra separata (vale per tutta la finestra principale, anche cambiando fase). */
export const scoreAway = signal(false);
if (!isDemo) {
  void api.isScoreDetached().then((v) => scoreAway.set(v)).catch(() => {});
  api.onScoreEvent((t) => { if (t === 'docked') scoreAway.set(false); });
}
const lsGet = (k: string) => { try { return localStorage.getItem(LS + k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(LS + k, v); } catch { /* ignora */ } };

@Component({
  selector: 'app-score',
  imports: [FormsModule],
  templateUrl: './score.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:resize)': 'onResize()', '(document:fullscreenchange)': 'onFullscreen()', '(document:keydown.escape)': 'onEscape()' },
})
export class ScoreView implements OnDestroy, OnInit {
  song = input('');
  files = input<SongFile[]>([]);
  /** I file del brano sono cambiati (es. partitura importata): la pagina rilegge l'elenco dei brani. */
  changed = output<void>();
  /** true nella finestra separata della partitura */
  detached = input(false);
  readonly away = scoreAway;
  sheet = viewChild<ElementRef<HTMLDivElement>>('sheet');
  box = viewChild<ElementRef<HTMLElement>>('box');
  /** pannello nella pagina, espansa a tutta la finestra, schermo intero */
  view = signal<'panel' | 'expanded' | 'full'>('panel');
  private beforeFull: 'panel' | 'expanded' = 'panel';
  private winFull = false;

  readonly clock = clock;
  readonly rates = [0.5, 0.75, 1, 1.25];
  pairs = computed(() => pairScores(this.files()));
  sel = signal(lsGet('.sel') ?? '');
  current = computed<ScorePair | undefined>(() => this.pairs().find((p) => p.name === this.sel()) ?? this.pairs()[0]);
  private currentKey = computed(() => { const p = this.current(); return p ? [p.name, p.xml, p.mid, p.stamp].join('|') : ''; });

  open = signal(lsGet('.open') !== '0');
  height = signal(+(lsGet('.height') || 0) || 0);
  winH = signal(typeof window !== 'undefined' ? window.innerHeight : 900);
  /** Altezza effettiva: quella scelta, o quasi tutto lo spazio; lascia sempre posto al consulto e al messaggio. */
  effHeight = computed(() => { const max = Math.max(240, this.winH() - 420); return Math.max(240, Math.min(this.height() || max, max)); });

  msg = signal('');
  /** esito dell'importazione: resta visibile anche dopo il caricamento della partitura importata */
  notice = signal('');
  busy = signal('');
  playing = signal(false);
  pos = signal(0);
  dur = signal(0);
  measure = signal(0);
  measures = signal(0);
  /** Ripetizione di un tratto: dalla battuta loopA alla loopB comprese. */
  loopOn = signal(false);
  loopA = signal(1);
  loopB = signal(4);
  /** Sigle degli accordi sopra la partitura e controlli di condotta (quinte/ottave parallele). */
  harmOn = signal(lsGet('.harm') === '1');
  harmBars = signal<{ bar: number; chords: string[] }[]>([]);
  harmWarn = signal<{ bar: number; kind: string; parts: string[]; pairs: number; voices: string[]; notes: string }[]>([]);
  private harmKey = '';
  /** Battute con segnalazioni, una volta sola ciascuna, con il dettaglio nel suggerimento. */
  warnList = computed(() => {
    const m = new Map<number, string[]>();
    for (const w of this.harmWarn()) m.set(w.bar, [...(m.get(w.bar) ?? []), this.warnTitle(w)]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([bar, t]) => ({ bar, title: t.join('\n') }));
  });
  /** Confronto tra versioni: l'altra partitura e le battute in cui suonano diversamente. */
  compareWith = signal('');
  diffs = signal<number[]>([]);
  readonly barRanges = barRanges;
  /** Le altre partiture con MIDI, possibili termini di confronto (prima quelle con lo stesso nome di base, es. orchestra-v3). */
  comparable = computed(() => {
    const cur = this.current();
    if (!cur) return [];
    const base = (n: string) => n.replace(/[-_ ]?v?\d+$/i, '').toLowerCase();
    return this.pairs().filter((p) => p.name !== cur.name && p.mid && p.xml)
      .sort((a, b) => Number(base(b.name) === base(cur.name)) - Number(base(a.name) === base(cur.name)) || a.name.localeCompare(b.name));
  });
  private notesCache = new Map<string, MidiNote[]>();
  /** Stato da ripristinare dopo il cambio di versione (battuta, ascolto in corso, parti mute). */
  private restore: { bar: number; play: boolean; muted: string[] } | null = null;
  /** Registrazione in Cubase in corso (comandi MMC sulla porta «SA Control»). */
  recording = signal(false);
  private recTimer = 0;
  /** Anticipo d'invio verso Cubase/BBCSO e porte MIDI (ms), per allineare suono e cursore. */
  lead = signal(+(lsGet('.lead') || 0) || 0);
  rate = signal(+(lsGet('.rate') || 1) || 1);
  zoom = signal(+(lsGet('.zoom') || 0.75) || 0.75);
  parts = signal<MidiPart[]>([]);
  muted = signal<number[]>([]);
  outputs = signal<{ id: string; name: string }[]>([]);
  output = signal(lsGet('.output') ?? 'sf');
  bank = signal('');
  follow = signal(lsGet('.follow') !== '0');
  bbcso = signal<{ edition: string; parts: BbcsoPart[]; missing: string[] } | null>(null);

  private osmd: OpenSheetMusicDisplay | null = null;
  private info: MidiInfo | null = null;
  private mid: Uint8Array | null = null;
  private loadedMid = '';
  private player: Player | null = null;
  private userScroll = 0;
  private autoScroll = 0;
  private steps: number[] = [];
  private stepMeasures: number[] = [];
  /** Inizio di ogni battuta, in quarti dall'inizio (dalla partitura). */
  private barStarts: number[] = [];
  private cur = 0;
  private raf = 0;
  private token = 0;
  private midiAccess: MIDIAccess | null = null;

  constructor() {
    effect(() => {
      this.currentKey();                       // si ricarica solo se cambia il file (o lo rigenera l'agente)
      const o = this.open(), gone = !this.detached() && this.away();
      untracked(() => { if (o && !gone) void this.load(this.current()); });
    });
  }

  ngOnInit() { if (this.detached()) this.open.set(true); }

  ngOnDestroy() { this.stopLoop(); this.player?.pause(); }

  onResize() { this.winH.set(window.innerHeight); }
  /** Importa un MusicXML (es. da Dorico): diventa score/<nome>.json + MusicXML e MIDI riscritti da score.py. */
  async importScore() {
    this.halt();
    this.busy.set('Importo la partitura…');
    const r = await api.importScore(this.song());
    this.busy.set('');
    if (r.canceled) return;
    if (!r.ok) { this.msg.set(r.message ?? 'Importazione non riuscita.'); return; }
    if (r.name) this.select(r.name);
    if (!this.open()) this.toggle();
    const w = r.warnings ?? [];
    this.notice.set(`Importata «${r.name}»: ${r.parts?.length ?? 0} parti, ${r.bars ?? 0} battute. L'originale è in score/originali; l'agente orchestrazione può svilupparla da score/${r.name}.json.`
      + (w.length ? ' Attenzione: ' + w.join('; ') + '.' : ''));
    this.changed.emit();
  }

  /** Sposta la partitura in una finestra sua (da mettere sull'altro monitor o a schermo intero). */
  async detach() {
    this.halt();
    if (document.fullscreenElement) await document.exitFullscreen();
    this.view.set('panel');
    if (await api.detachScore(this.song())) scoreAway.set(true);
  }
  async dock() {
    if (this.detached()) { this.halt(); window.close(); return; }
    await api.dockScore();
    scoreAway.set(false);
  }

  toggle() {
    if (this.detached()) return;
    if (this.open() && this.view() !== 'panel') {          // chiudere dalla vista grande: si torna al pannello chiuso
      if (document.fullscreenElement) void document.exitFullscreen();
      this.view.set('panel'); this.beforeFull = 'panel';
    }
    this.open.update((v) => !v); lsSet('.open', this.open() ? '1' : '0');
  }
  select(name: string) { this.sel.set(name); lsSet('.sel', name); }

  // ---------- caricamento ----------
  private async load(p: ScorePair | undefined) {
    const my = ++this.token;
    this.halt();
    this.msg.set(''); this.parts.set([]); this.muted.set([]); this.loadedMid = ''; this.info = null; this.mid = null; this.dur.set(0); this.pos.set(0); this.measure.set(0);
    if (!p) { this.osmd?.clear(); return; }
    if (p.mid) {
      const bytes = await api.readFile(p.mid);
      if (my !== this.token) return;
      if (bytes) {
        try {
          this.mid = bytes; this.info = readMidi(bytes);
          this.parts.set(this.info.parts);
          this.dur.set(quartersToSec(this.info, this.info.endTick / this.info.tpq));
        } catch { this.msg.set('Il file MIDI non si legge: rigeneralo con tools/score.py.'); }
      }
    }
    if (!p.xml) { this.osmd?.clear(); this.msg.set(`C'è solo il MIDI di «${p.name}»: per vedere la partitura serve il MusicXML (tools/score.py lo scrive insieme al MIDI).`); return; }
    this.busy.set('Preparo la partitura…');
    try {
      const bytes = await api.readFile(p.xml);
      if (!bytes) throw new Error('file non leggibile');
      const osmd = await this.ensureOsmd();
      if (my !== this.token) return;
      // .mxl (MusicXML compresso, zip): OSMD lo apre se riceve i byte come stringa binaria
      const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
      await osmd.load(zip ? binaryString(bytes) : new TextDecoder().decode(bytes));
      if (my !== this.token) return;
      osmd.zoom = this.zoom();
      osmd.render();
      this.buildSteps();
      void this.afterLoad();
      if (!p.mid) this.msg.set(`Manca «${p.name}.mid»: la partitura si vede ma non si ascolta.`);
    } catch (e) {
      this.msg.set(`La partitura non si apre (${(e as Error).message}). Se viene da Dorico, esportala come MusicXML non compresso.`);
    } finally { if (my === this.token) this.busy.set(''); }
  }

  private async ensureOsmd(): Promise<OpenSheetMusicDisplay> {
    if (this.osmd) return this.osmd;
    const host = this.sheet()?.nativeElement;
    if (!host) throw new Error('vista non pronta');
    const mod: any = await import('opensheetmusicdisplay');
    const Osmd: typeof OpenSheetMusicDisplay = mod.OpenSheetMusicDisplay ?? mod.default?.OpenSheetMusicDisplay ?? mod.default;
    this.osmd = new Osmd(host, {
      autoResize: true, backend: 'svg', drawTitle: true, drawSubtitle: true, drawComposer: true, drawCredits: false,
      drawPartNames: true, drawPartAbbreviations: true, followCursor: false,
      cursorsOptions: [{ type: 0, color: '#d9480f', alpha: 0.45, follow: false }],
      onRender: () => this.afterRender(),
    });
    return this.osmd;
  }

  /** Posizioni (in quarti) di ogni passo del cursore e battuta corrispondente. */
  private buildSteps() {
    const c = this.osmd!.cursor;
    c.show(); c.reset();
    const steps: number[] = [], ms: number[] = [];
    let guard = 0;
    while (!c.Iterator.EndReached && guard++ < 50000) {
      steps.push(c.Iterator.currentTimeStamp.RealValue * 4);
      ms.push(c.Iterator.CurrentMeasureIndex + 1);
      c.Iterator.moveToNext();
    }
    this.steps = steps.length ? steps : [0];
    this.stepMeasures = ms.length ? ms : [1];
    this.measures.set(Math.max(0, ...ms));
    try { this.barStarts = this.osmd!.Sheet.SourceMeasures.map((m) => m.AbsoluteTimestamp.RealValue * 4); } catch { this.barStarts = []; }
    if (this.loopB() > this.measures()) { this.loopA.set(1); this.loopB.set(Math.min(4, this.measures() || 1)); }
    c.reset(); this.cur = 0;
    this.measure.set(this.stepMeasures[0]);
    if (!this.dur() && this.osmd) this.dur.set(0);
  }

  /** Dopo il caricamento: stato ripreso dal cambio di versione, battute diverse da evidenziare. */
  private async afterLoad() {
    const r = this.restore;
    this.restore = null;
    if (r) {
      this.muted.set(this.parts().filter((p) => r.muted.includes(p.name)).map((p) => p.channel));
      const q = this.barStarts[Math.min(r.bar, this.barStarts.length) - 1];
      if (q !== undefined && this.info) this.syncTo(quartersToSec(this.info, q));
      if (r.play) void this.togglePlay();
    }
    await this.computeDiff();
    await this.computeHarmony();
  }
  async toggleHarmony() {
    this.harmOn.update((v) => !v); lsSet('.harm', this.harmOn() ? '1' : '0');
    await this.computeHarmony();
  }
  private async computeHarmony() {
    const p = this.current();
    if (!this.harmOn() || !p?.json) { this.harmBars.set([]); this.harmWarn.set([]); this.harmKey = ''; this.drawHarmony(); return; }
    const key = p.json + '|' + p.jsonTime;
    if (key !== this.harmKey) {
      this.busy.set('Analizzo l\'armonia della partitura…');
      const r = await api.scoreHarmony(p.json);
      this.busy.set('');
      if (!r.ok) { this.msg.set(r.message ?? 'Analisi armonica non riuscita.'); this.harmBars.set([]); this.harmWarn.set([]); }
      else { this.harmBars.set(r.bars ?? []); this.harmWarn.set(r.warnings ?? []); this.harmKey = key; }
    }
    this.drawHarmony();
  }
  warnTitle(w: { kind: string; parts: string[]; pairs: number; voices: string[]; notes: string }) {
    return `${w.kind}: ${w.parts[0]} e ${w.parts[1]}, ${w.notes}` + (w.pairs > 1 ? ` (anche ${w.voices.join(', ')}, che raddoppiano le stesse voci)` : '');
  }
  /** Sigle sopra il primo pentagramma di ogni battuta, e un segno rosso sulle battute con quinte/ottave parallele. */
  private drawHarmony() {
    const box = this.sheet()?.nativeElement, osmd = this.osmd;
    if (!box) return;
    box.querySelectorAll('.chordmark, .warnmark').forEach((e) => e.remove());
    if (!osmd || !this.harmOn() || (!this.harmBars().length && !this.harmWarn().length)) return;
    const svg = box.querySelector('svg');
    if (!svg) return;
    const sr = svg.getBoundingClientRect(), br = box.getBoundingClientRect();
    const ox = sr.left - br.left + box.scrollLeft, oy = sr.top - br.top + box.scrollTop, u = 10 * osmd.zoom;
    const warnBars = new Map<number, string[]>();
    for (const w of this.harmWarn()) warnBars.set(w.bar, [...(warnBars.get(w.bar) ?? []), this.warnTitle(w)]);
    try {
      const list = osmd.GraphicSheet.MeasureList;
      const put = (cls: string, text: string, x: number, y: number, title = '') => {
        const d = document.createElement('div');
        d.className = cls; d.textContent = text; if (title) d.title = title;
        Object.assign(d.style, { left: `${ox + x * u}px`, top: `${oy + y * u}px` });
        box.appendChild(d);
      };
      for (const b of this.harmBars()) {
        const m = list[b.bar - 1]?.find((x) => !!x);
        if (!m || !b.chords.length) continue;
        const ps = m.PositionAndShape, x0 = ps.AbsolutePosition.x, y0 = ps.AbsolutePosition.y, w = ps.Size.width;
        b.chords.forEach((c, i) => put('chordmark', c, x0 + 0.6 + (w * i) / b.chords.length, y0 - 6.2));
      }
      for (const [bar, titles] of warnBars) {
        const m = list[bar - 1]?.find((x) => !!x);
        if (!m) continue;
        const ps = m.PositionAndShape;
        put('warnmark', '‖5', ps.AbsolutePosition.x + ps.Size.width - 2.2, ps.AbsolutePosition.y - 6.2, titles.join('\n'));
      }
    } catch { /* struttura interna di OSMD diversa: niente sigle */ }
  }
  private async notesOf(path: string, stamp?: string) {
    const key = path + '|' + (stamp ?? '');
    if (!this.notesCache.has(key)) {
      const b = await api.readFile(path);
      this.notesCache.set(key, b ? midiNotes(b) : []);
    }
    return this.notesCache.get(key)!;
  }
  private async computeDiff() {
    const cur = this.current(), other = this.pairs().find((p) => p.name === this.compareWith());
    if (!cur?.mid || !other?.mid || !this.barStarts.length || !this.info) { this.diffs.set([]); this.drawDiff(); return; }
    const [a, b] = await Promise.all([this.notesOf(cur.mid, cur.stamp), this.notesOf(other.mid, other.stamp)]);
    this.diffs.set(diffBars(a, b, this.barStarts, this.info.endTick / this.info.tpq));
    this.drawDiff();
  }
  setCompare(name: string) {
    this.compareWith.set(name);
    void this.computeDiff();
  }
  /** Passa all'altra versione restando alla stessa battuta (e continuando ad ascoltare, se stavi ascoltando). */
  swapVersion() {
    const other = this.compareWith(), cur = this.current()?.name;
    if (!other || !cur) return;
    this.restore = { bar: Math.max(1, this.measure()), play: this.playing(), muted: this.mutedNames() };
    this.compareWith.set(cur);
    this.select(other);
  }
  goBar(n: number) {
    const q = this.barStarts[n - 1];
    if (q !== undefined && this.info) { this.userScroll = 0; void this.seek(quartersToSec(this.info, q)); this.followCursor(true); }
  }
  /** Evidenzia sulla partitura le battute diverse dall'altra versione (riquadri sopra il disegno). */
  private drawDiff() {
    const box = this.sheet()?.nativeElement, osmd = this.osmd;
    if (!box) return;
    box.querySelectorAll('.diffmark').forEach((e) => e.remove());
    const set = new Set(this.diffs());
    if (!osmd || !set.size) return;
    const svg = box.querySelector('svg');
    if (!svg) return;
    const sr = svg.getBoundingClientRect(), br = box.getBoundingClientRect();
    const ox = sr.left - br.left + box.scrollLeft, oy = sr.top - br.top + box.scrollTop, u = 10 * osmd.zoom;
    try {
      osmd.GraphicSheet.MeasureList.forEach((staves, i) => {
        if (!set.has(i + 1)) return;
        const ms = staves.filter((m) => !!m);
        if (!ms.length) return;
        // una battuta può andare a capo su più sistemi: un riquadro per ogni gruppo con la stessa x
        const byX = new Map<number, typeof ms>();
        for (const m of ms) { const x = Math.round(m.PositionAndShape.AbsolutePosition.x * 10); byX.set(x, [...(byX.get(x) ?? []), m]); }
        for (const g of byX.values()) {
          const a = g[0].PositionAndShape, x = a.AbsolutePosition.x, w = a.Size.width;
          const top = Math.min(...g.map((m) => m.PositionAndShape.AbsolutePosition.y)) - 1;
          const bot = Math.max(...g.map((m) => m.PositionAndShape.AbsolutePosition.y + m.PositionAndShape.Size.height)) + 1;
          const d = document.createElement('div');
          d.className = 'diffmark';
          d.title = `Battuta ${i + 1}: diversa in «${this.compareWith()}»`;
          Object.assign(d.style, { left: `${ox + x * u}px`, top: `${oy + top * u}px`, width: `${w * u}px`, height: `${(bot - top) * u}px` });
          box.appendChild(d);
        }
      });
    } catch { /* struttura interna di OSMD diversa: niente evidenziazione */ }
  }

  private afterRender() {
    const c = this.osmd?.cursor;
    if (!c || !this.steps.length) return;
    // dopo un nuovo disegno (zoom, larghezza) rimette il cursore dove stava
    const k = this.cur; c.reset(); this.cur = 0; this.moveTo(k);
    this.drawDiff();
    this.drawHarmony();
  }

  // ---------- cursore ----------
  private moveTo(k: number, force = false) {
    const c = this.osmd?.cursor;
    if (!c) return;
    if (k < this.cur) { c.reset(); this.cur = 0; }
    const moved = k !== this.cur;
    while (this.cur < k && !c.Iterator.EndReached) { c.next(); this.cur++; }
    c.update();
    this.measure.set(this.stepMeasures[this.cur] ?? this.measure());
    if (moved || force) this.followCursor(force);
  }
  /** Porta in vista il cursore, ma non se hai appena fatto scorrere la partitura a mano (6 s) o se «segui» è spento. */
  private followCursor(force = false) {
    const box = this.sheet()?.nativeElement, el = this.osmd?.cursor?.cursorElement;
    if (!box || !el) return;
    if (!force && (!this.follow() || performance.now() - this.userScroll < 6000)) return;
    const top = el.offsetTop, h = el.offsetHeight || 60;
    if (top < box.scrollTop + 10 || top + h > box.scrollTop + box.clientHeight - 10) {
      this.autoScroll = performance.now();
      box.scrollTo({ top: Math.max(0, top - 24), behavior: this.playing() ? 'smooth' : 'auto' });
    }
  }
  /** Scorrimento della partitura: se non l'ha fatto il cursore, l'hai fatto tu. */
  onSheetScroll() { if (performance.now() - this.autoScroll > 900) this.userScroll = performance.now(); }
  onSheetWheel() { this.userScroll = performance.now(); }
  toggleFollow() {
    this.follow.update((v) => !v); lsSet('.follow', this.follow() ? '1' : '0');
    if (this.follow()) { this.userScroll = 0; this.followCursor(true); }
  }
  // ---------- tratto da ripetere ----------
  /** Inizio e fine (secondi) del tratto, o null se non si può calcolare. */
  private loopSecs(): [number, number] | null {
    if (!this.info || !this.barStarts.length) return null;
    const a = Math.max(1, Math.min(this.loopA(), this.loopB())), b = Math.max(this.loopA(), this.loopB());
    const qa = this.barStarts[a - 1], qb = b < this.barStarts.length ? this.barStarts[b] : this.info.endTick / this.info.tpq;
    if (qa === undefined || qb === undefined || qb <= qa) return null;
    return [quartersToSec(this.info, qa), Math.min(this.dur() || Infinity, quartersToSec(this.info, qb))];
  }
  toggleLoop() {
    if (!this.loopOn() && !this.loopChosen) {
      // finché non scegli le battute: dalla battuta in cui sei, per quattro battute (o quelle di prima se la comprendono)
      const m = Math.max(1, this.measure());
      if (m < this.loopA() || m > this.loopB()) { this.loopA.set(m); this.loopB.set(Math.min(this.measures() || m, m + 3)); }
    }
    this.loopOn.update((v) => !v);
    this.applyLoop();
    // fermo e fuori dal tratto: il cursore va all'inizio del tratto, così «play» parte da lì
    const r = this.loopOn() ? this.loopSecs() : null;
    if (r && !this.playing() && (this.pos() < r[0] - 0.05 || this.pos() >= r[1])) void this.seek(r[0]);
  }
  /** Battute del tratto scelte a mano: «ripeti» non le sposta più dove si trova il cursore. */
  private loopChosen = false;
  setLoopBar(which: 'a' | 'b', v: number) {
    this.loopChosen = true;
    const n = Math.max(1, Math.min(this.measures() || 1, Math.round(+v || 1)));
    (which === 'a' ? this.loopA : this.loopB).set(n);
    if (this.loopA() > this.loopB()) (which === 'a' ? this.loopB : this.loopA).set(n);
    this.applyLoop();
  }
  private applyLoop() {
    const r = this.loopOn() ? this.loopSecs() : null;
    this.player?.setLoopEnd?.(r ? r[1] : null);
    if (r && this.playing() && (this.pos() < r[0] - 0.05 || this.pos() >= r[1])) void this.seek(r[0]);
  }
  setLead(ms: number) {
    const v = Math.max(0, Math.min(500, Math.round(+ms || 0)));
    this.lead.set(v); lsSet('.lead', String(v));
    if (this.player instanceof PortPlayer) this.player.lead = v;
  }

  private syncTo(sec: number) {
    this.pos.set(sec);
    if (!this.info || !this.osmd) return;
    this.moveTo(stepAt(this.steps, secToQuarters(this.info, sec)));
  }

  /** Clic su una battuta: l'ascolto riparte da lì. */
  onSheetClick(ev: MouseEvent) {
    const osmd = this.osmd, box = this.sheet()?.nativeElement;
    if (!osmd || !box || !this.info) return;
    const svg = box.querySelector('svg');
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const unit = 10 * osmd.zoom;
    const x = (ev.clientX - r.left) / unit, y = (ev.clientY - r.top) / unit;
    try {
      // la battuta sotto il clic, o la più vicina in verticale nello stesso sistema (clic tra i pentagrammi)
      let best: { q: number; d: number } | null = null;
      for (const row of osmd.GraphicSheet.MeasureList) {
        for (const m of row) {
          if (!m) continue;
          const ps = m.PositionAndShape, a = ps.AbsolutePosition;
          if (x < a.x || x > a.x + ps.Size.width) continue;
          const d = y < a.y ? a.y - y : y > a.y + ps.Size.height ? y - a.y - ps.Size.height : 0;
          if (!best || d < best.d) best = { q: m.parentSourceMeasure.AbsoluteTimestamp.RealValue * 4, d };
        }
      }
      if (best && best.d < 12) {
        if (ev.shiftKey) {                                   // Maiusc+clic: il tratto da ripetere arriva fin qui
          const bar = this.barStarts.findIndex((q) => Math.abs(q - best!.q) < 1e-6) + 1;
          if (bar > 0) {
            if (!this.loopOn() || bar < this.loopA()) this.loopA.set(Math.min(bar, Math.max(1, this.measure())));
            this.loopB.set(Math.max(bar, this.loopA()));
            this.loopOn.set(true);
            this.applyLoop();
          }
          return;
        }
        void this.seek(quartersToSec(this.info, best.q), false);
      }
    } catch { /* struttura interna diversa: ignora il clic */ }
  }

  // ---------- ascolto ----------
  private async engine(): Promise<Player | null> {
    const p = this.current();
    if (!p) return null;
    if (this.output() === 'bbcso') return this.bbcsoPlayer(p);
    if (!this.mid || !p.mid) return null;
    let e: ScoreEngine;
    try {
      if (!this.bank()) this.busy.set('Carico il soundfont (la prima volta qualche secondo)…');
      e = await ScoreEngine.get();
      this.bank.set(e.bank);
    } catch (err) { this.busy.set(''); this.msg.set((err as Error).message); return null; }
    const key = 'sf|' + p.mid + '|' + p.stamp;
    if (this.loadedMid !== key) {
      this.busy.set('Preparo l\'ascolto…');
      const d = await e.load(this.mid, p.name + '.mid');
      if (d > 0) this.dur.set(d);
      this.loadedMid = key;
    }
    e.setRate(this.rate());
    e.setMuted(this.muted(), this.mutedNames());
    e.setOutput(await this.port());
    this.busy.set('');
    this.player = e;
    return e;
  }

  /** BBCSO in Cubase: MIDI con i key switch delle expression map (rigenerato se la partitura è più recente), una porta per strumento. */
  private async bbcsoPlayer(p: ScorePair): Promise<Player | null> {
    if (!p.json && !p.bbcso) { this.msg.set(`Per BBCSO serve la sorgente «${p.name}.json» di tools/score.py accanto alla partitura.`); return null; }
    let file = p.bbcso;
    const stale = !p.bbcso || (p.jsonTime ?? 0) > (p.bbcsoTime ?? 0);
    const key = 'bbcso|' + (p.json ?? p.bbcso) + '|' + p.jsonTime + '|' + p.bbcsoTime;
    if (this.loadedMid !== key || !this.player) {
      if (stale && p.json) {
        this.busy.set('Preparo il MIDI per BBCSO con le expression map…');
        const r = await api.scoreBbcso(p.json);
        if (!r.ok) { this.busy.set(''); this.msg.set(r.message ?? 'tools/bbcso.py non è riuscito.'); return null; }
        file = r.file;
        this.bbcso.set({ edition: r.edition ?? '', parts: r.parts ?? [], missing: [] });
      }
      const bytes = file ? await api.readFile(file) : null;
      if (!bytes) { this.busy.set(''); this.msg.set('Il MIDI per BBCSO non si legge.'); return null; }
      await this.refreshOutputs();
      if (!this.midiAccess) { this.busy.set(''); this.msg.set('MIDI non disponibile: il MIDI per BBCSO è pronto, ma non posso mandarlo alle porte.'); return null; }
      this.player?.pause();
      this.player = new PortPlayer(bytes, this.midiAccess);
      this.loadedMid = key;
    }
    const pp = this.player as PortPlayer;
    const missing = pp.resolve();
    const ports = [...new Set(pp.tracks.map((t) => t.port))];
    this.bbcso.update((b) => ({ edition: b?.edition ?? '', parts: b?.parts ?? pp.tracks.map((t) => ({ part: t.name, port: t.port, preset: null, articulations: {}, missing: [] })), missing }));
    this.busy.set('');
    if (missing.length === ports.length) {
      this.msg.set(`Nessuna porta BBCSO trovata (${missing.join(', ')}): crea le porte in loopMIDI e apri il progetto Cubase BBCSO (guida: docs/bbcso-cubase.md).`);
      return null;
    }
    this.msg.set(missing.length ? `Mancano le porte ${missing.join(', ')}: quelle parti non suonano.` : '');
    pp.setRate(this.rate());
    pp.setMuted(this.muted(), this.mutedNames());
    return pp;
  }
  artList(x: BbcsoPart) { return Object.entries(x.articulations).map(([k, v]) => `${k} ×${v}`).join(', ') || '—'; }
  private mutedNames() { return this.parts().filter((x) => this.muted().includes(x.channel)).map((x) => x.name); }

  async togglePlay() {
    this.notice.set('');
    if (this.playing()) { this.halt(); return; }
    const e = await this.engine();
    if (!e) return;
    if (e.duration > 0 && this.output() === 'bbcso') this.dur.set(Math.max(this.dur(), e.duration));
    if (this.pos() >= this.dur() - 0.05) this.pos.set(0);
    const lr = this.loopOn() ? this.loopSecs() : null;
    if (lr && (this.pos() < lr[0] - 0.05 || this.pos() >= lr[1] - 0.05)) this.pos.set(lr[0]);   // si parte dal tratto da ripetere
    e.setLoopEnd?.(lr ? lr[1] : null);
    if (e instanceof PortPlayer) e.lead = this.lead();
    this.userScroll = 0;
    e.time = this.pos();
    await e.play();
    this.playing.set(true);
    this.loop(e);
  }
  private loop(e: Player) {
    this.stopLoop();
    const t0 = performance.now();
    const tick = () => {
      // il sequencer gira nel worklet: subito dopo play() o un salto, tempo e stato arrivano con un attimo di ritardo
      const settling = performance.now() - t0 < 400;
      const t = e.time;
      const heard = Math.max(0, t - (e.latency ?? 0));                // il cursore segue ciò che si sente
      if (!settling) this.syncTo(heard);
      const lr = this.loopOn() ? this.loopSecs() : null;
      if (!settling && lr && !e.paused && t >= lr[1] - 0.03) {       // fine del tratto: si torna all'inizio
        e.time = lr[0];
        this.syncTo(lr[0]);
        this.loop(e);
        return;
      }
      if (!settling && (e.paused || t >= this.dur() - 0.03)) {   // fine del brano: lascia sfumare le code e torna all'inizio
        if (!e.paused) e.finish();
        this.playing.set(false); this.syncTo(0); return;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  private stopLoop() { cancelAnimationFrame(this.raf); this.raf = 0; }

  // ---------- registrazione in Cubase ----------
  private async controlPort(): Promise<MIDIOutput | null> {
    try {
      const acc = await navigator.requestMIDIAccess({ sysex: true });
      return [...acc.outputs.values()].find((o) => (o.name ?? '').trim().toLowerCase() === CONTROL_PORT.toLowerCase()) ?? null;
    } catch { return null; }
  }
  /** Cubase registra (MMC) mentre Studio Agent suona la partitura da capo sulle porte BBCSO: ogni traccia armata riceve la sua parte. */
  async recordInCubase() {
    if (this.recording()) { await this.stopRecording(); return; }
    if (this.output() !== 'bbcso') { this.msg.set('La registrazione in Cubase usa l\'uscita «BBC Symphony Orchestra · Cubase».'); return; }
    const ctl = await this.controlPort();
    if (!ctl) {
      this.msg.set(`Manca la porta loopMIDI «${CONTROL_PORT}»: creala in loopMIDI e in Cubase imposta Trasporto → Configurazione della sincronizzazione del progetto → Controllo macchina: MMC, ingresso «${CONTROL_PORT}» (guida: docs/bbcso-cubase.md).`);
      return;
    }
    this.halt();
    const e = await this.engine();
    if (!e) return;
    this.loopOn.set(false); this.applyLoop();
    this.syncTo(0);
    ctl.send(MMC.stop);
    ctl.send(MMC.locate(0), performance.now() + 50);
    ctl.send(MMC.record, performance.now() + 250);
    this.recording.set(true);
    this.notice.set('Cubase registra: tieni armate le tracce SA. La registrazione si ferma da sola alla fine (o con ●).');
    await new Promise((r) => setTimeout(r, 1500));            // Cubase parte: un attimo di margine prima della prima nota
    if (!this.recording()) return;
    await this.togglePlay();
    const tail = () => {                                       // a fine brano lascia sfumare le code, poi ferma Cubase
      if (!this.recording()) return;
      if (this.playing()) { this.recTimer = window.setTimeout(tail, 300); return; }
      this.recTimer = window.setTimeout(() => void this.stopRecording(true), 3000);
    };
    this.recTimer = window.setTimeout(tail, 1000);
  }
  async stopRecording(done = false) {
    clearTimeout(this.recTimer);
    this.halt();
    const ctl = await this.controlPort();
    ctl?.send(MMC.stop);
    this.recording.set(false);
    this.notice.set(done
      ? 'Registrazione in Cubase finita. Per gli stem: in Cubase File → Esporta → Mixdown audio, «Canali multipli» con le tracce SA; poi trascinali nella fase Mix.'
      : 'Registrazione in Cubase fermata.');
  }
  /** Pausa: il cursore resta dov'è. */
  halt() {
    this.stopLoop();
    if (this.recording() && this.playing()) { clearTimeout(this.recTimer); void this.controlPort().then((c) => c?.send(MMC.stop)); this.recording.set(false); }
    if (this.playing()) this.player?.pause();
    this.playing.set(false);
  }
  stop() { this.halt(); this.syncTo(0); }
  async seek(sec: number, scroll = true) {
    sec = Math.max(0, Math.min(sec, this.dur()));
    if (scroll) this.userScroll = 0;
    this.syncTo(sec);
    const e = this.player;
    if (this.playing() && e) { e.time = sec; this.loop(e); }
  }
  setRate(r: number) { this.rate.set(r); lsSet('.rate', String(r)); this.player?.setRate(r); }
  setZoom(d: number) {
    const z = Math.round(Math.max(0.4, Math.min(1.6, this.zoom() + d)) * 100) / 100;
    this.zoom.set(z); lsSet('.zoom', String(z));
    if (this.osmd) { this.osmd.zoom = z; this.osmd.render(); }
  }

  // ---------- parti ----------
  isMuted(ch: number) { return this.muted().includes(ch); }
  toggleMute(ch: number, ev?: MouseEvent) {
    const all = [...new Set(this.parts().map((p) => p.channel))];
    const soloed = !this.isMuted(ch) && this.muted().length === all.length - 1;
    if (ev?.altKey) this.muted.set(soloed ? [] : all.filter((c) => c !== ch));
    else this.muted.update((m) => (m.includes(ch) ? m.filter((c) => c !== ch) : [...m, ch]));
    this.player?.setMuted(this.muted(), this.mutedNames());
  }
  solo(ch: number) { this.toggleMute(ch, { altKey: true } as MouseEvent); }
  /** Almeno una parte silenziata: il pulsante propone «Attiva tutti»; con tutte in ascolto propone «Muta tutti». */
  allMuted = computed(() => this.parts().some((p) => this.muted().includes(p.channel)));
  /** Muta tutti / Attiva tutti: per ascoltare un solo strumento, muta tutti e riattiva quello che ti serve. */
  toggleAll() {
    this.muted.set(this.allMuted() ? [] : [...new Set(this.parts().map((p) => p.channel))]);
    this.player?.setMuted(this.muted(), this.mutedNames());
  }

  // ---------- uscita ----------
  async refreshOutputs() {
    try {
      this.midiAccess ??= await navigator.requestMIDIAccess({ sysex: false });
      this.outputs.set([...this.midiAccess.outputs.values()].map((o) => ({ id: o.id, name: o.name ?? o.id })));
    } catch { this.outputs.set([]); }
  }
  private async port(): Promise<MIDIOutput | null> {
    if (this.output() === 'sf' || this.output() === 'bbcso') return null;
    await this.refreshOutputs();
    const p = this.midiAccess?.outputs.get(this.output()) ?? null;
    if (!p) this.msg.set('La porta MIDI scelta non c\'è (loopMIDI è avviato?): suono con il soundfont interno.');
    return p;
  }
  async setOutput(id: string) {
    this.halt();
    this.output.set(id); lsSet('.output', id);
    this.player?.pause(); this.player = null; this.loadedMid = '';
    if (id === 'bbcso') this.msg.set('BBCSO: ogni strumento esce sulla sua porta loopMIDI («SA Violin I», «SA Flute»…) verso Cubase, con i key switch delle expression map.');
    else if (id !== 'sf') this.msg.set('Uscita MIDI: ogni parte esce sul suo canale. Komplete Kontrol suona un solo strumento: per l\'orchestra usa l\'uscita BBCSO.');
    else this.msg.set('');
  }
  async chooseSoundfont(reset = false) {
    if (isDemo) return;
    const ok = await api.pickSoundfont(reset);
    if (!ok) return;
    this.halt(); this.loadedMid = ''; this.bank.set(''); this.player = null;
    await ScoreEngine.reset();
    this.msg.set(reset ? 'Torno al soundfont incluso: si carica al prossimo ascolto.' : 'Soundfont scelto: si carica al prossimo ascolto.');
  }

  // ---------- altezza del pannello ----------
  startResize(e: PointerEvent) {
    const bar = e.currentTarget as HTMLElement;
    bar.setPointerCapture(e.pointerId);
    const y0 = e.clientY, h0 = this.effHeight();
    const max = Math.max(240, this.winH() - 420);
    const move = (ev: PointerEvent) => this.height.set(Math.round(Math.min(max, Math.max(240, h0 + ev.clientY - y0))));
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); lsSet('.height', String(this.height())); };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
  }
  resizeKey(e: KeyboardEvent) {
    const d = e.key === 'ArrowDown' ? 24 : e.key === 'ArrowUp' ? -24 : 0;
    if (!d) return;
    e.preventDefault();
    this.height.set(Math.max(240, Math.min(this.winH() - 420, this.effHeight() + d)));
    lsSet('.height', String(this.height()));
  }
  resetHeight() { this.height.set(0); lsSet('.height', '0'); }

  onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('select,input,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); void this.togglePlay(); }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); void this.toggleFull(); }
    else if ((e.key === 'e' || e.key === 'E') && !this.detached()) { e.preventDefault(); this.toggleExpand(); }
  }

  // ---------- partitura espansa / a schermo intero ----------
  toggleExpand() {
    if (this.view() === 'full') { void document.exitFullscreen(); this.beforeFull = 'panel'; return; }
    if (!this.open()) this.toggle();
    this.view.set(this.view() === 'panel' ? 'expanded' : 'panel');
    this.relayout();
  }
  async toggleFull() {
    if (document.fullscreenElement) { await document.exitFullscreen(); return; }
    if (this.winFull) {                                       // uscita dallo schermo intero della finestra
      this.winFull = false;
      await api.setFullScreen(false);
      this.view.set(this.detached() ? 'panel' : this.beforeFull);
      this.relayout();
      return;
    }
    const el = this.box()?.nativeElement;
    if (!el) return;
    if (!this.open()) this.toggle();
    this.beforeFull = this.view() === 'full' ? 'panel' : this.view() as 'panel' | 'expanded';
    if (this.detached()) {                                    // finestra separata: a schermo intero va la finestra
      this.winFull = await api.setFullScreen(true);
      this.view.set(this.winFull ? 'full' : 'panel');
      this.relayout();
      return;
    }
    try { await el.requestFullscreen({ navigationUI: 'hide' }); }
    catch {                                                   // riserva: finestra a schermo intero e partitura espansa
      this.winFull = await api.setFullScreen(true);
      this.view.set('expanded');
      this.relayout();
    }
  }
  onFullscreen() {
    const full = document.fullscreenElement === this.box()?.nativeElement;
    this.view.set(full ? 'full' : this.view() === 'full' ? this.beforeFull : this.view());
    this.relayout();
  }
  onEscape() {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    if (this.winFull) { void this.toggleFull(); return; }
    if (this.view() === 'expanded' && !this.detached()) { this.view.set('panel'); this.relayout(); }
  }
  /** Dopo un cambio di dimensioni ridisegna la partitura (l'impaginazione dipende dalla larghezza) e riporta in vista il cursore. */
  private relayout() {
    setTimeout(() => { if (this.osmd && this.steps.length) { this.osmd.render(); this.followCursor(true); } this.box()?.nativeElement.focus({ preventScroll: true }); }, 80);
  }
}
