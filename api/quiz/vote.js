"use strict";

const { HttpError, endpoint, questions, readBody, readState, saveVote } = require("../_lib/quiz");

module.exports = endpoint("POST", async (req) => {
  const { round, step, option, voter } = readBody(req);
  if (typeof voter !== "string" || !/^[0-9a-f]{32}$/.test(voter)) throw new HttpError(400, "invalid_voter");

  const state = await readState();
  const question = questions[state.step - 1];
  if (!question || state.revealed || round !== state.round || step !== state.step) throw new HttpError(409, "closed");
  if (!Number.isInteger(option) || option < 0 || option >= question.options.length) throw new HttpError(400, "invalid_option");

  await saveVote(state, voter, option);
  return { ok: true };
});
