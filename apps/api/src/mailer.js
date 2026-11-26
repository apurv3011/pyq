/** Sends verification / reset codes. With SMTP_URL set it sends real mail; without it the message is printed to the server log (development only). */
export function createMailer({ smtpUrl = '', from = 'QuestionHour <no-reply@localhost>' } = {}) {
  let transport = null;
  return {
    configured: Boolean(smtpUrl),
    async send(to, subject, text) {
      if (!smtpUrl) {
        console.log(`[mail:dev] to=${to} subject="${subject}"\n${text}\n`);
        return { delivered: false };
      }
      transport ??= (await import('nodemailer')).default.createTransport(smtpUrl);
      await transport.sendMail({ from, to, subject, text });
      return { delivered: true };
    },
  };
}
