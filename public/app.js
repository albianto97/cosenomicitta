const $ = (id) => document.getElementById(id),
  socket = io();
let state,
  offset = 0,
  previous = "",
  session;
try {
  session = JSON.parse(localStorage.getItem("ncc"));
} catch {}
const invited = new URLSearchParams(location.search).get("room")?.toUpperCase();
if (invited && /^[A-F0-9]{6}$/.test(invited)) {
  $("code").value = invited;
  $("home").insertBefore($("join").parentElement, $("create").parentElement);
  $("join").textContent = "Entra nella stanza " + invited;
  $("create").parentElement.hidden = true;
}
if (session && (!invited || invited === session.code)) {
  $("resume").hidden = false;
  $("resume").textContent = "Rientra nella stanza " + session.code;
  $("resume").onclick = () => socket.emit("join", session);
}
let autoResume = false;
try {
  autoResume =
    sessionStorage.getItem("room") === session?.code &&
    (!invited || session.code === invited);
} catch {}
const packs = {
  Classiche: ["Nomi", "Cose", "Città", "Animali", "Mestieri"],
  Bambini: ["Nomi", "Animali", "Colori", "Giochi", "Cibi", "Cartoni animati"],
  Cinema: ["Film", "Attori e attrici", "Registi", "Personaggi", "Serie TV"],
  Calcio: [
    "Calciatori e calciatrici",
    "Squadre",
    "Allenatori",
    "Stadi",
    "Nazionali",
  ],
  "Tra amici": [
    "Scuse per fare tardi",
    "Regali improbabili",
    "Soprannomi",
    "Cose da portare su Marte",
    "Gaffe",
  ],
  Adulti: [
    "Cocktail",
    "Frasi da rimorchio",
    "Motivi per lasciarsi",
    "Appuntamenti disastrosi",
    "Segreti inconfessabili",
  ],
  Personalizzate: [],
};
for (const label in packs) $("pack").add(new Option(label, label));
$("pack").onchange = () => {
  $("categories").value = packs[$("pack").value].join("\n");
  $("categories").focus();
};
$("categories").oninput = () => ($("pack").value = "Personalizzate");
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
socket.on("disconnect", () => {
  $("notice").textContent = "Connessione interrotta. Lascia aperta la scheda.";
});
socket.on("connect", () => {
  if (session && autoResume) socket.emit("join", session);
});
socket.on("session", (d) => {
  session = d;
  autoResume = true;
  try {
    localStorage.setItem("ncc", JSON.stringify(d));
    sessionStorage.setItem("room", d.code);
  } catch {}
  history.replaceState(null, "", "/");
});
socket.on("notice", (m) => {
  if (["Stanza non trovata", "Accesso scaduto"].includes(m)) {
    autoResume = false;
    $("resume").hidden = true;
    $("create").parentElement.hidden = false;
    $("game").hidden = true;
    $("home").hidden = false;
    previous = "";
  }
  $("notice").textContent = m;
});
$("create").onclick = () =>
  socket.emit("create", {
    name: $("name").value,
    categories: $("categories").value.split("\n"),
    seconds: $("seconds").value,
    rounds: $("rounds").value,
    mode: $("mode").value,
  });
$("join").onclick = () =>
  socket.emit("join", { name: $("name").value, code: $("code").value });
const button = (label, action) =>
  `<button data-action="${action}">${label}</button>`;
function tick() {
  let t = $("timer");
  if (t && state) {
    t.style.setProperty(
      "--time",
      Math.max(
        0,
        Math.min(
          1,
          (state.deadline - Date.now() - offset) /
            (1000 * state.settings.seconds),
        ),
      ) *
        360 +
        "deg",
    );
    t.textContent = state.deadline
      ? Math.max(0, Math.ceil((state.deadline - Date.now() - offset) / 1000)) +
        " s"
      : "∞";
  }
}
setInterval(tick, 150);
socket.on("state", (s) => {
  state = s;
  offset = s.now - Date.now();
  $("home").hidden = true;
  $("game").hidden = false;
  $("notice").textContent = "";
  const host = s.me === s.host,
    me = s.players.find((p) => p.id === s.me),
    key = s.phase + s.round;
  let html = `<div class="row"><b>Stanza ${esc(s.code)}</b><button class="secondary" data-action="copy" style="width:auto;margin:0">Copia codice</button></div>`;
  html +=
    "<small>Guida la stanza · " +
    esc(s.players.find((x) => x.id === s.host)?.name) +
    "</small>";
  if (s.phase === "lobby") {
    html +=
      '<div class="panel invite"><div><h2>Invita gli amici</h2><p id="hint">Scansiona il QR per entrare</p><a id="wa" target="_blank" rel="noopener noreferrer">Invita su WhatsApp</a><button class="secondary" id="link">Copia link</button></div><img id="qr" alt="QR per entrare nella stanza" width="160" height="160"></div>';

    html += `<div class="panel"><h2>In attesa di giocatori</h2>${s.players.map((p) => `<div class="row">${esc(p.name)} ${p.online ? "🟢" : "⚪"}</div>`).join("")}<p>${s.settings.categories.length} categorie · ${s.settings.rounds} manche · ${s.settings.seconds} secondi</p>${host ? button("Inizia partita", "start") : "Attendi chi guida la stanza"}</div>`;
  } else if (s.phase === "play") {
    if (previous === key && $("fields")) {
      $("finish").disabled = me.done;
      $("finish").textContent = me.done ? "Risposte consegnate" : "Concludi";
      document
        .querySelectorAll("#fields input")
        .forEach((x) => (x.disabled = me.done));
      tick();
      return;
    }
    html += `<div class="sticky"><div>Manche ${s.round}/${s.settings.rounds}<div class="letter">${s.letter}</div></div><div class="timer" id="timer"></div></div><div class="fields" id="fields">${s.settings.categories.map((c, i) => `<label>${esc(c)}<input data-i="${i}" maxlength="120" autocomplete="off" enterkeyhint="next" value="${esc(s.answers[s.me]?.[i])}" ${me.done ? "disabled" : ""}></label>`).join("")}</div><div class="bottom"><button id="finish" data-action="finish" ${me.done ? "disabled" : ""}>${me.done ? "Risposte consegnate" : "Concludi"}</button></div>`;
  } else if (s.phase === "review") {
    html +=
      `<h2>Controllo risposte · ${esc(s.letter)}</h2><p>Le parole devono iniziare con ${esc(s.letter)}. Segnala solo le risposte non valide. ` +
      (s.settings.mode === "online"
        ? "Decide la maggioranza degli altri giocatori."
        : "Decide chi guida la stanza.") +
      "</p>";
    for (let i = 0; i < s.settings.categories.length; i++) {
      html += `<div class="panel"><h3>${esc(s.settings.categories[i])}</h3>`;
      for (const p of s.players) {
        let v = s.votes[p.id + ":" + i] || {};
        let can = s.settings.mode === "presence" ? host : p.id !== s.me;
        html += `<div class="row"><div>${esc(p.name)}<br><b>${esc(s.answers[p.id]?.[i] || "—")}</b></div>${can ? `<button style="width:auto" class="${v.mine ? "flag" : "vote"}" data-vote="${p.id}:${i}">${v.mine ? "Annulla" : "Segnala"} (${v.count || 0})</button>` : ""}</div>`;
      }
      html += "</div>";
    }
    html += host
      ? button("Conferma punteggi", "score")
      : "Attendi la conferma di chi guida";
  } else {
    html += `<div class="panel"><h2>${s.phase === "final" ? "🏆 Classifica finale" : "Classifica parziale"}</h2>${[
      ...s.players,
    ]
      .sort((a, b) => b.score - a.score)
      .map(
        (p, i, ranking) =>
          `<div class="row"><b>${ranking.findIndex((x) => x.score === p.score) + 1}. ${esc(p.name)}</b><span>${p.score} pt (+${s.results.find((x) => x.id === p.id)?.points || 0})</span></div>`,
      )
      .join("")}</div>`;
    html += `<details class="panel"><summary>Dettaglio punti · Lettera ${esc(s.letter)}</summary>`;
    s.settings.categories.forEach((category, i) => {
      html += `<h3>${esc(category)}</h3>`;
      for (const row of s.results) {
        html += `<div class="row"><div>${esc(row.name)} · <b>${esc(s.answers[row.id]?.[i] || "—")}</b><br><small>${esc(row.reasons?.[i])}</small></div><b style="flex:none">${row.cells[i]} pt</b></div>`;
      }
    });
    html += "</details>";
    if (host && s.phase === "scores")
      html += button("Prossima manche", "start");
    if (s.phase === "final") {
      html +=
        '<div class="panel"><h2>La serata · ' +
        s.games +
        " partite</h2><small>Vittorie · Punti · Risposte uniche</small>" +
        [...s.players]
          .sort((a, b) => b.wins - a.wins || b.total - a.total)
          .map(
            (x) =>
              '<div class="row"><b>' +
              esc(x.name) +
              "</b><span>" +
              x.wins +
              " · " +
              x.total +
              " · " +
              x.unique +
              "</span></div>",
          )
          .join("") +
        "</div>";
      if (s.highlights.length)
        html +=
          '<div class="panel"><h2>Ultime risposte uniche</h2>' +
          s.highlights
            .map(
              (x) =>
                "<p><b>" +
                esc(x.word) +
                "</b> · " +
                esc(x.category) +
                "<br>" +
                esc(x.name) +
                "</p>",
            )
            .join("") +
          "</div>";
      html += host
        ? button("Rivincita", "rematch")
        : "Chi guida può avviare la rivincita.";
      html +=
        '<button class="secondary" data-action="leave">Torna alla home</button>';
    }
  }
  $("game").innerHTML = html;
  if (s.phase === "lobby") invite(s.code);
  if (previous !== key) window.scrollTo(0, 0);
  previous = key;
  tick();
});
$("game").addEventListener("input", (e) => {
  if (e.target.dataset.i !== undefined)
    socket.emit("answer", {
      i: Number(e.target.dataset.i),
      value: e.target.value,
    });
});
$("game").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset.i !== undefined) {
    e.preventDefault();
    document
      .querySelector(`[data-i="${Number(e.target.dataset.i) + 1}"]`)
      ?.focus();
  }
});
$("game").addEventListener("click", (e) => {
  let b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.vote) {
    let [id, i] = b.dataset.vote.split(":");
    socket.emit("vote", { id, i: Number(i) });
    return;
  }
  let a = b.dataset.action;
  if (a === "copy") {
    const fallback = () => prompt("Copia il codice della stanza", state.code);
    if (navigator.clipboard)
      navigator.clipboard
        .writeText(state.code)
        .then(() => (b.textContent = "Copiato!"), fallback);
    else fallback();
    return;
  }
  if (a === "leave") {
    sessionStorage.removeItem("room");
    localStorage.removeItem("ncc");
    location.reload();
    return;
  }
  if (a === "finish") {
    socket.emit("finish", {
      round: state.round,
      answers: Array.from(
        document.querySelectorAll("#fields input"),
        (el) => el.value,
      ),
    });
    return;
  }
  if (a) socket.emit(a);
});
async function invite(code) {
  const img = $("qr"),
    url = new URL("/", location.origin);
  url.searchParams.set("room", code);
  if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    const ips = await fetch("/lan")
      .then((r) => r.json())
      .catch(() => []);
    if (img !== $("qr")) return;
    if (ips.length) url.hostname = ips[0];
    $("hint").textContent = ips.length
      ? "Stessa rete Wi-Fi · " + url.host
      : "Apri il gioco con l’indirizzo Wi-Fi del PC per invitare altri telefoni.";
    if (!ips.length) {
      img.hidden = $("wa").hidden = $("link").hidden = true;
      return;
    }
  }
  img.src = "/invite.png?" + new URLSearchParams({ code, url: url.href });
  $("wa").href =
    "https://wa.me/?text=" +
    encodeURIComponent(
      "Giochiamo a Nomi Cose Città! Entra nella stanza " +
        code +
        " " +
        url.href,
    );
  $("link").onclick = async (e) => {
    const b = e.currentTarget;
    try {
      await navigator.clipboard.writeText(url.href);
      b.textContent = "Link copiato!";
    } catch {
      prompt("Copia il link", url.href);
    }
  };
}
if (!window.isSecureContext)
  $("instructions").textContent =
    "Per installare il gioco aprilo in HTTPS. Puoi già giocare dal browser sulla rete Wi-Fi.";
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  $("install").hidden = false;
  $("install").onclick = () => {
    e.prompt();
    $("install").hidden = true;
  };
});
