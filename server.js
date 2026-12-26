const express = require("express"),
  http = require("http"),
  { Server } = require("socket.io"),
  crypto = require("crypto");
const app = express(),
  server = http.createServer(app),
  io = new Server(server);
app.use(express.static("public"));
const rooms = new Map();
const storage = require("./storage"),
  qr = require("qrcode");
app.get("/invite.png", async (req, res) => {
  const { code, url } = req.query;
  if (typeof url !== "string" || url.length > 600 || !rooms.has(code))
    return res.sendStatus(400);
  try {
    const u = new URL(url);
    if (
      !["http:", "https:"].includes(u.protocol) ||
      u.href !== u.origin + "/?room=" + code ||
      (u.host !== req.headers.host &&
        !["localhost", "127.0.0.1", "[::1]"].includes(req.hostname))
    )
      return res.sendStatus(400);
    res.type("png").send(await qr.toBuffer(url, { width: 360, margin: 4 }));
  } catch {
    res.sendStatus(400);
  }
});
app.get("/lan", (req, res) => {
  if (
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress)
  )
    return res.json([]);
  if (process.env.LAN_IP) return res.json([process.env.LAN_IP]);
  try {
    res.json(
      Object.values(require("os").networkInterfaces())
        .flat()
        .filter((a) => !a.internal && a.family === "IPv4")
        .map((a) => a.address),
    );
  } catch {
    res.json([]);
  }
});
setInterval(() => {
  for (const r of rooms.values()) {
    if (r.players.some((p) => p.sid)) {
      if (r.expires - Date.now() < 3600000) storage.save(r);
      continue;
    }
    if (r.expires < Date.now()) rooms.delete(r.code);
  }
}, 60000).unref();
function elect(r) {
  if (r.players.some((p) => p.id === r.host && p.sid)) {
    clearTimeout(r.transfer);
    r.transfer = null;
    return;
  }
  if (r.transfer || !r.players.some((p) => p.sid)) return;
  r.transfer = setTimeout(
    () => {
      r.transfer = null;
      const next = r.players.find((p) => p.sid);
      if (!next) return;
      if (r.settings.mode === "presence")
        for (const k in r.votes) if (r.votes[k].length) r.votes[k] = [next.id];
      r.host = next.id;
      send(r);
    },
    Number(process.env.HOST_DELAY_MS) || 15000,
  ).unref();
}
const norm = (s) =>
  String(s || "")
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/\s+/g, " ");
const token = () => crypto.randomBytes(18).toString("hex");
function send(r) {
  storage.save(r);
  elect(r);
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
        wins: x.wins || 0,
        total: x.total || 0,
        unique: x.unique || 0,
        games: x.games || 0,
        online: !!x.sid,
        done: x.done,
      })),
      phase: r.phase,
      startsAt: r.startsAt,
      first: r.first,
      skipped: r.skipped,
      skips: r.skips || [],
      games: r.games || 0,
      highlights: r.highlights || [],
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
function start(r, skip = false) {
  if (!skip) r.round++;
  Object.assign(r, {
    first: null,
    skips: [],
    skipped: skip,
    letter: null,
    phase: "draw",
    startsAt: Date.now() + 3000,
  });
  for (const player of r.players) {
    player.answers = [];
    player.done = false;
  }
  schedule(r);
  send(r);
}
function schedule(r) {
  clearTimeout(r.timer);
  r.timer = setTimeout(() => reveal(r), Math.max(0, r.startsAt - Date.now()));
}
function reveal(r) {
  r.phase = "play";
  r.votes = {};
  r.results = [];
  r.deadline = 0;
  const last = r.used.at(-1);
  let letters = [..."ABCDEFGHILMNOPQRSTUVZ"].filter((x) => !r.used.includes(x));
  if (!letters.length) {
    r.used = [];
    letters = [..."ABCDEFGHILMNOPQRSTUVZ"].filter((x) => x !== last);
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
    const reasons = [];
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
      reasons.push(
        !n
          ? "Nessuna risposta ricevuta"
          : !n.startsWith(r.letter)
            ? "Iniziale diversa da " + r.letter
            : invalid
              ? "Esclusa in votazione"
              : duplicate
                ? "Condivisa"
                : "Unica",
      );
      if (value === 10) {
        p.unique = (p.unique || 0) + 1;
        r.highlights = [
          { word: a, category: r.settings.categories[i], name: p.name },
          ...(r.highlights || []),
        ].slice(0, 8);
      }
      points += value;
      return value;
    });
    p.score += points;
    results.push({
      id: p.id,
      name: p.name,
      points,
      cells,
      reasons,
      total: p.score,
    });
  }
  r.results = results;
  r.phase = r.round >= r.settings.rounds ? "final" : "scores";
  if (r.phase === "final") {
    r.games = (r.games || 0) + 1;
    const top = Math.max(...r.players.map((p) => p.score));
    for (const p of r.players) {
      p.total = (p.total || 0) + p.score;
      p.games = (p.games || 0) + 1;
      if (p.score === top) p.wins = (p.wins || 0) + 1;
    }
  }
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
    if (d.secret) return error("Accesso scaduto");
    if (room.phase !== "lobby" || room.players.length >= 20)
      return error("Stanza non disponibile");
    let name = String(d.name || "")
      .trim()
      .slice(0, 30);
    if (room.players.some((p) => norm(p.name) === norm(name)))
      return error("Nome già in uso");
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
  s.on("rematch", () => {
    if (r?.phase !== "final" || p.id !== r.host) return;
    Object.assign(r, {
      phase: "lobby",
      round: 0,
      letter: null,
      used: [],
      votes: {},
      results: [],
    });
    for (const x of r.players)
      Object.assign(x, { score: 0, answers: [], done: false });
    send(r);
  });
  s.on("start", () => {
    if (
      r &&
      p.id === r.host &&
      ["lobby", "scores"].includes(r.phase) &&
      r.players.filter((x) => x.sid).length >= 2
    )
      start(r);
    else error("Servono almeno due giocatori connessi");
  });
  s.on("skip", (letter) => {
    if (r?.phase !== "play" || r.letter !== letter || r.deadline || r.skipped)
      return;
    const votes = (r.skips ||= []);
    if (votes.includes(p.id)) votes.splice(votes.indexOf(p.id), 1);
    else votes.push(p.id);
    if (votes.length > r.players.length / 2) start(r, true);
    else send(r);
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
    ) {
      p.answers[d.i] = String(d.value || "").slice(0, 120);
      storage.save(r, 300);
    }
  });
  s.on("finish", (submission) => {
    if (r?.phase !== "play" || p.done) return;
    if (r.deadline && Date.now() >= r.deadline) return review(r);
    // Keep supporting clients that send only the incremental answer events.
    if (submission !== undefined) {
      if (
        submission?.round !== r.round ||
        !Array.isArray(submission.answers) ||
        submission.answers.length !== p.answers.length ||
        !submission.answers.every((a) => typeof a === "string")
      )
        return;
      p.answers = submission.answers.map((a) => a.slice(0, 120));
    }
    if (!r.deadline) r.first = p.name;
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

async function boot() {
  for (const r of await storage.load()) {
    rooms.set(r.code, r);
    if (r.phase === "draw") schedule(r);
    if (r.phase === "play" && r.deadline)
      r.timer = setTimeout(
        () => review(r),
        Math.max(0, r.deadline - Date.now()),
      );
  }
  server.listen(process.env.PORT || 3000, "0.0.0.0", () =>
    console.log(
      "Gioco su http://localhost:" + server.address().port,
      process.env.MONGODB_URI ? "MongoDB" : "in memoria",
    ),
  );
  for (const sig of ["SIGINT", "SIGTERM"])
    process.once(sig, () =>
      io.close(async () => {
        await storage.close();
        process.exit();
      }),
    );
}
if (require.main === module)
  boot().catch(() => {
    console.error("Avvio fallito. Controlla MongoDB e MONGODB_URI.");
    process.exit(1);
  });
