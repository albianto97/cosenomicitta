const { MongoClient } = require("mongodb");
const ttl = 24 * 3600000;
let collection, client;
const pending = new Map(),
  writes = new Map();
function save(r, delay = 0) {
  r.expires = new Date(Date.now() + ttl);
  if (!collection) return;
  if (pending.has(r) && delay) return;
  clearTimeout(pending.get(r));
  pending.set(
    r,
    setTimeout(() => flush(r), delay),
  );
}
function flush(r) {
  clearTimeout(pending.get(r));
  pending.delete(r);
  const { timer, transfer, ...data } = r;
  const doc = structuredClone({
    ...data,
    players: r.players.map((p) => ({ ...p, sid: null })),
  });
  const task = (writes.get(r) || Promise.resolve())
    .then(() => collection.replaceOne({ _id: r.code }, doc, { upsert: true }))
    .catch(() => {
      console.error("Salvataggio MongoDB fallito, nuovo tentativo tra 5 s");
      if (!pending.has(r)) save(r, 5000);
    })
    .finally(() => {
      if (writes.get(r) === task) writes.delete(r);
    });
  writes.set(r, task);
}
async function load() {
  if (!process.env.MONGODB_URI) return [];
  client = new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 6000,
  });
  await client.connect();
  collection = client.db().collection("stanze");
  await collection.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  return collection
    .find({ expires: { $gt: new Date() } }, { projection: { _id: 0 } })
    .toArray();
}
async function close() {
  if (!client) return;
  for (const r of pending.keys()) flush(r);
  await Promise.all(writes.values());
  await client.close();
}
module.exports = { load, save, close };
