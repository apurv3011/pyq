import test from 'node:test';
import assert from 'node:assert/strict';
import { smtpOptions, createMailer } from '../src/mailer.js';

test('SMTP_URL wins over the split settings', () => {
  assert.equal(smtpOptions({ smtpUrl: 'smtps://u:p@h', host: 'other' }), 'smtps://u:p@h');
});

test('split settings: scheme stripped, 465 is TLS, app-password spaces removed', () => {
  assert.deepEqual(smtpOptions({ host: 'https://smtp.gmail.com/', port: '465', user: 'a@gmail.com', pass: 'abcd efgh ijkl mnop' }),
    { host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: 'a@gmail.com', pass: 'abcdefghijklmnop' } });
  assert.equal(smtpOptions({ host: 'smtp.example.com', port: '587' }).secure, false);
  assert.equal(smtpOptions({}), null);
});

test('mailer sends through the transport, from defaults to the SMTP user', async () => {
  const sent = [];
  const m = createMailer({ user: 'a@gmail.com', transport: { sendMail: async (o) => sent.push(o) } });
  assert.equal(m.configured, true);
  await m.send('b@x.com', 'Hi', 'code 123456', '<b>123456</b>');
  assert.equal(sent[0].from, 'QuestionHour <a@gmail.com>');
  assert.equal(sent[0].html, '<b>123456</b>');
});
