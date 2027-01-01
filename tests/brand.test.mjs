// Who makes Arcasa (public/js/brand.js): the footer, the About sheet and the privacy page show only what is filled in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { BRAND, brandLines } from "../public/js/brand.js";

test("the brand names the company and the city in English and Arabic", () => {
  for (const k of ["company", "city"]) {
    assert.ok(BRAND[k].en && BRAND[k].ar, `${k} needs both languages`);
    assert.match(BRAND[k].ar, /[\u0600-\u06FF]/, `${k}.ar is Arabic`);
  }
});

test("an empty value leaves its line out, so nothing shows a placeholder", () => {
  const out = brandLines("en", { company: { en: "Arcasa", ar: "أركاسا" }, city: { en: "", ar: "" }, email: "", whatsapp: "" });
  assert.deepEqual(out, { company: "Arcasa" });
  assert.deepEqual(brandLines("ar", { company: { en: "Arcasa", ar: "أركاسا" }, city: { en: "Abu Dhabi", ar: "أبوظبي" } }), { company: "أركاسا", city: "أبوظبي" });
});

test("an email becomes a mailto link, and anything that isn't an address is left out", () => {
  assert.deepEqual(brandLines("en", { email: "hello@example.com" }), { email: "hello@example.com", mailto: "mailto:hello@example.com" });
  for (const bad of ["[CONTACT EMAIL]", "hello", "a@b", "<x>@y.com", " "]) assert.equal(brandLines("en", { email: bad }).email, undefined, bad);
});

test("a WhatsApp number becomes a wa.me link with its digits only", () => {
  assert.deepEqual(brandLines("en", { whatsapp: "+971 50 123 4567" }), { whatsapp: "+971 50 123 4567", wa: "https://wa.me/971501234567" });
  assert.equal(brandLines("en", { whatsapp: "12345" }).wa, undefined, "too short to be a number");
});

test("no page or script ships a placeholder in square brackets", async () => {
  const pub = new URL("../public/", import.meta.url);
  const files = ["index.html", "privacy.html", ...(await readdir(new URL("js/", pub))).filter((f) => f.endsWith(".js")).map((f) => "js/" + f)];
  for (const f of files) {
    const src = await readFile(new URL(f, pub), "utf8");
    assert.doesNotMatch(src, /\[(CONTACT|COMPANY|CITY|WHATSAPP|EMAIL)[^\]]*\]/i, `${f} has a placeholder`);
  }
});
