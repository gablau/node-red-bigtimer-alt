# @gablau/bigtimer-alt

Nodo timer per Node-RED: orari di accensione e spegnimento, giorni della settimana, mesi, giorni speciali, alba e tramonto, comandi manuali.

È una riscrittura del nodo `bigtimer` di Peter Scargill ([node-red-contrib-bigtimer](https://tech.scargill.net/big-timer/)), partita dalla versione `2.8.6-gablau.2` (2.8.6 + `weekdays_override` + OFF su `stop`/`quiet`). Il nodo compare come **Big Timer Alt** (tipo `bigtimer-alt`) e può stare installato accanto all'originale. Salva gli stessi campi in `flows.json`, accetta gli stessi comandi e ha le stesse tre uscite: per passare un nodo esistente al nuovo basta cambiargli il tipo.

## Installazione

Il pacchetto non è su npm. Dalla cartella utente di Node-RED:

```bash
npm install /percorso/della/cartella/del/repo
```

Poi riavvia Node-RED. Il nodo compare nella palette come **Big Timer Alt**, sotto `advanced-input`. Servono Node-RED 3 o successivo e Node.js 18 o successivo.

Cinque flussi di esempio sono in Importa → Esempi → `@gablau/bigtimer-alt`:

| Esempio | Cosa mostra |
|---|---|
| 1 - Basic schedule | un orario fisso e le tre uscite |
| 2 - Manual commands | `on`, `off`, `toggle`, `manual`, `auto`, `stop`, `sync`, `timer`, `away` |
| 3 - Schedule from messages | orari e giorni impostati con messaggi, col comando unico e con i tre override |
| 4 - Sunset to sunrise | tramonto e alba con offset, `geo_override` |
| 5 - Special days | giorni lavorativi con date aggiunte ed escluse |

## Uscite

| Uscita | Quando | Contenuto |
|---|---|---|
| 1, comando | a ogni cambio di stato e dopo ogni comando; ogni minuto con "Repeat"; all'avvio con "Send the current state at startup" | `payload`: messaggio ON o OFF. Un messaggio vuoto non viene inviato. Inoltre `topic`, `value` (0, 1 o 2 per il secondo periodo), `state` (`auto`, `on`, `off`) |
| 2, stato | ogni minuto | `payload` 1 o 0, `topic` `status`, `state` (`ON Auto`, `OFF Manual`...), `time` (tempo al prossimo cambio), `start`, `end`, orari di sole e luna in minuti da mezzanotte, override in uso |
| 3, testo | a ogni cambio di stato e dopo ogni comando | `payload`: testo ON o OFF, per un log o una sintesi vocale |

In un giorno senza programma non esce nulla, a meno che il nodo sia in `manual`.

## Comandi

Si inviano come testo in `msg.payload`, in maiuscolo o minuscolo. Tranne `quiet` e `away`, ogni comando fa anche riemettere lo stato attuale.

### Accendere e spegnere a mano

| Comando | Effetto |
|---|---|
| `on` oppure `1` | accende subito. È temporaneo: finisce al prossimo cambio del programma o allo scadere del Timeout |
| `off` oppure `0` | spegne subito, temporaneo allo stesso modo |
| `toggle` | inverte lo stato attuale, temporaneo allo stesso modo |
| `manual` | ignora il programma e lascia l'uscita com'è, fino ad `auto` |
| `manual on`, `manual off` | come `manual`, ma imposta anche lo stato |
| `auto` oppure `default` | torna al programma. Annulla `on`, `off`, `manual`, `stop`, `quiet` e `timer`; gli override di orari e giorni restano |
| `stop` | spegne subito e resta spento fino ad `auto`. Niente più testi sull'uscita 3 |
| `quiet` | il programma continua, ma senza testi sull'uscita 3 e senza ripetizioni, fino ad `auto` |
| `sync` | riemette lo stato attuale e basta |

### A tempo

| Comando | Effetto |
|---|---|
| `timer 30` | acceso per 30 secondi, poi torna al programma |
| `timer 10 m` | acceso per 10 minuti |
| `timer 0` | annulla il timer |
| `timeoff 30`, `timeoff 10 m` | spento per 30 secondi o 10 minuti |
| `away 10`, `away 2 hrs`, `away 3 days` | finché dura, al posto del messaggio ON esce il messaggio OFF. Vedi la nota sotto |

### Cambiare il programma

Valgono finché Node-RED resta acceso: dopo un riavvio o un deploy il nodo torna alla sua configurazione.

| Comando | Effetto |
|---|---|
| `on_override 6:50` | sostituisce l'ora di accensione del primo periodo. Accetta anche i minuti da mezzanotte (`410`), `6 50` e `dawn`, `dusk`, `solarnoon`, `sunrise`, `sunset`, `night`, `nightend`, `moonrise`, `moonset` |
| `off_override 7:10` | lo stesso per lo spegnimento. I minuti possono superare 59: `6:70` vale 7:10, `23:70` vale 00:10 |
| `on_override`, `off_override` | senza valore: torna l'ora configurata |
| `on_offset_override 15`, `off_offset_override -10` | sostituisce l'offset del primo periodo, in minuti. Senza valore torna quello configurato |
| `weekdays_override mon wed fri` | sostituisce i giorni della settimana (`sun mon tue wed thu fri sat`) |
| `weekdays_override ` (con lo spazio finale) | nessun giorno: non parte mai |
| `weekdays_override` (senza spazio) | tornano i giorni configurati |
| `geo_override 9.19 45.46` | longitudine e latitudine per gli orari di sole e luna. Senza valori tornano quelle configurate |

I comandi di questa tabella arrivati insieme sono applicati come un cambio solo, 0,1 secondi dopo l'ultimo.

### Tutto in un messaggio

```js
msg.payload = { command: "schedule", on: "6:50", off: "7:10", days: ["mon", "wed", "fri"] }
```

- `on` e `off` accettano gli stessi valori di `on_override`.
- `days` è un elenco o una stringa (`"mon wed fri"`). Un elenco vuoto significa nessun giorno.
- Una chiave assente non cambia quell'impostazione; `null` toglie l'override e fa tornare il valore configurato.
- Se un valore non è valido il comando è rifiutato per intero, con un errore nel debug.

### Stranezze ereditate dall'originale

- **`away` conta male:** `away 10` dura circa 5 minuti; con `hrs` o `days` dura circa tanti minuti quanto il numero indicato (`away 2 hrs`: 2 minuti). Inoltre non invia nulla da solo: cambia solo il messaggio che esce al cambio successivo, o ogni minuto con "Repeat".
- Ogni messaggio in ingresso, anche non riconosciuto, fa ricalcolare lo stato e conta come un minuto per il Timeout e come un passo per un `timer` in corso.
- Con Timeout a 1 minuto i comandi `on` e `off` si annullano subito.
- Il primo controllo avviene 2 secondi dopo l'avvio e poi ogni 60 secondi: l'accensione può arrivare fino a 59 secondi dopo l'orario.
- `manual` senza `on`/`off` blocca lo stato che c'era, quindi dato durante una fascia lascia acceso.
- Nelle liste dei giorni del mese, "last" vuol dire che il giorno cade nello stesso blocco di 7 giorni dell'ultimo del mese (dal 29, oppure dal 22 in un febbraio di 28 giorni).

## Cosa cambia rispetto a bigtimer

| | bigtimer | bigtimer-alt |
|---|---|---|
| `on_override`, `off_override`, `weekdays_override` inviati uno dopo l'altro | ogni comando è valutato da solo: con il nuovo inizio e la vecchia fine può uscire un ON e subito un OFF | valutati una volta sola: un solo messaggio, nessun ON intermedio |
| Fascia a cavallo di mezzanotte | conta il giorno dell'ora attuale: se il giorno dopo è escluso l'OFF non parte; se il giorno prima era escluso si accende comunque da mezzanotte | la fascia appartiene al giorno in cui inizia |
| Giorno tolto mentre la fascia è attiva | l'OFF non viene inviato | l'OFF viene inviato |
| Orari di sole e luna | `suncalc` 1, ricalcolati ogni minuto | `suncalc` 2, calcolati una volta al giorno: circa un minuto prima, al massimo 4 alla latitudine di Milano |
| Impostare orari e giorni | tre comandi | anche un comando unico |
| Editor | un'unica pagina, orari a passi di 15 minuti, 48 righe di giorni speciali | quattro schede, orari al minuto, giorni speciali in liste da allungare con "add" |

Rispetto alla 2.7.5, la 2.8.6 aggiunge `away`, corregge i giorni esclusi dal 7 al 12 e cambia alcuni testi di stato e l'uscita 2. Sull'uscita 1 con `auto`, `manual` e i tre override il comportamento è lo stesso.

## Formato dei dati

I giorni speciali restano nei campi dell'originale (`day1`..`day12`, `d1`..`d5`, `xday1`..`xday12`, `xd1`..`xd6`): le liste dell'editor sono solo un modo diverso di mostrarli. Un nodo salvato dal nuovo editor continua a funzionare se riportato al tipo `bigtimer`; un orario che non è multiplo di 15 minuti funziona, ma l'editor originale non sa mostrarlo.

L'editor scrive un campo solo se lo si è cambiato. Aprendo e chiudendo un nodo salvato da una versione vecchia vengono aggiunti soltanto i campi che gli mancavano (`comment`, `startoff2`, `randon1`...), vuoti.

## Passare un flusso al nuovo nodo

```bash
node tools/migrate-flows.js flows.json                          # scrive flows.bigtimer-alt.json
node tools/migrate-flows.js flows.json --only "Luci giardino"   # solo alcuni nodi, per nome o id
node tools/migrate-flows.js flows.bigtimer-alt.json --back      # torna a bigtimer
```

Lo script lavora su una copia e cambia solo il campo `type`. Segnala i nodi con il messaggio OFF vuoto.

Lo script e le prove qui sotto stanno nel repository, non nel pacchetto npm: quello contiene solo il nodo, `lib/`, l'icona e gli esempi (vedi `.npmignore`).

## Prove

```bash
npm install --no-package-lock
npm test
```

| | Cosa controlla |
|---|---|
| `node test/sim.js [--show]` | scenari di un'irrigazione comandata da messaggi, con orologio finto: comportamento conservato, difetti corretti, comando `schedule` |
| `node test/sim.js test/legacy/bigtimer-2.8.6-gablau.2.js` | gli stessi scenari sul nodo originale: fallisce dove il comportamento è stato cambiato apposta |
| `node --test test/core.test.js test/sun.test.js` | la logica da sola, passando la data a mano; gli orari di sole e luna |
| `node test/parity.js [scenari] [seme]` | scenari casuali sul nodo originale e sul nuovo: uscite e status devono essere identici, istante per istante |

`parity.js` fa due confronti per scenario. Nel primo il nuovo nodo gira in modalità `legacy` (`legacy: true` nella configurazione, non presente nell'editor), che spegne le correzioni e usa `suncalc` 1: deve essere uguale all'originale in ogni caso. Nel secondo gira normalmente, su scenari con tutti i giorni attivi, orari fissi e senza comandi di override: le correzioni non devono cambiare nient'altro.

`suncalc` 1 è installato solo per le prove, col nome `suncalc-v1`.

### Scorecard di Node-RED

```bash
npx node-red-dev validate -p .
```

Controlla i requisiti della [Flow Library](https://nodered.org/blog/2022/01/31/introducing-scorecard): licenza, `repository`, nome con scope, keyword, versioni dichiarate, nomi dei nodi unici, esempi, dipendenze.

## Struttura

| File | Contenuto |
|---|---|
| `lib/core.js` | `step(stato, adesso, payload)`: tutta la logica, senza Node-RED e senza orologio |
| `lib/commands.js` | comandi in ingresso |
| `lib/sun.js` | orari di sole e luna |
| `bigtimer-alt.js` | timer, ingresso, uscite, raggruppamento degli override |
| `bigtimer-alt.html` | editor e help |
| `examples/` | flussi di esempio |
| `test/legacy/` | il nodo originale, usato come riferimento dalle prove |

## Licenza

MIT, come l'originale. Logica e comandi derivano da bigtimer, © Peter Scargill.
