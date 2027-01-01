// The first screen (public/index.html): trying it without an account leads; signing in is the quieter path below it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const welcome = html.slice(html.indexOf('<section id="authView"'), html.indexOf("</section>", html.indexOf('<section id="authView"')));

test("\"Try it without an account\" is the welcome's main button, above the sign-in form", () => {
  assert.match(welcome, /<button class="btn primary big" id="guestBtn"/);
  assert.ok(welcome.indexOf('id="guestBtn"') < welcome.indexOf('id="authForm"'));
});

test("the sample flat link sits right under it, then the quiet \"Have an account? Sign in\"", () => {
  const g = welcome.indexOf('id="guestBtn"'), s = welcome.indexOf('id="wcSample"'), a = welcome.indexOf('id="haveAcct"'), f = welcome.indexOf('id="authCard"');
  assert.ok(g < s && s < a && a < f, "guest, sample, have an account, form");
  assert.match(welcome, /<div class="authcard" id="authCard" hidden>/, "the form waits until it's asked for");
});

test("the welcome has one main button until the form is opened", () => {
  assert.equal((welcome.match(/class="btn primary/g) || []).length, 2, "the guest button and the form's own submit");
  assert.ok(welcome.indexOf('id="aSubmit"') > welcome.indexOf('id="authCard"'), "the form's button is inside the hidden card");
});
