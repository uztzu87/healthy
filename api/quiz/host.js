"use strict";

const { HttpError, checkHostKey, describe, endpoint, newRound, questions, readBody, readState, writeState } = require("../_lib/quiz");

/* Actions name the target position, so a double click or a retry never skips a question. */
module.exports = endpoint("POST", async (req) => {
  checkHostKey(req);
  const { action, step, revealed } = readBody(req);

  if (action === "status") return describe(await readState());
  if (action === "reset") return describe(await newRound());
  if (action === "go") {
    if (!Number.isInteger(step) || step < 0 || step > questions.length + 1 || typeof revealed !== "boolean") {
      throw new HttpError(400, "invalid_step");
    }
    const state = await readState();
    const round = state.round || (await newRound()).round;
    const isQuestion = step >= 1 && step <= questions.length;
    return describe(await writeState({ round, step, revealed: revealed && isQuestion }));
  }
  throw new HttpError(400, "invalid_action");
});
