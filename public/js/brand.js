// Who makes Arcasa and how to reach them: the one place the footer, the About sheet and the privacy page read from.
// Leave a value empty and its line is hidden, so nothing ever shows a placeholder.
export const BRAND = {
  company: { en: "Arcasa", ar: "أركاسا" },
  city: { en: "Abu Dhabi", ar: "أبوظبي" },
  email: "", // the contact address, for example "hello@example.com"
  whatsapp: "", // the WhatsApp number with its country code, for example "+971 50 123 4567"
};

const pick = (v, lang) => (v && typeof v === "object" ? v[lang] || v.en || "" : v || "").trim();

/** The brand in one language, with empty values left out:
    { company, city, email, mailto, whatsapp (the number as written), wa (its wa.me link) }. */
export function brandLines(lang = "en", b = BRAND) {
  const out = {};
  const company = pick(b.company, lang), city = pick(b.city, lang), email = pick(b.email, lang);
  if (company) out.company = company;
  if (city) out.city = city;
  if (/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) { out.email = email; out.mailto = "mailto:" + email; }
  const digits = String(b.whatsapp || "").replace(/\D/g, "");
  if (digits.length >= 8) { out.whatsapp = String(b.whatsapp).trim(); out.wa = "https://wa.me/" + digits; }
  return out;
}
