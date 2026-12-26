"use strict";

/*
 * Live survey: shared rules and storage.
 * State and votes live in Redis (Upstash REST API) and expire on their own.
 */
const crypto = require("node:crypto");
const questions = require("./questions");

const TTL_SECONDS = 6 * 60 * 60;
const MIN_SENSITIVE_VOTES = 5;
const MAX_VOTES = 1000;
const MIN_KEY_LENGTH = 8;
const STATE_KEY = "quiz:state";

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/* Vercel may add a custom prefix to the names, such as STORAGE_KV_REST_API_URL. */
function credentials() {
  for (const [urlName, tokenName] of [["KV_REST_API_URL", "KV_REST_API_TOKEN"], ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]]) {
    for (const name of Object.keys(process.env).sort()) {
      if (name !== urlName && !name.endsWith("_" + urlName)) continue;
      const url = process.env[name];
      const token = process.env[name.slice(0, -urlName.length) + tokenName];
      if (url && token) return { url, token };
    }
  }
  return {};
}

async function redis(commands) {
  const { url, token } = credentials();
  if (!url || !token) throw new HttpError(503, "storage_not_configured");

  const response = await fetch(url.replace(/\/+$/, "") + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error("Redis answered " + response.status);
  return (await response.json()).map((item) => {
    if (item.error) throw new Error("Redis: " + item.error);
    return item.result;
  });
}

const votesKey = (round, step) => "quiz:votes:" + round + ":" + step;

/* step: 0 = waiting room, 1..n = questions, n + 1 = finished. */
async function readState() {
  const [raw] = await redis([["GET", STATE_KEY]]);
  return raw ? JSON.parse(raw) : { round: "", step: 0, revealed: false };
}

async function writeState(state) {
  await redis([["SET", STATE_KEY, JSON.stringify(state), "EX", String(TTL_SECONDS)]]);
  return state;
}

const newRound = () => writeState({ round: crypto.randomBytes(8).toString("hex"), step: 0, revealed: false });

async function saveVote(state, voter, option) {
  const key = votesKey(state.round, state.step);
  const [count] = await redis([["HLEN", key]]);
  if (count >= MAX_VOTES) throw new HttpError(429, "too_many_votes");
  await redis([
    ["HSET", key, voter, String(option)],
    ["EXPIRE", key, String(TTL_SECONDS)]
  ]);
}

/* What phones and the big screen may know. Never includes individual votes. */
async function describe(state) {
  const view = { round: state.round, step: state.step, revealed: state.revealed, totalSteps: questions.length };
  const question = questions[state.step - 1];
  if (!question) return view;

  view.question = { text: question.text, options: question.options, sensitive: Boolean(question.sensitive) };
  const [votes] = await redis([["HVALS", votesKey(state.round, state.step)]]);
  view.votes = votes.length;
  if (!state.revealed) return view;

  view.correct = question.correct;
  view.note = question.note;
  view.counts = question.sensitive && votes.length < MIN_SENSITIVE_VOTES
    ? null
    : question.options.map((_, i) => votes.filter((v) => Number(v) === i).length);
  return view;
}

function checkHostKey(req) {
  const expected = process.env.QUIZ_HOST_KEY || "";
  if (!expected) throw new HttpError(503, "host_key_not_configured");
  if (expected.length < MIN_KEY_LENGTH) throw new HttpError(503, "host_key_too_short");
  const given = String(req.headers["x-quiz-key"] || "");
  // The browser sends the key URI-encoded, because headers cannot carry ñ or accents.
  let decoded = "";
  try { decoded = decodeURIComponent(given); } catch (_) { /* malformed: stays empty and fails */ }
  const digest = (text) => crypto.createHash("sha256").update(text).digest();
  if (!crypto.timingSafeEqual(digest(decoded), digest(expected))) throw new HttpError(401, "wrong_key");
}

function readBody(req) {
  let body;
  try { body = req.body; } catch (_) { body = null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "invalid_body");
  return body;
}

/* Wraps a handler: method check, JSON errors, no caching unless the handler opts in. */
function endpoint(method, handler) {
  return async function (req, res) {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (req.method !== method) {
        res.setHeader("Allow", method);
        throw new HttpError(405, "method_not_allowed");
      }
      res.status(200).json(await handler(req, res));
    } catch (error) {
      res.setHeader("Cache-Control", "no-store");
      if (!(error instanceof HttpError)) console.error(error);
      res.status(error.status || 502).json({ error: error.code && error.status ? error.code : "storage_unavailable" });
    }
  };
}

module.exports = {
  HttpError, questions, readState, writeState, newRound, saveVote, describe, checkHostKey, readBody, endpoint
};
