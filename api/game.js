// FocusPets Ad Quiz – game server.
// Every phone and the host screen talk to this one endpoint over plain HTTPS (POST /api/game),
// so the game works on any network that can open a website. State lives in Upstash Redis.
import { randomInt } from 'node:crypto';
import { QUESTIONS, SECONDS } from '../lib/quiz.js';

const T = SECONDS * 1000;
const TTL = 8 * 3600;            // keys expire 8 h after the last write
const ACTIVE_MS = 15000;         // a player counts as "here" if they polled in the last 15 s
const TAKEOVER_IDLE_MS = 10 * 60e3;
const HOST_PIN = process.env.HOST_PIN || '';
const RURL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const RTOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const PETS = ['fox', 'cat', 'capybara', 'panda', 'axolotl', 'dragon'];

/* ---------------- redis ---------------- */
async function redis(cmds) {
  const r = await fetch(RURL + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + RTOK, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds.map(c => c.map(String))),
  });
  if (!r.ok) throw new Error('redis http ' + r.status);
  const out = await r.json();
  return out.map(x => { if (x.error) throw new Error('redis ' + x.error); return x.result; });
}
const keys = room => ({
  g: `fq:${room}:g`, p: `fq:${room}:p`, s: `fq:${room}:s`,
  a: (g) => `fq:${room}:a:${g.round}:${g.qi}`,
  lock: (g) => `fq:${room}:l:${g.round}:${g.qi}`,
});
const J = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const hobj = arr => { const o = {}; if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) o[arr[i]] = arr[i + 1]; return o; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- helpers ---------------- */
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rid = n => Array.from({ length: n }, () => ALPHA[randomInt(ALPHA.length)]).join('');
const okPid = s => /^[a-z0-9]{8,24}$/.test(String(s || '')) ? String(s) : null;
const okKey = s => /^[a-z0-9]{8,40}$/.test(String(s || '')) ? String(s) : null;
function cleanName(s) {
  s = String(s || '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯<>]/g, '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, 16).join('') || 'Player';
}
function makeOrder() {
  return QUESTIONS.map(x => {
    const idx = x.o.map((_, i) => i);
    if (!x.tf) for (let i = idx.length - 1; i > 0; i--) { const j = randomInt(i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return { text: x.q, opts: idx.map(i => x.o[i]), correct: idx.indexOf(x.a), why: x.why, tf: !!x.tf };
  });
}
const newGame = (hostKey, round = 1, banned = []) => ({
  v: 2, phase: 'lobby', qi: -1, order: makeOrder(), hostKey, banned, round,
  ranks: {}, count: 0, code: null, winner: null, qStart: 0, deadline: 0, dist: null, updated: Date.now(),
});
const effPhase = (g, now) => g.phase === 'q' ? (now < g.qStart ? 'ready' : 'question') : g.phase;
const sorted = players => players.slice().sort((a, b) => b.score - a.score || a.ms - b.ms || a.joined - b.joined);
function setRanks(g, players) {
  const s = sorted(players); g.ranks = {}; s.forEach((p, i) => { g.ranks[p.id] = i + 1; }); g.count = s.length; return s;
}
async function saveG(k, g, extra = []) { g.updated = Date.now(); await redis([['SET', k.g, JSON.stringify(g), 'EX', TTL], ...extra]); }
async function loadG(k) { return J((await redis([['GET', k.g]]))[0]); }

/* ---------------- game flow ---------------- */
async function finalize(k, g) {
  // exactly one caller scores a question
  const [got] = await redis([['SET', k.lock(g), '1', 'NX', 'EX', '300']]);
  if (got !== 'OK') { await sleep(200); return (await loadG(k)) || g; }
  const [pa, aa] = await redis([['HGETALL', k.p], ['HGETALL', k.a(g)]]);
  const players = Object.values(hobj(pa)).map(J).filter(Boolean);
  const answers = hobj(aa), q = g.order[g.qi];
  g.dist = q.opts.map(() => 0);
  const upd = [];
  for (const p of players) {
    const a = J(answers[p.id]);
    if (a && a.choice >= 0 && a.choice < g.dist.length) g.dist[a.choice]++;
    if (a && a.choice === q.correct) {
      const pts = Math.round(1000 * (1 - Math.min(a.ms, T) / T / 2));
      p.score += pts; p.correct++; p.streak++; p.ms += a.ms;
      p.last = { qi: g.qi, round: g.round, choice: a.choice, correct: true, points: pts };
    } else {
      p.streak = 0;
      p.last = { qi: g.qi, round: g.round, choice: a ? a.choice : null, correct: false, points: 0 };
    }
    upd.push(p.id, JSON.stringify(p));
  }
  setRanks(g, players);
  g.phase = 'reveal';
  await saveG(k, g, upd.length ? [['HSET', k.p, ...upd], ['EXPIRE', k.p, TTL]] : []);
  return g;
}
async function finish(k, g) {
  if (g.phase === 'final') return g;
  const [pa] = await redis([['HGETALL', k.p]]);
  const s = setRanks(g, Object.values(hobj(pa)).map(J).filter(Boolean));
  g.winner = s[0] && s[0].score > 0 ? s[0].id : null;
  g.code = g.winner ? `FP-${rid(4)}-${rid(4)}` : null;
  g.phase = 'final';
  await saveG(k, g);
  return g;
}
function nextQuestion(g) {
  g.qi++; g.dist = null;
  if (g.qi >= g.order.length) return false;
  const now = Date.now();
  g.phase = 'q'; g.qStart = now + 3500; g.deadline = g.qStart + T;
  return true;
}
// lazy timer: whoever reads after the deadline closes the question
async function tick(k, g) {
  if (g && g.phase === 'q' && Date.now() >= g.deadline + 250) return { g: await finalize(k, g), changed: true };
  return { g, changed: false };
}

/* ---------------- views ---------------- */
function playerView(g, p, my, now) {
  const eff = effPhase(g, now);
  const v = { phase: eff, qi: g.qi, round: g.round, total: g.order.length, seconds: SECONDS,
    name: p.name, pet: p.pet, score: p.score, level: Math.min(3, Math.floor(p.correct / 3)), players: g.count };
  if (g.phase === 'q') {
    const q = g.order[g.qi];
    v.q = { text: q.text, opts: q.opts, tf: q.tf };
    v.startsIn = Math.max(0, g.qStart - now); v.remaining = Math.max(0, g.deadline - now);
    v.answered = my ? my.choice : null;
  }
  if (eff === 'reveal' || eff === 'board') {
    const q = g.order[g.qi];
    const l = p.last && p.last.qi === g.qi && p.last.round === g.round ? p.last : null;
    v.result = { answered: !!(l && l.choice != null), correct: !!(l && l.correct), points: l ? l.points : 0,
      right: q.opts[q.correct], streak: p.streak, rank: g.ranks[p.id] || g.count,
      grew: !!(l && l.correct && p.correct % 3 === 0 && p.correct <= 9) };
  }
  if (eff === 'final') {
    const w = g.winner === p.id;
    v.final = { rank: g.ranks[p.id] || g.count, winner: w, code: w ? g.code : null, correct: p.correct };
  }
  return v;
}
async function hostState(k, g) {
  const cmds = [['HGETALL', k.p], ['HGETALL', k.s]];
  if (g.phase === 'q') cmds.push(['HLEN', k.a(g)]);
  const [pa, sa, n] = await redis(cmds);
  const now = Date.now(), seen = hobj(sa);
  const players = Object.values(hobj(pa)).map(J).filter(Boolean).map(p => ({
    id: p.id, name: p.name, pet: p.pet, score: p.score, joined: p.joined, ms: p.ms,
    online: now - Number(seen[p.id] || 0) < ACTIVE_MS,
    delta: p.last && p.last.qi === g.qi && p.last.round === g.round ? p.last.points : 0,
  }));
  const { hostKey, ...pub } = g;
  return { host: true, g: pub, players, answered: Number(n || 0) };
}
// close the question early once every player who is here has answered
async function maybeEndEarly(k, g, answeredCount, seenHash) {
  if (g.phase !== 'q' || Date.now() < g.qStart) return g;
  const now = Date.now();
  const active = Object.entries(hobj(seenHash)).filter(([id, t]) => now - Number(t) < ACTIVE_MS && !g.banned.includes(id)).length;
  if (active > 0 && answeredCount >= active) return finalize(k, g);
  return g;
}

/* ---------------- actions ---------------- */
const A = {
  async join(room, b) {
    const k = keys(room), pid = okPid(b.pid); if (!pid) return { error: 'pid' };
    const [gs, pa] = await redis([['GET', k.g], ['HGETALL', k.p]]);
    const g = J(gs);
    if (!g) return { waiting: true };
    if (g.banned.includes(pid)) return { removed: true };
    const all = hobj(pa);
    let p = J(all[pid]);
    const pet = PETS.includes(b.pet) ? b.pet : 'fox';
    if (!p) {
      const names = Object.values(all).map(J).filter(Boolean).map(x => x.name.toLowerCase());
      let name = cleanName(b.name), base = name, n = 2;
      while (names.includes(name.toLowerCase())) name = [...base].slice(0, 13).join('') + ' ' + n++;
      p = { id: pid, name, pet, score: 0, correct: 0, streak: 0, ms: 0, last: null, joined: Date.now() };
    } else if (g.phase === 'lobby') p.pet = pet;
    await redis([['HSET', k.p, pid, JSON.stringify(p)], ['HSET', k.s, pid, Date.now()], ['EXPIRE', k.p, TTL], ['EXPIRE', k.s, TTL]]);
    return { view: playerView(g, p, null, Date.now()) };
  },

  async poll(room, b) {
    const k = keys(room), pid = okPid(b.pid); if (!pid) return { error: 'pid' };
    const [gs, ps] = await redis([['GET', k.g], ['HGET', k.p, pid]]);
    let g = J(gs), p = J(ps);
    if (!g) return { waiting: true };
    if (g.banned.includes(pid)) return { removed: true };
    if (!p) return { gone: true };
    const t = await tick(k, g); g = t.g;
    const extra = [];
    if (t.changed) extra.push(['HGET', k.p, pid]);
    if (b.beat) extra.push(['HSET', k.s, pid, Date.now()], ['EXPIRE', k.s, TTL]);
    if (g.phase === 'q') extra.push(['HGET', k.a(g), pid]);
    let my = null;
    if (extra.length) {
      const r = await redis(extra);
      if (t.changed) p = J(r[0]) || p;
      if (g.phase === 'q') my = J(r[r.length - 1]);
    }
    return { view: playerView(g, p, my, Date.now()) };
  },

  async answer(room, b) {
    const k = keys(room), pid = okPid(b.pid); if (!pid) return { error: 'pid' };
    const [gs, ps] = await redis([['GET', k.g], ['HGET', k.p, pid]]);
    let g = J(gs); const p = J(ps);
    if (!g) return { waiting: true };
    if (!p) return { gone: true };
    const now = Date.now(), choice = Number(b.choice);
    if (g.phase !== 'q' || Number(b.qi) !== g.qi || now < g.qStart - 500 || now > g.deadline + 1500
        || !Number.isInteger(choice) || choice < 0 || choice >= g.order[g.qi].opts.length) {
      return { view: playerView(g, p, null, now), late: true };
    }
    const ms = Math.round(Math.max(0, Math.min(Number(b.ms) || 0, now - g.qStart, T)));
    const ka = k.a(g);
    const [, , n, seen, mine] = await redis([
      ['HSETNX', ka, pid, JSON.stringify({ choice, ms })], ['HSET', k.s, pid, now],
      ['HLEN', ka], ['HGETALL', k.s], ['HGET', ka, pid], ['EXPIRE', ka, TTL],
    ]);
    g = await maybeEndEarly(k, g, Number(n), seen);
    return { view: playerView(g, p, J(mine), Date.now()) };
  },

  async 'host-open'(room, b) {
    const k = keys(room), hostKey = okKey(b.hostKey); if (!hostKey) return { error: 'key' };
    let g = await loadG(k);
    if (!g) { g = newGame(hostKey); await saveG(k, g); return hostState(k, g); }
    if (g.hostKey === hostKey) return hostState(k, g);
    const idle = Date.now() - g.updated > TAKEOVER_IDLE_MS;
    const canTake = g.phase === 'lobby' || g.phase === 'final' || idle || (!!HOST_PIN && b.pin === HOST_PIN);
    if (b.takeover && canTake) { g.hostKey = hostKey; await saveG(k, g); return hostState(k, g); }
    return { busy: true, canTake, pinRequired: !!HOST_PIN && !canTake };
  },

  async 'host-poll'(room, b) {
    const k = keys(room);
    let g = await loadG(k);
    if (!g) return { missing: true };
    if (g.hostKey !== b.hostKey) return { busy: true, canTake: g.phase === 'lobby' || g.phase === 'final' };
    g = (await tick(k, g)).g;
    if (g.phase === 'q' && Date.now() >= g.qStart) {
      const [n, seen] = await redis([['HLEN', k.a(g)], ['HGETALL', k.s]]);
      g = await maybeEndEarly(k, g, Number(n), seen);
    }
    return hostState(k, g);
  },

  async 'host-act'(room, b) {
    const k = keys(room);
    let g = await loadG(k);
    if (!g) return { missing: true };
    if (g.hostKey !== b.hostKey) return { busy: true, canTake: g.phase === 'lobby' || g.phase === 'final' };
    const now = Date.now(), eff = effPhase(g, now);
    switch (b.act) {
      case 'start':
        if (g.phase === 'lobby') { g.qi = -1; nextQuestion(g); await saveG(k, g); }
        break;
      case 'skip':
        if (eff === 'ready') { g.qStart = now; g.deadline = now + T; await saveG(k, g); }
        break;
      case 'end':
        if (g.phase === 'q') g = await finalize(k, g);
        break;
      case 'board':
        if (g.phase === 'reveal') { g.phase = 'board'; await saveG(k, g); }
        break;
      case 'next':
        if (g.phase === 'board' || g.phase === 'reveal') {
          if (nextQuestion(g)) await saveG(k, g); else g = await finish(k, g);
        }
        break;
      case 'again': { // same players, scores back to zero
        const [pa] = await redis([['HGETALL', k.p]]);
        const upd = [];
        for (const p of Object.values(hobj(pa)).map(J).filter(Boolean)) {
          Object.assign(p, { score: 0, correct: 0, streak: 0, ms: 0, last: null });
          upd.push(p.id, JSON.stringify(p));
        }
        g = newGame(g.hostKey, g.round + 1, g.banned);
        await saveG(k, g, upd.length ? [['HSET', k.p, ...upd]] : []);
        break;
      }
      case 'reset': // brand-new game, everyone joins again
        g = newGame(g.hostKey, g.round + 1);
        await saveG(k, g, [['DEL', k.p], ['DEL', k.s]]);
        break;
      case 'kick': {
        const pid = okPid(b.pid);
        if (pid && !g.banned.includes(pid)) { g.banned.push(pid); await saveG(k, g, [['HDEL', k.p, pid], ['HDEL', k.s, pid]]); }
        break;
      }
    }
    return hostState(k, g);
  },
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!RURL || !RTOK) return res.status(503).json({ error: 'database not connected' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  b = b && typeof b === 'object' ? b : {};
  const room = String(b.room || '').toUpperCase();
  if (!/^[A-Z0-9]{3,12}$/.test(room)) return res.status(400).json({ error: 'room' });
  const fn = Object.hasOwn(A, b.a) ? A[b.a] : null;
  if (!fn) return res.status(400).json({ error: 'action' });
  try {
    const out = await fn(room, b);
    res.status(out && out.error ? 400 : 200).json({ ...out, now: Date.now() });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server' });
  }
}
