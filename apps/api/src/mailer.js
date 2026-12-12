/**
 * Sends verification / reset codes through nodemailer.
 * Configure either SMTP_URL (smtps://user:pass@host) or SMTP_HOST + SMTP_PORT + SMTP_USER + SMTP_PASS.
 * With neither set, the message is printed to the server log (development only).
 */
export function smtpOptions({ smtpUrl = '', host = '', port = '', user = '', pass = '', secure } = {}) {
  if (smtpUrl) return smtpUrl;
  // Tolerate "https://smtp.gmail.com" or "smtp.gmail.com/" in the env file.
  host = String(host).trim().replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  if (!host) return null;
  const p = Number(port) || 587;
  return {
    host, port: p,
    secure: secure ?? p === 465,          // 465 = implicit TLS; 587/25 upgrade with STARTTLS
    ...(user ? { auth: { user, pass: String(pass).replace(/\s+/g, '') } } : {}),   // Gmail app passwords are shown with spaces
  };
}

export function createMailer({ from, transport: injected, ...smtp } = {}) {
  const opts = smtpOptions(smtp);
  from ||= smtp.user ? `QuestionHour <${smtp.user}>` : 'QuestionHour <no-reply@localhost>';
  let transport = injected ?? null;
  return {
    configured: Boolean(opts || injected),
    async send(to, subject, text, html) {
      if (!opts && !injected) {
        console.log(`[mail:dev] to=${to} subject="${subject}"\n${text}\n`);
        return { delivered: false };
      }
      transport ??= (await import('nodemailer')).default.createTransport(opts);
      await transport.sendMail({ from, to, subject, text, ...(html ? { html } : {}) });
      return { delivered: true };
    },
  };
}

/** Plain HTML body for a one-time code email. */
export function codeEmailHtml(heading, code, note) {
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#1f2328">
  <h2 style="margin:0 0 12px;font-size:18px">${heading}</h2>
  <p style="margin:0 0 16px">Enter this code in QuestionHour:</p>
  <div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:12px 16px;background:#f3f4f6;border-radius:8px;text-align:center">${code}</div>
  <p style="margin:16px 0 0;font-size:13px;color:#57606a">${note}</p>
</div>`;
}
