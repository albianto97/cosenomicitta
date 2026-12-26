# Nomi Cose Città! 3.0

## Prima partita
Estrai tutto lo ZIP. Installa Node.js 22 o 24 e apri il terminale nella cartella ncc. Esegui in ordine

    npm ci
    npm start

Apri http://localhost:3000 sul computer. Lascia aperto il terminale. Per provare da solo usa una finestra normale e una privata, con due nomi diversi.

## Telefoni e inviti
Collega i telefoni allo stesso Wi-Fi del PC. Nella sala di attesa controlla che l’indirizzo indicato accanto al QR sia quello della rete Wi-Fi. Se hai più schede di rete, apri sul PC direttamente l’indirizzo corretto, ad esempio http://192.168.1.25:3000, prima di creare la stanza. In alternativa imposta LAN_IP all'indirizzo del PC. Su Windows lo trovi con ipconfig. Consenti il traffico dell'app sulla rete privata. Un link locale funziona solo sulla stessa rete accessibile. Il pulsante WhatsApp prepara il messaggio e scegli tu a chi inviarlo.

## Regole e rientro
Da 2 a 20 partecipanti, fino a 30 categorie, da 1 a 20 manche. Scegli un pacchetto e modifica le righe come vuoi. La prima consegna avvia il conto alla rovescia di 5–120 secondi. Il controllo si apre subito se consegnano tutti. In presenza decide chi guida la stanza. Online serve la maggioranza stretta degli altri partecipanti, inclusi nel conteggio anche gli assenti. Chi guida conferma il risultato. Risposta vuota, iniziale errata o risposta respinta vale zero. Una risposta valida ripetuta vale 5 punti, una unica 10.

Se chiudi la pagina, torna allo stesso indirizzo con lo stesso browser e premi Rientra. Il browser conserva l'accesso all'ultima stanza. Non cancellare i dati del sito. Chi guida perde il comando dopo 15 secondi dalla rilevazione della disconnessione se c’è un altro giocatore collegato. Al rientro ritrovi le risposte ricevute dal server. Il tempo continua a scorrere.

La rivincita riapre la sala con lo stesso gruppo e le stesse regole. La classifica della serata ordina per vittorie e poi punti. A parità di massimo punteggio tutti i primi ottengono una vittoria. Si vedono anche il numero di risposte uniche e le ultime otto in ordine di elaborazione.

## Salvataggio facoltativo con MongoDB
Senza configurazione le stanze restano in memoria fino al riavvio. Se hai MongoDB attivo, prima di npm start imposta la variabile nel terminale. In PowerShell

    $env:MONGODB_URI="mongodb://127.0.0.1:27017/nomicose"

Su macOS o Linux

    export MONGODB_URI="mongodb://127.0.0.1:27017/nomicose"

Oppure, con Docker Compose, avvia entrambi i servizi dalla cartella ncc con docker compose up --build e fermali con docker compose down. Il volume conserva i dati. In Docker apri direttamente l'indirizzo Wi-Fi del PC per creare gli inviti.

Il server usa la raccolta stanze nel database indicato. Salva nomi, risposte, voti, punteggi e chiavi di rientro. Mantieni privato il database e limita gli accessi. Gli aggiornamenti delle risposte sono raggruppati ogni 300 ms circa. Un arresto improvviso può perdere gli ultimi caratteri. Le stanze inattive scadono dopo circa 24 ore. Se MongoDB è configurato ma irraggiungibile all'avvio, il server si ferma.

## Installazione e hosting
Per installare sul telefono usa un indirizzo HTTPS valido. Su Android cerca Installa sul telefono o il menu del browser. Su iPhone apri in Safari e usa Condividi e Aggiungi alla schermata Home. Serve il server attivo per giocare. Per giocare da reti diverse serve un host raggiungibile, con una sola istanza Node, WebSocket, HTTPS e inoltro dell'header Host originale. Prima di aprire al pubblico aggiungi limiti alle richieste e verifica il carico.

## Test
Esegui npm test. Per includere il riavvio con MongoDB imposta TEST_MONGODB_URI su un database di prova separato e lascia libera la porta 31995.

## Verifica della classifica parziale con A e B

Con Node.js installato, esegui `npm ci` e poi `node --test partial.test.js`.
Il test avvia il server su una porta libera e consegna due risposte distinte con la lettera estratta senza inviare i singoli tasti. Verifica che entrambi ricevano 10 pt (+10) nella prima manche di due. Con `npm test` esegui anche le altre prove.

Per la prova facoltativa da due finestre mobili simulate, avvia `npm start` e in un secondo terminale esegui:

```
python -m pip install playwright
python -m playwright install chromium
python test_mobile.py
```

Il test confronta la digitazione normale con il caso in cui il browser mostra la parola ma non emette l'evento input. Controlla la classifica e il dettaglio punti su entrambi gli schermi.

## Comandi della versione 3.0

Inserisci il nome e scegli Crea partita o Entra in partita. Sole e luna cambiano il tema. Il pulsante Suoni attiva o disattiva insieme i segnali acustici e la vibrazione, disponibile solo sui dispositivi compatibili.

Il server rivela la lettera dopo tre secondi. Prima della prima consegna puoi votare Cambia lettera oppure ritirare il voto. Se vota a favore più della metà dei partecipanti, si cancellano le risposte della manche e si estrae un’altra lettera. È possibile un solo cambio per manche. La barra misura i campi compilati. La validità delle parole viene verificata in seguito.

La classifica riporta i punti della manche e il totale. Apri Dettaglio punti per vedere il motivo di ciascun punteggio. Il podio include i pari merito. Chi guida può proporre una rivincita nella stessa stanza.
