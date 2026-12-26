const express = require("express"),
  http = require("http"),
  { Server } = require("socket.io"),
  crypto = require("crypto");
const app = express(),
  server = http.createServer(app),
  io = new Server(server);
app.use(express.static("public"));
const rooms = new Map();
const norm = (s) =>
  String(s || "")
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/\s+/g, " ");
const token = () => crypto.randomBytes(18).toString("hex");
function send(r) {
  for (const p of r.players) {
    if (!p.sid) continue;
    io.to(p.sid).emit("state", {
      code: r.code,
      host: r.host,
      me: p.id,
      players: r.players.map((x) => ({
        id: x.id,
        name: x.name,
        score: x.score,
        online: !!x.sid,
        done: x.done,
      })),
      phase: r.phase,
      settings: r.settings,
      round: r.round,
      letter: r.letter,
      deadline: r.deadline,
      now: Date.now(),
      answers:
        r.phase === "play"
          ? { [p.id]: p.answers }
          : Object.fromEntries(r.players.map((x) => [x.id, x.answers])),
      votes:
        r.phase === "review"
          ? Object.fromEntries(
              Object.entries(r.votes).map(([k, v]) => [
                k,
                { count: v.length, mine: v.includes(p.id) },
              ]),
            )
          : {},
      results: r.results,
    });
  }
}
function review(r) {
  if (r.phase !== "play") return;
  clearTimeout(r.timer);
  r.phase = "review";
  r.deadline = 0;
  send(r);
}
function start(r) {
  r.round++;
  r.phase = "play";
  r.votes = {};
  r.results = [];
  r.deadline = 0;
  let letters = [..."ABCDEFGHILMNOPQRSTUVZ"].filter((x) => !r.used.includes(x));
  if (!letters.length) {
    r.used = [];
    letters = [..."ABCDEFGHILMNOPQRSTUVZ"];
  }
  r.letter = letters[crypto.randomInt(letters.length)];
  r.used.push(r.letter);
  for (const p of r.players) {
    p.answers = r.settings.categories.map(() => "");
    p.done = false;
  }
  send(r);
}
function score(r) {
  const results = [];
  for (const p of r.players) {
    let points = 0;
    const cells = p.answers.map((a, i) => {
      const n = norm(a),
        v = r.votes[p.id + ":" + i] || [];
      const invalid =
        !n ||
        !n.startsWith(r.letter) ||
        (r.settings.mode === "presence"
          ? v.includes(r.host)
          : v.length > (r.players.length - 1) / 2);
      const duplicate =
        !invalid &&
        r.players.some(
          (q) =>
            q !== p &&
            norm(q.answers[i]) === n &&
            !(r.settings.mode === "presence"
              ? (r.votes[q.id + ":" + i] || []).includes(r.host)
              : (r.votes[q.id + ":" + i] || []).length >
                (r.players.length - 1) / 2),
        );
      const value = invalid ? 0 : duplicate ? 5 : 10;
      points += value;
      return value;
    });
    p.score += points;
    results.push({ id: p.id, name: p.name, points, cells, total: p.score });
  }
  r.results = results;
  r.phase = r.round >= r.settings.rounds ? "final" : "scores";
  send(r);
}
io.on("connection", (s) => {
  let r, p;
  function join(room, player) {
    r = room;
    p = player;
    p.sid = s.id;
    s.emit("session", { code: r.code, secret: p.secret });
    send(r);
  }
  function error(m) {
    s.emit("notice", m);
  }
  s.on("create", (d) => {
    if (!d || typeof d !== "object") return;
    if (r) return;
    let categories = Array.isArray(d.categories)
      ? [
          ...new Set(
            d.categories
              .map((x) => String(x).trim().slice(0, 60))
              .filter(Boolean),
          ),
        ].slice(0, 30)
      : [];
    if (!categories.length || !String(d.name || "").trim())
      return error("Inserisci nome e categorie");
    let code;
    do {
      code = crypto.randomBytes(3).toString("hex").toUpperCase();
    } while (rooms.has(code));
    let id = token();
    let room = {
      code,
      host: id,
      players: [],
      phase: "lobby",
      round: 0,
      used: [],
      votes: {},
      results: [],
      deadline: 0,
      settings: {
        categories,
        seconds: Math.max(
          5,
          Math.min(120, Math.round(Number(d.seconds) || 20)),
        ),
        rounds: Math.max(1, Math.min(20, Math.round(Number(d.rounds) || 5))),
        mode: d.mode === "presence" ? "presence" : "online",
      },
    };
    let player = {
      secret: token(),
      id,
      name: String(d.name).trim().slice(0, 30),
      score: 0,
      answers: [],
      done: false,
    };
    room.players.push(player);
    rooms.set(code, room);
    join(room, player);
  });
  s.on("join", (d) => {
    if (!d || typeof d !== "object") return;
    if (r) return;
    let room = rooms.get(
      String(d.code || "")
        .trim()
        .toUpperCase(),
    );
    if (!room) return error("Stanza non trovata");
    let old = room.players.find((x) => x.secret === d.secret);
    if (old) {
      if (old.sid && old.sid !== s.id)
        io.sockets.sockets.get(old.sid)?.disconnect();
      return join(room, old);
    }
    if (room.phase !== "lobby" || room.players.length >= 20)
      return error("Stanza non disponibile");
    let name = String(d.name || "")
      .trim()
      .slice(0, 30);
    if (!name) return error("Inserisci il nome");
    let player = {
      secret: token(),
      id: token(),
      name,
      score: 0,
      answers: [],
      done: false,
    };
    room.players.push(player);
    join(room, player);
  });
  s.on("start", () => {
    if (
      r &&
      p.id === r.host &&
      ["lobby", "scores"].includes(r.phase) &&
      r.players.length >= 2
    )
      start(r);
  });
  s.on("answer", (d) => {
    if (!d || typeof d !== "object") return;
    if (
      r?.phase === "play" &&
      !p.done &&
      (!r.deadline || Date.now() < r.deadline) &&
      Number.isInteger(d.i) &&
      d.i >= 0 &&
      d.i < p.answers.length
    )
      p.answers[d.i] = String(d.value || "").slice(0, 120);
  });
  s.on("finish", () => {
    if (r?.phase !== "play" || p.done) return;
    p.done = true;
    if (r.players.every((x) => x.done)) return review(r);
    if (!r.deadline) {
      r.deadline = Date.now() + r.settings.seconds * 1000;
      r.timer = setTimeout(() => review(r), r.settings.seconds * 1000);
    }
    send(r);
  });
  s.on("vote", (d) => {
    if (!d || typeof d !== "object") return;
    if (
      r?.phase !== "review" ||
      !r.players.some((x) => x.id === d.id) ||
      !Number.isInteger(d.i) ||
      d.i < 0 ||
      d.i >= r.settings.categories.length
    )
      return;
    if (r.settings.mode === "presence" ? p.id !== r.host : p.id === d.id)
      return;
    let k = d.id + ":" + d.i,
      v = r.votes[k] || [];
    r.votes[k] = v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id];
    send(r);
  });
  s.on("score", () => {
    if (r?.phase === "review" && p.id === r.host) score(r);
  });
  s.on("disconnect", () => {
    if (p && p.sid === s.id) {
      p.sid = null;
      send(r);
    }
  });
});
module.exports = { server, io };
if (require.main === module)
  server.listen(process.env.PORT || 3000, "0.0.0.0", () =>
    console.log("Gioco avviato su http://localhost:" + server.address().port),
  );
