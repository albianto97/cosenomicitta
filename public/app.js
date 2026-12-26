const $ = (id) => document.getElementById(id),
  socket = io();
let state,
  offset = 0,
  previous = "",
  session;
try {
  session = JSON.parse(sessionStorage.getItem("ncc"));
} catch {}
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
  if (session) socket.emit("join", session);
});
socket.on("session", (d) => {
  session = d;
  sessionStorage.setItem("ncc", JSON.stringify(d));
});
socket.on("notice", (m) => {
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
  if (s.phase === "lobby") {
    html += `<div class="panel"><h2>In attesa di giocatori</h2>${s.players.map((p) => `<div class="row">${esc(p.name)} ${p.online ? "🟢" : "⚪"}</div>`).join("")}<p>${s.settings.categories.length} categorie · ${s.settings.rounds} manche · ${s.settings.seconds} secondi</p>${host ? button("Inizia partita", "start") : "Attendi il creatore"}</div>`;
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
      "<h2>Controllo risposte</h2><p>Segnala le risposte non valide. " +
      (s.settings.mode === "online"
        ? "Decide la maggioranza degli altri giocatori."
        : "Decide il creatore.") +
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
      : "Attendi la conferma del creatore";
  } else {
    html += `<div class="panel"><h2>${s.phase === "final" ? "🏆 Classifica finale" : "Classifica parziale"}</h2>${[
      ...s.players,
    ]
      .sort((a, b) => b.score - a.score)
      .map(
        (p, i) =>
          `<div class="row"><b>${i + 1}. ${esc(p.name)}</b><span>${p.score} pt (+${s.results.find((x) => x.id === p.id)?.points || 0})</span></div>`,
      )
      .join("")}</div>`;
    if (host && s.phase === "scores")
      html += button("Prossima manche", "start");
    if (s.phase === "final") html += button("Torna alla home", "leave");
  }
  $("game").innerHTML = html;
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
    sessionStorage.removeItem("ncc");
    location.reload();
    return;
  }
  if (a) socket.emit(a);
});
