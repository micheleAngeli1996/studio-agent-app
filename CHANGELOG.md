# Changelog

## 0.6.9 — 2026-12-28

### Nuovo
- **Accesso a Claude scaduto**: quando Claude Code risponde che il login è scaduto («Failed to authenticate…»), sotto il messaggio compare **«Accedi di nuovo a Claude»**: apre un terminale con `claude auth login` (l'accesso si completa nel browser). Poi **«Ho fatto l'accesso: riprova»** rimanda la stessa richiesta. In questo caso l'app non tenta più di ripartire con una nuova conversazione.

## 0.6.8 — 2026-12-05

### Corretto
- **Ripeti**: se scegli prima le battute del tratto e poi accendi «ripeti», il tratto resta quello scelto (prima veniva spostato dove si trovava il cursore) e, a riproduzione ferma, il cursore va all'inizio del tratto, così «play» parte da lì.
- **Percussioni BBCSO**: con BBCSO Pro/Core le percussioni sono le articolazioni del patch «Percussion: Untuned Percussion»; ogni porta (rullante, piatti, cassa, piatti a due) riceve all'inizio il key switch del suo strumento (`tools/bbcso.py`, guida in `docs/bbcso-cubase.md`).

## 0.6.7 — 2026-12-05

### Nuovo
- **Ripeti un tratto**: «ripeti» con le battute di inizio e fine fa suonare in loop solo quel passaggio; Maiusc+clic su una battuta ne fa la fine del tratto.
- **Anticipo** (uscita MIDI/BBCSO): manda le note qualche millisecondo prima, per compensare la latenza di Cubase; il cursore tiene conto anche della latenza della scheda audio, così resta allineato a quello che si sente.
- **Cambi di tempo, metro e tonalità** a metà brano: le partiture di `score.py` li accettano (campo `changes`, con rit./accel.), l'import da Dorico li conserva e l'ascolto li segue (soundfont, MIDI e BBCSO).
- **Confronta con…**: due versioni della stessa partitura una accanto all'altra. Le battute che suonano diversamente sono segnate sulla partitura e in un elenco cliccabile; «⇄ A/B» passa all'altra versione restando sulla stessa battuta, con le stesse parti mute e senza fermare l'ascolto.
- **Registra in Cubase** (uscita BBCSO): con la porta loopMIDI «SA Control» come ingresso MMC di Cubase, l'app riavvolge, avvia la registrazione, suona il brano e la ferma: in Cubase restano le parti MIDI di tutti gli strumenti, pronte per l'export degli stem.
- **Percussioni BBCSO**: rullante, gran cassa, piatti, triangolo, tamburello, tam-tam e tamburo tenore escono ognuno sulla propria porta («SA Snare», «SA Cymbal», …) con le note giuste per gli strumenti BBCSO.
- **Sigle**: le sigle degli accordi sopra le battute e un segno sulle battute con quinte o ottave parallele tra parti reali (i raddoppi d'orchestra non contano), con il dettaglio di strumenti e note nel suggerimento (`tools/score_harmony.py`).

## 0.6.6 — 2026-12-05

### Nuovo
- **Muta tutti / Attiva tutti** nella partitura (fase Orchestrazione), in testa alle parti. Con tutte le parti in ascolto il pulsante dice «Muta tutti»; appena una parte è muta dice «Attiva tutti». Per sentire un solo strumento: «Muta tutti», poi un clic sullo strumento; per tornare all'orchestra completa, «Attiva tutti». Vale per soundfont, porta MIDI e BBCSO.

## 0.6.5 — 2026-11-29

### Corretto
- **Gli agenti non riuscivano a lanciare gli strumenti** (`score.py`, `arrange.py`…) quando il comando aveva una forma diversa da `python tools/x.py` (barre di Windows, `cd` davanti, output filtrato con `tail`): Claude Code chiedeva un permesso che nell'app non si può dare, e i file non venivano aggiornati. Ora quelle forme sono autorizzate; se un comando viene comunque rifiutato, sotto la risposta compare «Comandi che l'agente non ha potuto eseguire» con **Esegui ora**: l'app lo esegue lei (solo strumenti `tools/*.py` del progetto), mostra l'esito e aggiorna progressione, forma e file del brano.

## 0.6.4 — 2026-11-29

### Nuovo
- **Importa da Dorico**: nella partitura (fase Orchestrazione) il pulsante «Importa da Dorico…» apre un MusicXML esportato da Dorico (`.xml`, `.musicxml` o `.mxl`). Lo strumento `tools/xml2score.py` della cartella studio-agent lo trasforma nel formato di `score.py`: l'originale resta in `score/originali/`, la musica diventa `score/<nome>.json` (che l'agente orchestrazione può sviluppare) con MusicXML e MIDI riscritti, e quindi anche l'ascolto con BBCSO. Gli avvisi dicono cosa non è passato (levare, cambi di tempo o metro, gruppi irregolari, abbellimenti). Per tornare in Dorico: File > Importa > MusicXML come nuovo flusso del progetto originale.
- La partitura apre anche i MusicXML compressi (`.mxl`).

## 0.6.3 — 2026-11-29

### Nuovo
- **Partitura disancorata**: il pulsante con la freccia apre la partitura in una finestra separata, da spostare sull'altro monitor o mettere a schermo intero (F). Nella finestra principale resta una riga «È aperta in una finestra separata · Riporta qui»; chiudendo la finestra (o con il pulsante «Riporta») torna al suo posto. La finestra rilegge i file da sola, così le partiture rigenerate dall'agente compaiono senza fare nulla.

### Corretto
- **Schermo intero**: non partiva perché l'app concedeva alle pagine solo il permesso MIDI; ora concede anche lo schermo intero. Esc esce sempre, e se il sistema rifiuta lo schermo intero della partitura va a schermo intero la finestra.

## 0.6.2 — 2026-11-29

### Nuovo
- **Partitura espansa e a schermo intero**: due pulsanti nella barra della partitura. «Espandi» (tasto E) la porta a tutta la finestra dell'app; «Schermo intero» (tasto F) a tutto il monitor. Esc (o di nuovo F/E) torna al pannello. La partitura si reimpagina sulla nuova larghezza e il cursore resta in vista; ascolto, parti, uscita e zoom restano a portata di mano.

## 0.6.1 — 2026-11-27

### Nuovo
- **Ascolto con BBC Symphony Orchestra** nella partitura: uscita «BBC Symphony Orchestra · Cubase». Ogni strumento esce sulla sua porta loopMIDI («SA Violin I», «SA Flute»…) verso le tracce BBCSO di Cubase, con i key switch delle expression map BBCSO (quelle del playback template di Dorico per BBCSO Pro, Core o Discover) e la dinamica su CC1 per le note lunghe, sulla velocity per le brevi. Il MIDI apposito (`<nome>.bbcso.mid`) lo prepara da solo `tools/bbcso.py` al primo ascolto e quando la partitura cambia; una tabella mostra per ogni parte porta, preset BBCSO e articolazioni usate, e segnala le porte mancanti. Guida per Cubase: `docs/bbcso-cubase.md` nella cartella studio-agent.

### Corretto
- **Scorrimento della partitura durante l'ascolto**: ora puoi scorrere a mano; il cursore smette di riportare la pagina su di sé per qualche secondo e riprende al passo successivo. Il pulsante «segui» spegne del tutto lo scorrimento automatico.
- Le partiture già scritte con la vecchia versione di `score.py` (senza chiavi) vanno rigenerate: quelle del brano di prova sono già state rifatte.

## 0.6.0 — 2026-11-27

### Nuovo
- **Partitura integrata nella fase Orchestrazione**: un «Dorico minimo» per leggere e ascoltare. Il pannello «Partitura» apre i file di `score/` (il MusicXML e il MIDI con lo stesso nome, come li scrive `tools/score.py`), disegna la partitura su fondo carta e la fa ascoltare con un cursore che segue la musica e fa scorrere la pagina.
  - Trasporto: ascolto e pausa (anche con la barra spaziatrice), ritorno all'inizio, barra di posizione, battuta corrente, tempo 50–125%, zoom.
  - Clic su una battuta: l'ascolto riparte da lì.
  - Parti: clic per silenziarne una, doppio clic (o Alt+clic) per ascoltarla da sola.
  - Suono: soundfont General MIDI incluso (MuseScore General Lite) caricato al primo ascolto; «Soundfont…» per usarne uno tuo (.sf2/.sf3), oppure uscita su una porta MIDI (es. loopMIDI verso Cubase, un canale per parte).
  - Quando l'agente rigenera la partitura, il pannello la ricarica da solo.

### Corretto
- `tools/score.py` (cartella studio-agent): le parti non avevano la chiave d'inizio, quindi Dorico e i lettori MusicXML mettevano tutto in chiave di violino; ora violoncelli, contrabbassi, fagotti, tromboni, tuba e timpani escono in chiave di basso, le viole in chiave di contralto, tenore e chitarra in violino 8vb (con `"clef"` per forzarla).

## 0.5.4 — 2026-11-27

### Corretto
- **Uscita MIDI dimenticata**: se all'avvio dell'app loopMIDI non era ancora partito, la porta scelta veniva sostituita per sempre dal pianoforte interno. Ora la scelta resta memorizzata e la porta viene ripresa da sola appena ricompare.
- **Avvisi sull'ascolto via MIDI**: l'app controlla se loopMIDI e Komplete Kontrol sono aperti, lo segnala nella barra della progressione («⚠ uscita MIDI») e nella scheda Ascolto, con i pulsanti «Avvia loopMIDI» e «Apri Komplete Kontrol». Promemoria: Komplete Kontrol non ricarica da solo lo strumento.

## 0.5.3 — 2026-11-27

### Cambiato
- **Pannello della progressione ridisegnato**: non copre più la conversazione. In alto una barra compatta sempre visibile (sezione, ▶ ascolto, accordi cliccabili, BPM e uscita); aperta, mostra quattro schede (Accordi, Ascolto, Quattro voci ed esercizi, Forma e arrangiamento) con contenuto scorrevole. L'altezza si regola trascinando il divisore (o con le frecce, doppio clic per tornare a quella iniziale) e viene ricordata; la conversazione e il campo di scrittura restano sempre visibili.
- Un brano senza progressione principale apre direttamente la prima sezione scritta (es. Verse).

## 0.5.2 — 2026-11-27

### Corretto
- Il menu dei brani si chiude con Esc o con un clic fuori.
- «Forma e arrangiamento»: se il brano non ha ancora una forma salvata, propone tutte le sezioni nell'ordine in cui sono scritte (o la progressione principale).
- Allineamento della casella «Melodia di prova».

## 0.5.1 — 2026-11-27

### Corretto
- **Python giusto per strumenti e agenti**: su Windows il comando `python` può aprire un'installazione senza librerie (es. Python Install Manager 3.14). L'app ora cerca il Python che ha mido, numpy, scipy, music21, soundfile, pyloudnorm e pymupdf, lo usa per gli strumenti e lo mette in testa al PATH degli agenti; se nessuno le ha, mostra il comando `pip install` da eseguire. Versione di Python indicata nel menu dei brani.

## 0.5.0 — 2026-11-27

### Aggiunto
- **Forma e arrangiamento del brano** (Armonia → «Forma e arrangiamento»): ordine delle sezioni (Intro, Verse, Chorus…) salvato in SONG.md come `- Forma: ...`; Intro e Outro senza progressione si ricavano dalle sezioni vicine.
- **Pattern di accompagnamento per stile**: pop, ballata, rock, valzer (3/4), arpeggio, corale; tracce Piano, Electric Bass e Drums con intensità diversa per sezione, rullate e piatti ai cambi di sezione, pedale nelle ballate.
- **Melodia di prova** (Flute, Violin, Oboe…): note dell'accordo sui tempi forti, passaggi sui deboli; la stessa sezione ripetuta ha la stessa melodia.
- **«Ascolta il brano»** nell'app (con batteria sintetizzata nel pianoforte interno) e **«Crea il MIDI del brano»**: un solo MIDI con marker delle sezioni, tempo, metro e armatura, pronto per Cubase (`tools/arrange.py`).
- **Ascolto via MIDI**: canali separati (Piano 1, Electric Bass 2, melodia 3, Drums 10) oppure tutto su un canale; pedale di risonanza ai cambi di accordo; dinamica meno meccanica; «Prova suono», «Aggiorna porte» e scelta automatica della porta loopMIDI «Studio Agent».
- **Esercizi per livello**: triadi e rivolti, settime, modulazioni, alterazioni cromatiche; «Esporta per Dorico» scrive il basso numerato con le voci superiori vuote.
- **Correzione completa a quattro voci**: oltre a quinte e ottave, note estranee, terza o settima mancanti, raddoppi (sensibile, settima, terza), risoluzione di sensibile e settima, con il link alla pagina del De Ninno.
- **Analizza un MIDI**: da un file MIDI alla progressione e alla tonalità stimata (`tools/midi2chords.py`).
- **Confronto A/B nel pannello Misure**: con un'altra versione del mix o con un brano di riferimento; spettri in terzi d'ottava, tabella delle differenze, sintesi e «Chiedi al mixer cosa cambiare».
- **Test automatici** della logica musicale (`npm test`, eseguiti dalla CI).

### Corretto
- Modulazione enarmonica e 7ª diminuita negli esercizi: niente più sensibile al basso che salta.
- Python avviato dall'app in UTF-8 (nomi con lettere accentate nei risultati).

## 0.4.2 — 2026-11-15

### Corretto
- Aggiornamenti: «Riavvia ora» installa in modo silenzioso e riapre l'app, senza la finestra dell'installer da chiudere a mano.
- Il pulsante «Ascolta al pianoforte» / «Ferma» ha larghezza fissa: i controlli accanto non si spostano più durante l'ascolto.

## 0.4.1 — 2026-11-15

### Corretto
- Uscita MIDI: il permesso Web MIDI veniva negato su Windows (Chromium lo chiede come «midiSysex»), quindi le porte non comparivano nel menu «Suono».

## 0.4.0 — 2026-11-15

### Aggiunto
- **Uscita MIDI**: nella sezione Armonia il menu «Suono» manda la progressione a una porta MIDI invece che al pianoforte interno, per suonarla con Komplete Kontrol (The Grandeur, BBCSO Piano Pro) o con qualsiasi altro strumento. Indicazioni sulle porte della tastiera e della UR816.
- **Realizza a quattro voci**: disposizione automatica Soprano, Alto, Tenor, Bass secondo le regole del trattato (`tools/satb.py`), controllata con voice_check e salvata come MusicXML + MIDI in `score/` per Dorico; «Ascolta le voci».
- **Esercizi di basso dato**: basso generato da un modello armonico nella tonalità del brano, con gradi e pagina del De Ninno; controllo delle note estranee all'accordo e delle regole di condotta; «Mostra una soluzione».
- **Cadenze nella griglia**: perfetta, evitata, plagale, sospesa e cadenze perfette su gradi tonicizzati.
- **Punto di inserimento**: un clic su un accordo sceglie dove «Aggiungi» inserisce lo sviluppo armonico.
- **Sezioni del brano**: progressioni separate per Intro, Verse, Chorus, Bridge…, salvate in SONG.md come `- Progressione (Chorus): ...`; MIDI e partiture prendono il nome della sezione.

## 0.3.0 — 2026-11-15

### Aggiunto
- **Pianoforte nella sezione Armonia**: ascolto della progressione con un pianoforte sintetizzato (nessun campione da scaricare), condotta delle parti automatica (basso nell'ottava 2–3, voci superiori con il minimo movimento), modo Accordi o Arpeggio, ripetizione, tempo dai BPM del brano, evidenziazione dell'accordo che suona; clic su un accordo per sentirlo da solo.
- **Righe di accordi ascoltabili nelle risposte**: le progressioni che l'agente scrive tra backtick (`Dm7/F G7 Am`) hanno un pulsante ▶.
- **Sviluppi armonici**: nuova scheda «Sviluppi» nel pannello destro con modelli realizzati nella tonalità del brano (cadenza evitata, 6/4 cadenzale, cadenza frigia, terza piccarda, catene di dominanti secondarie, progressioni di settime, 7ª diminuita, ritardo 4-3, pedale, modulazioni per accordo comune, salto di tono, progressione modulante, modulazione enarmonica, mediante cromatiche, sesta napoletana, seste aumentate, sostituzione di tritono, backdoor, prestito modale), con gradi, cambi di tonalità, spiegazione della condotta delle parti e pagina del De Ninno. Pulsanti Ascolta, Aggiungi, Sostituisci, Chiedi all'agente; filtro per tecnica; «Chiedi sviluppi su misura all'agente».
- **Tipo di composizione** del brano (Brano, Ballata, Sinfonia / orchestrale, Colonna sonora, Corale / esercizio, Jazz), salvato nel brief di SONG.md e passato agli agenti: ordina i suggerimenti secondo quanto sono idiomatici.

## 0.2.0 – 2026-11-13
- Prima versione installabile su Windows (installer NSIS) con aggiornamento automatico dalle Releases di GitHub.
- La cartella `studio-agent` si sceglie al primo avvio e si cambia dal menu dei brani; impostazioni, consumi e limiti stanno nella cartella utente dell'app.
- Risposte degli agenti in tempo reale; limiti del piano (finestra di 5 ore e settimanale) in alto e nella pagina Consumi.
- Schermata Armonia: griglia degli accordi, esportazione MIDI, controllo a quattro voci, pannello Fonte con pagine dei manuali e lettore PDF integrato.
- File prodotti dagli agenti (partiture, MIDI, checklist) nel pannello Brano.

## 0.1.0 – 2026-11-13
- Prima versione: brani con memoria, catena di produzione, consulto con gli agenti, misure dei file audio, consumi.
