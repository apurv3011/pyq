import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';

let server, base, db;
const mailer = { configured: false, send: async () => ({ delivered: false }) };

before(async () => {
  db = await newDb(); await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Preamble','t')`);
  await db.exec(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, source_hash, origin)
    VALUES (1,1,1,'Which body adopted the Preamble?','plain','{}','["a","b","c","d"]',0,'[]','h1','t')`);
  server = createApp(db, { config: { exposeDevCodes: false, forumAdmins: 'admin@example.com' }, mailer }).listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const jar = () => { let c = ''; return { set(r) { for (const x of r.headers.getSetCookie()) c = x.split(';')[0]; }, get: () => c }; };
async function call(path, cookies, { method = 'GET', body } = {}) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookies?.get() ? { cookie: cookies.get() } : {}) }, body: body ? JSON.stringify(body) : undefined });
  cookies?.set(r);
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function user(name, email) {
  const c = jar();
  const r = await call('/api/auth/signup', c, { method: 'POST', body: { name, identifier: email, password: 'Prelims2027', acceptTerms: true } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return c;
}

let admin, alice, bob;
test('setup: an admin from FORUM_ADMINS needs a verified email', async () => {
  admin = await user('Admin', 'admin@example.com');
  alice = await user('Alice', 'alice@example.com');
  bob = await user('Bob', 'bob@example.com');
  assert.equal((await call('/api/auth/me', admin)).body.user.role, 'user');
  await db.prepare("UPDATE users SET email_verified = 1 WHERE email = 'admin@example.com'").run();
  assert.equal((await call('/api/auth/me', admin)).body.user.role, 'admin');
  assert.equal((await call('/api/auth/me', alice)).body.user.role, 'user');
});

let tid, opener, reply;
test('threads: create, list, read, reply', async () => {
  assert.equal((await call('/api/forum/threads', alice, { method: 'POST', body: { category: 'question', title: 'Nope nope', body: 'x y' } })).status, 400);
  assert.equal((await call('/api/forum/threads', alice, { method: 'POST', body: { category: 'strategy', title: 'Hi', body: 'x y' } })).status, 400);
  const r = await call('/api/forum/threads', alice, { method: 'POST', body: { category: 'strategy', title: 'How many hours a day?', body: 'I study six hours.\nIs that enough?' } });
  assert.equal(r.status, 201);
  tid = r.body.id;
  assert.equal((await call(`/api/forum/threads/${tid}/posts`, bob, { method: 'POST', body: { body: 'Quality over hours.' } })).status, 201);

  const list = (await call('/api/forum/threads?category=strategy', bob)).body;
  assert.equal(list.total, 1);
  assert.equal(list.items[0].postCount, 2);
  assert.equal(list.items[0].author.username.length > 0, true);
  assert.match(list.items[0].excerpt, /six hours/);
  assert.equal((await call('/api/forum/threads?q=hours', bob)).body.total, 1);
  assert.equal((await call('/api/forum/threads?q=zzz', bob)).body.total, 0);

  const t = (await call(`/api/forum/threads/${tid}`, bob)).body;
  assert.equal(t.posts.length, 2);
  [opener, reply] = t.posts;
  assert.equal(opener.mine, false);
  assert.equal(reply.mine, true);
  assert.equal(t.question, null);
  const cats = (await call('/api/forum/categories', bob)).body;
  assert.equal(cats.find((c) => c.slug === 'strategy').count, 1);
});

test('votes: one per user, not on your own post, score rolls up to the thread', async () => {
  assert.equal((await call(`/api/forum/posts/${opener.id}/vote`, alice, { method: 'PUT' })).status, 400);
  assert.deepEqual((await call(`/api/forum/posts/${opener.id}/vote`, bob, { method: 'PUT' })).body, { score: 1, voted: true });
  assert.deepEqual((await call(`/api/forum/posts/${opener.id}/vote`, bob, { method: 'PUT' })).body, { score: 1, voted: true });
  assert.equal((await call(`/api/forum/threads/${tid}`, bob)).body.posts[0].voted, true);
  assert.equal((await call('/api/forum/threads?sort=top', bob)).body.items[0].score, 1);
  assert.deepEqual((await call(`/api/forum/posts/${opener.id}/vote`, bob, { method: 'DELETE' })).body, { score: 0, voted: false });
});

test('edit and delete: only your own post; deleted posts lose their author and text', async () => {
  assert.equal((await call(`/api/forum/posts/${reply.id}`, alice, { method: 'PATCH', body: { body: 'hacked' } })).status, 403);
  assert.equal((await call(`/api/forum/posts/${reply.id}`, bob, { method: 'PATCH', body: { body: 'Quality beats hours.' } })).status, 200);
  let t = (await call(`/api/forum/threads/${tid}`, alice)).body;
  assert.equal(t.posts[1].body, 'Quality beats hours.');
  assert.ok(t.posts[1].editedAt);
  assert.equal((await call(`/api/forum/posts/${reply.id}`, alice, { method: 'DELETE' })).status, 403);
  assert.equal((await call(`/api/forum/posts/${reply.id}`, bob, { method: 'DELETE' })).status, 200);
  t = (await call(`/api/forum/threads/${tid}`, alice)).body;
  assert.equal(t.posts[1].deleted, true);
  assert.equal(t.posts[1].body, '');
  assert.equal(t.posts[1].author, null);
});

test('question discussion: created by the first post, sorted by votes, disputes reach moderators', async () => {
  assert.deepEqual((await call('/api/forum/questions/1', alice)).body.thread, null);
  assert.equal((await call('/api/forum/questions/999/posts', alice, { method: 'POST', body: { body: 'hello there' } })).status, 404);
  const a = await call('/api/forum/questions/1/posts', alice, { method: 'POST', body: { body: 'The Constituent Assembly.' } });
  assert.equal(a.status, 201);
  const d = await call('/api/forum/questions/1/posts', bob, { method: 'POST', body: { body: 'The key says (a) but it should be (b).', dispute: true } });
  assert.equal(d.body.threadId, a.body.threadId);
  await call(`/api/forum/posts/${d.body.id}/vote`, alice, { method: 'PUT' });
  const r = (await call('/api/forum/questions/1', alice)).body;
  assert.equal(r.thread.postCount, 2);
  assert.deepEqual(r.posts.map((p) => [p.id, p.kind]), [[d.body.id, 'dispute'], [a.body.id, 'post']]);
  const t = (await call(`/api/forum/threads/${a.body.threadId}`, alice)).body;
  assert.equal(t.thread.category, 'question');
  assert.match(t.thread.title, /Preamble/);
  assert.deepEqual(t.question, { id: 1, stem: 'Which body adopted the Preamble?', attempted: false });

  assert.equal((await call('/api/forum/mod', alice)).status, 403);
  const m = (await call('/api/forum/mod', admin)).body;
  assert.deepEqual(m.disputes.map((x) => x.postId), [d.body.id]);
  assert.equal(m.disputes[0].questionId, 1);
  await call(`/api/forum/mod/disputes/${d.body.id}`, admin, { method: 'POST' });
  assert.equal((await call('/api/forum/mod', admin)).body.disputes.length, 0);
});

test('reports and hiding: moderators see the queue, hidden posts are blanked for everyone else', async () => {
  assert.equal((await call(`/api/forum/posts/${opener.id}/report`, alice, { method: 'POST', body: { reason: 'mine' } })).status, 400);
  await call(`/api/forum/posts/${opener.id}/report`, bob, { method: 'POST', body: { reason: 'spam link' } });
  await call(`/api/forum/posts/${opener.id}/report`, bob, { method: 'POST', body: { reason: 'again' } });   // once per user
  let m = (await call('/api/forum/mod', admin)).body;
  assert.equal(m.reports.length, 1);
  assert.equal(m.reports[0].reports, 1);
  assert.deepEqual(m.reports[0].reasons, ['spam link']);
  await call(`/api/forum/mod/reports/${opener.id}`, admin, { method: 'POST', body: { action: 'hide' } });
  m = (await call('/api/forum/mod', admin)).body;
  assert.equal(m.reports.length, 0);
  const asBob = (await call(`/api/forum/threads/${tid}`, bob)).body.posts[0];
  assert.equal(asBob.hidden, true);
  assert.equal(asBob.body, '');
  assert.match((await call(`/api/forum/threads/${tid}`, admin)).body.posts[0].body, /six hours/);
  assert.equal((await call(`/api/forum/posts/${opener.id}`, alice, { method: 'PATCH', body: { body: 'sneaky edit' } })).status, 403);
  await call(`/api/forum/posts/${opener.id}/hidden`, admin, { method: 'PUT', body: { hidden: false } });
  assert.match((await call(`/api/forum/threads/${tid}`, bob)).body.posts[0].body, /six hours/);
});

test('roles: admins appoint moderators, who can lock, pin and hide threads', async () => {
  assert.equal((await call('/api/forum/mod/roles', alice, { method: 'PUT', body: { username: 'bob', role: 'moderator' } })).status, 403);
  const bobName = (await call('/api/auth/me', bob)).body.user.username;
  assert.equal((await call('/api/forum/mod/roles', admin, { method: 'PUT', body: { username: 'nobody_here', role: 'moderator' } })).status, 404);
  assert.equal((await call('/api/forum/mod/roles', admin, { method: 'PUT', body: { username: '@' + bobName, role: 'moderator' } })).status, 200);
  assert.equal((await call('/api/auth/me', bob)).body.user.role, 'moderator');
  assert.ok((await call('/api/forum/mod', admin)).body.moderators.some((u) => u.username === bobName));

  assert.equal((await call(`/api/forum/threads/${tid}`, alice, { method: 'PUT', body: { locked: true } })).status, 403);
  assert.equal((await call(`/api/forum/threads/${tid}`, bob, { method: 'PUT', body: { locked: true, pinned: true } })).body.locked, true);
  assert.equal((await call(`/api/forum/threads/${tid}/posts`, alice, { method: 'POST', body: { body: 'still here?' } })).status, 403);
  assert.equal((await call(`/api/forum/threads/${tid}`, alice, { method: 'PUT', body: { title: 'How many hours, really?' } })).body.title, 'How many hours, really?');

  await call(`/api/forum/threads/${tid}`, bob, { method: 'PUT', body: { hidden: true } });
  assert.equal((await call(`/api/forum/threads/${tid}`, alice)).status, 404);
  assert.equal((await call('/api/forum/threads?category=strategy', alice)).body.total, 0);
  assert.equal((await call('/api/forum/threads?category=strategy', bob)).body.total, 1);

  await call('/api/forum/mod/roles', admin, { method: 'PUT', body: { username: bobName, role: 'user' } });
  assert.equal((await call('/api/forum/mod', bob)).status, 403);
});

test('posting too fast is slowed down', async () => {
  const carol = await user('Carol', 'carol@example.com');
  for (let i = 0; i < 3; i++) assert.equal((await call('/api/forum/threads', carol, { method: 'POST', body: { category: 'doubts', title: `Doubt number ${i}`, body: 'help me' } })).status, 201);
  const few = (await call('/api/forum/threads?limit=2', carol)).body;
  assert.equal(few.items.length, 2);
  assert.ok(few.total >= 3);
  const r = await call('/api/forum/threads', carol, { method: 'POST', body: { category: 'doubts', title: 'Doubt number 4', body: 'help me' } });
  assert.equal(r.status, 429);
  assert.match(r.body.message, /3 threads/);
});

test('tags: cleaned on create, filterable, editable by the author, counted', async () => {
  const dave = await user('Dave', 'dave@example.com');
  const r = await call('/api/forum/threads', dave, { method: 'POST', body: { category: 'doubts', title: 'Finance Commission basics', body: 'which article?', tags: '#Polity, art-280 polity x !!! a-b c d e f' } });
  assert.equal(r.status, 201);
  const t = (await call(`/api/forum/threads/${r.body.id}`, dave)).body.thread;
  assert.deepEqual(t.tags, ['polity', 'art-280', 'a-b']);
  assert.equal((await call('/api/forum/threads?tag=polity', bob)).body.total, 1);
  assert.equal((await call('/api/forum/threads?tag=%23POLITY', bob)).body.total, 1);
  assert.equal((await call('/api/forum/threads?tag=art', bob)).body.total, 0);      // whole tags only
  assert.equal((await call('/api/forum/threads?q=art-280', bob)).body.total, 1);    // search looks at tags too
  assert.equal((await call(`/api/forum/threads/${r.body.id}`, bob, { method: 'PUT', body: { tags: 'spam' } })).status, 403);
  assert.deepEqual((await call(`/api/forum/threads/${r.body.id}`, dave, { method: 'PUT', body: { tags: ['economy', 'polity'] } })).body.tags, ['economy', 'polity']);
  const tags = (await call('/api/forum/tags', bob)).body;
  assert.deepEqual(tags.find((x) => x.tag === 'polity'), { tag: 'polity', count: 1 });
  const byDave = (await call(`/api/forum/threads?user=${t.author.username}`, bob)).body;
  assert.equal(byDave.total, 1);
});

let rtid, rpost;
test('reactions: listed emoji only, one of each per person, shown on the post', async () => {
  const eve = await user('Eve', 'eve@example.com');
  rtid = (await call('/api/forum/threads', eve, { method: 'POST', body: { category: 'resources', title: 'Best map atlas?', body: 'Oxford or Orient?' } })).body.id;
  rpost = (await call(`/api/forum/threads/${rtid}/posts`, bob, { method: 'POST', body: { body: 'Orient Blackswan.' } })).body.id;
  const id = rpost, tid = rtid;
  assert.equal((await call(`/api/forum/posts/${id}/reactions`, alice, { method: 'PUT', body: { emoji: '💩' } })).status, 400);
  await call(`/api/forum/posts/${id}/reactions`, alice, { method: 'PUT', body: { emoji: '🔥' } });
  await call(`/api/forum/posts/${id}/reactions`, alice, { method: 'PUT', body: { emoji: '🔥' } });
  const r = await call(`/api/forum/posts/${id}/reactions`, admin, { method: 'PUT', body: { emoji: '🔥' } });
  assert.deepEqual(r.body.reactions, [{ emoji: '🔥', count: 2, mine: true }]);
  await call(`/api/forum/posts/${id}/reactions`, alice, { method: 'PUT', body: { emoji: '👍' } });
  const post = (await call(`/api/forum/threads/${tid}`, alice)).body.posts.find((p) => p.id === id);
  assert.deepEqual(post.reactions, [{ emoji: '👍', count: 1, mine: true }, { emoji: '🔥', count: 2, mine: true }]);
  const off = await call(`/api/forum/posts/${id}/reactions`, alice, { method: 'PUT', body: { emoji: '🔥', on: false } });
  assert.deepEqual(off.body.reactions, [{ emoji: '👍', count: 1, mine: true }, { emoji: '🔥', count: 1, mine: false }]);
});

test('comments: added under a post, deleted by their author or a moderator', async () => {
  const id = rpost, tid = rtid;
  assert.equal((await call(`/api/forum/posts/${id}/comments`, alice, { method: 'POST', body: { body: '   ' } })).status, 400);
  const c1 = (await call(`/api/forum/posts/${id}/comments`, alice, { method: 'POST', body: { body: 'Agreed @bob 👍' } })).body.id;
  const c2 = (await call(`/api/forum/posts/${id}/comments`, admin, { method: 'POST', body: { body: 'Second' } })).body.id;
  assert.ok(c1 > 0 && c2 > c1, 'comments get real ids (PostgreSQL needs RETURNING id)');
  let post = (await call(`/api/forum/threads/${tid}`, bob)).body.posts.find((p) => p.id === id);
  assert.deepEqual(post.comments.map((c) => [c.body, c.mine]), [['Agreed @bob 👍', false], ['Second', false]]);
  assert.equal((await call(`/api/forum/comments/${c1}`, bob, { method: 'DELETE' })).status, 403);
  assert.equal((await call(`/api/forum/comments/${c1}`, alice, { method: 'DELETE' })).status, 200);
  assert.equal((await call(`/api/forum/comments/${c2}`, admin, { method: 'DELETE' })).status, 200);
  post = (await call(`/api/forum/threads/${tid}`, bob)).body.posts.find((p) => p.id === id);
  assert.equal(post.comments.length, 0);
});

test('people: public profile by username, case-insensitive', async () => {
  const me = (await call('/api/auth/me', bob)).body.user;
  const r = await call(`/api/users/${me.username.toUpperCase()}`, alice);
  assert.equal(r.status, 200);
  assert.equal(r.body.username, me.username);
  assert.equal(r.body.me, false);
  assert.equal(typeof r.body.stats.posts, 'number');
  assert.equal(r.body.email, undefined);
  assert.equal((await call(`/api/users/${me.username}`, bob)).body.me, true);
  assert.equal((await call('/api/users/nobody_here', bob)).status, 404);
});
