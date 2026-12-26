"use strict";

/*
 * Local stand-in for Vercel: serves the site, runs /api and keeps Redis in memory.
 *   QUIZ_HOST_KEY=clave-de-prueba node tests/dev-server.js
 */
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript" };

function fakeRedis() {
  const data = new Map();
  const hash = (key) => data.get(key) || data.set(key, new Map()).get(key);
  const commands = {
    GET: (key) => data.get(key) ?? null,
    SET: (key, value) => (data.set(key, value), "OK"),
    HSET: (key, field, value) => (hash(key).set(field, value), 1),
    HLEN: (key) => (data.has(key) ? data.get(key).size : 0),
    HVALS: (key) => (data.has(key) ? [...data.get(key).values()] : []),
    EXPIRE: () => 1
  };
  return http.createServer(async (req, res) => {
    const list = JSON.parse(await text(req));
    res.end(JSON.stringify(list.map(([name, ...args]) => ({ result: commands[name](...args) }))));
  });
}

async function text(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body;
}

function site() {
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    const api = /^\/api\/quiz\/(state|vote|host)$/.exec(pathname);
    if (api) {
      const raw = await text(req);
      Object.defineProperty(req, "body", { get: () => (raw ? JSON.parse(raw) : undefined) });
      res.status = (code) => ((res.statusCode = code), res);
      res.json = (value) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(value)); };
      return require("../api/quiz/" + api[1])(req, res);
    }
    let file = path.join(ROOT, path.normalize(pathname));
    if (pathname.endsWith("/")) file = path.join(file, "index.html");
    fs.readFile(file, (error, content) => {
      if (error) { res.statusCode = 404; return res.end("Not found"); }
      res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
      res.end(content);
    });
  });
}

const listen = (server, port) => new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server.address().port)));

async function start(port = 0) {
  const redis = fakeRedis();
  const web = site();
  process.env.KV_REST_API_URL = "http://127.0.0.1:" + (await listen(redis, 0));
  process.env.KV_REST_API_TOKEN = "local";
  const url = "http://127.0.0.1:" + (await listen(web, port));
  return { url, stop() { for (const s of [web, redis]) { s.closeAllConnections(); s.close(); } } };
}

module.exports = { start };

if (require.main === module) {
  process.env.QUIZ_HOST_KEY ||= "clave-de-prueba";
  start(Number(process.env.PORT) || 3000).then(({ url }) => console.log(url + "/quiz/pantalla/  clave: " + process.env.QUIZ_HOST_KEY));
}
