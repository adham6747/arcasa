// Sends email through Resend (resend.com). Set RESEND_API_KEY and ARCASA_EMAIL_FROM in Netlify to turn it on.
// Without them, password reset says it isn't set up yet instead of pretending to send.

export function resendMailer({ apiKey, from, fetchImpl = fetch }) {
  return async ({ to, subject, text, html }) => {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Resend refused the email (${res.status}): ${detail.slice(0, 300)}`);
    }
  };
}

export function mailerFromEnv(env = process.env) {
  if (!env.RESEND_API_KEY || !env.ARCASA_EMAIL_FROM) return null;
  return resendMailer({ apiKey: env.RESEND_API_KEY, from: env.ARCASA_EMAIL_FROM });
}

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The reset email, in English or Arabic. */
export function resetEmail(link, lang = "en") {
  const ar = lang === "ar";
  const subject = ar ? "إعادة تعيين كلمة مرور أركاسا" : "Reset your Arcasa password";
  const lines = ar
    ? ["طلب أحدهم إعادة تعيين كلمة مرور حسابك في أركاسا.", "اضغط على الرابط لاختيار كلمة مرور جديدة. يعمل الرابط لمدة ساعة واحدة ولمرة واحدة فقط.", "إذا لم تطلب ذلك، تجاهل هذه الرسالة. كلمة مرورك لن تتغير."]
    : ["Someone asked to reset the password for your Arcasa account.", "Open the link to choose a new password. It works once, for one hour.", "If you didn't ask for this, ignore this email. Your password won't change."];
  const button = ar ? "اختر كلمة مرور جديدة" : "Choose a new password";
  const text = `${lines[0]}\n\n${lines[1]}\n${link}\n\n${lines[2]}\n`;
  const html = `<div dir="${ar ? "rtl" : "ltr"}" style="font:16px/1.5 system-ui,sans-serif;color:#222;max-width:480px">
<p>${escHtml(lines[0])}</p><p>${escHtml(lines[1])}</p>
<p><a href="${escHtml(link)}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#8C6A3E;color:#FBF7F0;text-decoration:none">${escHtml(button)}</a></p>
<p style="color:#666;font-size:14px">${escHtml(lines[2])}</p></div>`;
  return { subject, text, html };
}
