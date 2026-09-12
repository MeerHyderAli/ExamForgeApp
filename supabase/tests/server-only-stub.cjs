/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS preload hook must use require */
/**
 * Test-only preload: makes `require("server-only")` a no-op so server
 * components can be rendered with react-dom/server in Node tests (the
 * react-server condition forbids react-dom/server; without it `server-only`
 * throws). Usage: tsx --require ./supabase/tests/server-only-stub.cjs
 */
const Module = require("node:module");
const path = require("node:path");
const stub = path.join(__dirname, "server-only-noop.cjs");
const orig = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "server-only") return stub;
  return orig.call(this, request, ...rest);
};
