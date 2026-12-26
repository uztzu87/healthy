"use strict";

/* node --test tests/quiz.test.js */
const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const { start } = require("./dev-server");

const KEY = "clave ñandú 26";
let server;

const id = (n) => n.toString(16).padStart(32, "0");
async function send(path, body, headers = {}) {
  const res = await fetch(server.url + "/api/quiz/" + path, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body)
  });
  return { status: res.status, cache: res.headers.get("cache-control"), ...(await res.json()) };
}
const host = (body, key = KEY) => send("host", body, { "X-Quiz-Key": encodeURIComponent(key) });
const go = (step, revealed = false) => host({ action: "go", step, revealed });
const vote = (view, voter, option) => send("vote", { round: view.round, step: view.step, option, voter: id(voter) });

before(async () => { process.env.QUIZ_HOST_KEY = KEY; server = await start(); });
after(() => server.stop());
beforeEach(() => host({ action: "reset" }));

test("counts votes, lets people change them and hides counts until reveal", async () => {
  const view = await go(1);
  await vote(view, 1, 0);
  await vote(view, 2, 2);
  assert.equal((await vote(view, 1, 2)).status, 200);
  const open = await send("state");
  assert.equal(open.votes, 2);
  assert.equal(open.counts, undefined);
  assert.equal(open.correct, undefined);
  assert.match(open.cache, /s-maxage=1/);
  await go(1, true);
  const shown = await send("state");
  assert.deepEqual(shown.counts, [0, 0, 2, 0]);
  assert.equal(shown.correct, 2);
});

test("rejects votes when closed, for another round, or malformed", async () => {
  const lobby = await send("state");
  assert.equal((await vote({ ...lobby, step: 1 }, 1, 0)).status, 409);
  const view = await go(3);
  assert.equal((await vote({ ...view, round: "old" }, 1, 0)).status, 409);
  assert.equal((await vote({ ...view, step: 2 }, 1, 0)).status, 409);
  for (const option of [2, -1, 1.5, "0", null]) assert.equal((await vote(view, 1, option)).status, 400);
  assert.equal((await send("vote", { round: view.round, step: 3, option: 0, voter: "x" })).status, 400);
  assert.equal((await send("vote", "{broken")).status, 400);
  await go(3, true);
  assert.equal((await vote(view, 1, 0)).status, 409);
});

test("hides the health breakdown below five answers", async () => {
  const view = await go(2);
  for (let i = 1; i <= 4; i++) await vote(view, i, i % 4);
  assert.equal((await go(2, true)).counts, null);
  await go(2);
  await vote(view, 5, 0);
  assert.deepEqual((await go(2, true)).counts, [2, 1, 1, 1]);
});

test("reset starts a clean round", async () => {
  const view = await go(1);
  await vote(view, 1, 0);
  const fresh = await host({ action: "reset" });
  assert.notEqual(fresh.round, view.round);
  assert.equal((await go(1)).votes, 0);
});

test("protects the controls", async () => {
  assert.equal((await host({ action: "reset" }, "otra clave")).status, 401);
  assert.equal((await send("host", { action: "reset" })).status, 401);
  assert.equal((await go(6)).status, 400);
  assert.equal((await host({ action: "x" })).status, 400);
  process.env.QUIZ_HOST_KEY = "corta";
  assert.equal((await host({ action: "status" }, "corta")).error, "host_key_too_short");
  delete process.env.QUIZ_HOST_KEY;
  assert.equal((await host({ action: "status" }, "")).error, "host_key_not_configured");
  process.env.QUIZ_HOST_KEY = KEY;
});

test("reports missing storage and wrong methods", async () => {
  assert.equal((await fetch(server.url + "/api/quiz/vote")).status, 405);
  const url = process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_URL;
  assert.equal((await send("state")).error, "storage_not_configured");
  const token = process.env.KV_REST_API_TOKEN;
  delete process.env.KV_REST_API_TOKEN;
  Object.assign(process.env, { STORAGE_KV_REST_API_URL: url, STORAGE_KV_REST_API_TOKEN: token });
  assert.equal((await send("state")).status, 200);
  delete process.env.STORAGE_KV_REST_API_URL;
  delete process.env.STORAGE_KV_REST_API_TOKEN;
  process.env.KV_REST_API_TOKEN = token;
  process.env.KV_REST_API_URL = "http://127.0.0.1:1";
  const down = await send("state");
  assert.equal(down.status, 502);
  assert.equal(down.cache, "no-store");
  process.env.KV_REST_API_URL = url;
});

test("handles a full room voting at once", async () => {
  const view = await go(4);
  const answers = await Promise.all(Array.from({ length: 80 }, (_, i) => vote(view, i + 1, i % 2)));
  assert.ok(answers.every((a) => a.status === 200));
  assert.deepEqual((await go(4, true)).counts, [40, 40]);
});
