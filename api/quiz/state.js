"use strict";

const { describe, endpoint, readState } = require("../_lib/quiz");

module.exports = endpoint("GET", async (req, res) => {
  const view = await describe(await readState());
  // Every phone polls this: one second at the edge keeps a full room to about one read per second.
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=1");
  return view;
});
