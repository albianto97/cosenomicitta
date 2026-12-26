# Nomi Cose Città!
MVP multiplayer mobile-first in italiano. Node.js, Express, Socket.IO e frontend JavaScript nativo (senza build Angular).

## Avvio
Installare Node.js 20 o superiore. Nella cartella eseguire `npm ci` e `npm start`. Aprire http://localhost:3000. Per altri dispositivi sulla stessa rete usare l'indirizzo IP del computer e la porta 3000 (consentire nel firewall). Aprire due browser o finestre indipendenti e creare/entrare nella stanza.

## Regole
2–20 giocatori, fino a 30 categorie, 1–20 manche, timer 5–120 secondi dopo la prima consegna. In presenza decide il creatore; online serve la maggioranza stretta degli altri giocatori. Il creatore chiude la revisione. Risposte vuote o con iniziale errata: zero; duplicate valide: cinque; uniche valide: dieci. Non c'è un dizionario automatico. Il codice di sessione è conservato nella scheda del browser.

## Hosting
Un unico servizio Node con WebSocket, porta impostabile tramite PORT. Dockerfile incluso. Non pubblicare solo su GitHub Pages. Per produzione aggiungere HTTPS, rate limiting, scadenza stanze, gestione abbandoni e trasferimento host, persistenza e test di carico. Le stanze sono in RAM e si perdono al riavvio. Non usare più repliche senza stato condiviso. Nessun account o database.

## Verifica

Esegui `npm test` per simulare tre giocatori con entrambe le modalità di controllo. Vedi anche [la guida](Guida_Nomi_Cose_Citta.pdf). Per rientrare dopo una disconnessione mantieni aperta la stessa scheda.

`node --check server.js` e `node --check public/app.js` verificano la sintassi. Test manuale: creare stanza con due giocatori, iniziare, inserire risposte, concludere, verificare timer, contestare e calcolare punteggi, proseguire e riconnettersi. 
