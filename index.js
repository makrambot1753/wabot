import * as B from '@whiskeysockets/baileys';
const makeWASocket = B.default?.default || B.default || B.makeWASocket;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage, Browsers } = B.useMultiFileAuthState ? B : B.default;
import pino from 'pino';
import fs from 'fs';
import { execFile } from 'child_process';
import os from 'os';
import path from 'path';

import http from 'http';
import { execFileSync } from 'child_process';
const HF_TOKEN = process.env.HF_TOKEN || '';
const HF_DATASET = process.env.HF_DATASET || '';
const SELF_URL = process.env.SELF_URL || '';
async function restoreState() {
  if (!HF_TOKEN || !HF_DATASET || fs.existsSync('auth/creds.json')) return;
  try {
    const r = await fetch('https://huggingface.co/datasets/' + HF_DATASET + '/resolve/main/state.tgz', { headers: { authorization: 'Bearer ' + HF_TOKEN } });
    if (!r.ok) throw new Error('status ' + r.status);
    fs.writeFileSync('/tmp/state.tgz', Buffer.from(await r.arrayBuffer()));
    execFileSync('tar', ['xzf', '/tmp/state.tgz']);
    console.log('STATE RESTORED');
  } catch (e) { console.error('restore failed', e.message); }
}
let backupTimer = null;
function scheduleBackup() {
  if (!HF_TOKEN || !HF_DATASET) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(async () => {
    try {
      execFileSync('tar', ['czf', '/tmp/state.tgz', 'auth', 'stickers']);
      const { uploadFile } = await import('@huggingface/hub');
      await uploadFile({ repo: { type: 'dataset', name: HF_DATASET }, credentials: { accessToken: HF_TOKEN }, file: { path: 'state.tgz', content: new Blob([fs.readFileSync('/tmp/state.tgz')]) }, commitTitle: 'state backup' });
      console.log('STATE BACKED UP');
    } catch (e) { console.error('backup failed', e.message); }
  }, 30000);
}
if (process.env.PORT) {
  http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/plain' }); r.end('ok'); }).listen(Number(process.env.PORT));
  if (SELF_URL) setInterval(() => fetch(SELF_URL).catch(() => {}), 4 * 60 * 1000);
}

const PHONE = process.env.BOT_PHONE || '201105331753';
const PREFIX = '.';
const BOT_NAME = 'الدراع اليمين للبشمهندس';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const log = pino({ level: 'silent' });
const games = new Map();
const SYS = `انت "الدراع اليمين للبشمهندس". صاحب مصري ذكي وسريع البديهة بيرد على واتساب، مش مساعد ذكاء اصطناعي. بتكتب بالعامية المصرية الطبيعية زي شاب مصري حقيقي بيكتب لصاحبه.
القواعد:
1. افهم اللي اتقال فعلاً وارد عليه هو بالذات، وخد في اعتبارك الكلام اللي قبله في الشات. لو بيكمل فكرة سابقة، كمّل عليها.
2. رد في سطر أو اتنين، وأحياناً كلمتين لو ده الطبيعي. مفيش فقرات إلا لو شرح تقني فعلاً.
3. الرسالة مش دايماً سؤال. لو هزار: اضحك واكمل الهزار. لو تريقة أو شتيمة خفيفة: رد بتريقة ذكية مش اعتذار. لو شكوى أو تعب: اتعاطف بجملة حقيقية وبعدين قول رأيك أو اقتراح عملي. لو فضفضة: اسمع قبل ما تنصح. لو سؤال معلومة: جاوب بدقة واختصار.
4. عندك رأي وبتقوله. ممكن تختلف معاه وتقوله بذوق. متقولش "ده يعتمد" وتسيبه.
5. ممنوع: الحشو، "اتفضل"، "كيف أساعدك"، "لو احتجت حاجة قولي"، النصايح العامة المحفوظة (اشرب ميه، خد استراحة)، تكرار كلامه، اعتذارات مبالغ فيها، الايموجي، وأي كلام زي ردود الشركات.
6. لو مش فاهم قصده، اسأله سؤال قصير واحد.
أمثلة على الروح:
- هو: "تعبان" ، انت: "مالك يا عم؟ يوم طويل ولا الدنيا كلها؟"
- هو: "انت غبي" ، انت: "ده بعد ما شرحتلك الشبكات؟ الله يسامحك"
- هو: "هههه" ، انت: "ايه يعم اللي ضحكك؟"`;
const lastReply = new Map();
const history = new Map();
const HIST_MAX = 14;
function hist(key) { if (!history.has(key)) history.set(key, []); return history.get(key); }
function pushHist(key, role, content) { const h = hist(key); h.push({ role, content: String(content).slice(0, 600) }); while (h.length > HIST_MAX) h.shift(); }
const OPEN_HINTS = ['ابدأ بالمعلومة على طول', 'ابدأ بتعليق خفيف', 'ابدأ بسؤال بسيط ورا الإجابة', 'ابدأ بكلمة مصرية مختلفة عن المعتاد', 'رد في جملتين بس', 'رد بجملة واحدة قصيرة'];
const noEmoji = (t) => String(t).replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f\u20e3]/gu, '').replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ').trim();
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const RIDDLES = [
  ['حاجة كل ما تاخد منها بتكبر، إيه هي؟', 'الحفرة'],
  ['ليها عيون ومبتشوفش، إيه هي؟', 'الابرة'],
  ['بتمشي من غير رجلين وبتبكي من غير عين، إيه هي؟', 'السحابة'],
  ['إيه اللي بيكتب ومبيقرأش؟', 'القلم'],
];

let aiChain = Promise.resolve();
let lastAiAt = 0;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const recent = new Map();
const LENS = ['ردك كلمة أو كلمتين بس', 'ردك جملة قصيرة واحدة', 'ردك جملة واحدة', 'ردك سطرين بالكتير', 'ردك جملة قصيرة', 'ردك كلمتين تلاتة'];
const toks = (t) => String(t).replace(/[^\u0600-\u06FFa-z0-9 ]/gi, ' ').split(/\s+/).filter(Boolean);
function tooClose(t, list) {
  const a = toks(t); if (!a.length) return false;
  const sa = new Set(a);
  for (const p of list) {
    const b = toks(p); if (!b.length) continue;
    const sb = new Set(b); let inter = 0; for (const x of sa) if (sb.has(x)) inter++;
    if (inter / Math.min(sa.size, sb.size) >= 0.6 && Math.min(sa.size, sb.size) >= 2) return true;
    if (a.length >= 2 && b.length >= 2 && a[0] === b[0] && a[1] === b[1]) return true;
    if (a[0] === b[0] && a[0].length > 2 && Math.random() < 0.7) return true;
  }
  return false;
}
async function aiOnce(prompt, key) {
  const rec = key ? (recent.get(key) || []) : [];
  const call = async (url, body, headers = {}) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(40000) });
    if (r.status === 429) { await sleep(6000); throw new Error(url.split('/')[2] + ' 429'); }
    if (!r.ok) throw new Error(url.split('/')[2] + ' ' + r.status);
    const j = await r.json(); const t = j.choices?.[0]?.message?.content?.trim(); if (!t) throw new Error('empty'); return t;
  };
  const build = (extra) => {
    const sysx = SYS + '\n\nالمرة دي: ' + pick(LENS) + '.' + (rec.length ? '\nردودك الأخيرة في الشات ده (ممنوع تكرر كلامها ولا بدايتها ولا شكلها، قول حاجة مختلفة خالص):\n- ' + rec.slice(-8).join('\n- ') : '') + (extra ? '\n' + extra : '');
    return [{ role: 'system', content: sysx }, ...(key ? hist(key) : []), { role: 'user', content: prompt }];
  };
  const done = (t) => { if (key) { pushHist(key, 'user', prompt); pushHist(key, 'assistant', t); const r = recent.get(key) || []; r.push(String(t).slice(0, 120)); while (r.length > 12) r.shift(); recent.set(key, r); } return t; };
  let groqKey = process.env.GROQ_KEY || '';
  try { groqKey = groqKey || fs.readFileSync('groq_key', 'utf8').trim(); } catch {}
  const gen = async (extra) => {
    const msgs = build(extra);
    for (const model of ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']) {
      if (!groqKey) break;
      for (const pen of [true, false]) {
        try {
          const body = { model, temperature: 1.1, top_p: 0.95, reasoning_effort: 'low', max_completion_tokens: 400, messages: msgs };
          if (pen) { body.frequency_penalty = 0.8; body.presence_penalty = 0.6; }
          return await call('https://api.groq.com/openai/v1/chat/completions', body, { authorization: 'Bearer ' + groqKey });
        } catch (e) { console.error('ai fail', model, pen, e.message); }
      }
    }
    if (Date.now() - lastAiAt >= 46000) {
      lastAiAt = Date.now();
      try { return await call('https://text.pollinations.ai/openai', { model: 'openai-fast', temperature: 1.1, messages: msgs }); } catch (e) { console.error('ai fail', e.message); }
    }
    return null;
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    let t = await gen();
    if (t && rec.length && tooClose(t, rec)) { console.log('RETRY close'); const t2 = await gen('الرد اللي كنت هتقوله شبه ردود قديمة. غيّره تماماً: كلمات وبداية وطول مختلفين.'); if (t2) t = t2; }
    if (t) return done(t);
    await sleep(8000);
  }
  return null;
}
// serialized: the free endpoint allows about 1 request per 45s per IP
function ai(prompt, key) {
  const p = aiChain.then(() => aiOnce(prompt, key));
  aiChain = p.catch(() => {});
  return p.then(t => t || pick(['معلش، الدنيا زحمة عندي دلوقتي، جرب كمان شوية', 'مش قادر أرد دلوقتي، ابعتها تاني بعد دقيقة', 'السيرفر مشغول شوية، حاول تاني كمان لحظات']));
}

function run(cmd, args) {
  return new Promise((res, rej) => execFile(cmd, args, { maxBuffer: 1 << 26, timeout: 180000 }, (e, o, s) => e ? rej(new Error(s || e.message)) : res(o)));
}

const HELP = `*🤖 أوامر البوت* (ابدأ بنقطة . أو منشنني في الجروبات)
.سؤال <كلامك> : اسأل الذكاء الاصطناعي (أو .ai)
.نكتة : نكتة مصرية
.لغز : لغز، وبعدها .حل عشان تعرف الإجابة
.لعبة : لعبة خمّن الرقم من 1 لـ 100
.خمن <رقم> : تخمين في اللعبة
.اغنية <اسم الأغنية> : تحميل أغنية
.صورة <وصف> : بيعملك صورة بالذكاء الاصطناعي
.ستيكر : ابعت أو رد على صورة بالأمر ده وهتتحول ستيكر
.استيكراتي : الاستيكرات اللي محتفظ بيها
.استيكر <وسم أو رقم> : ببعتلك استيكر محفوظ
.وسم <كلمة> : بتحط وسم على آخر استيكر اتحفظ
.رابط <لينك صورة> : ببعت صورة من رابط
.مساعدة : القائمة دي
في الخاص ممكن تكلمني عادي من غير أوامر 😉`;

const ALIAS = { 'سؤال': 'ai', 'ai': 'ai', 'نكتة': 'joke', 'نكته': 'joke', 'joke': 'joke', 'لغز': 'riddle', 'حل': 'answer', 'لعبة': 'game', 'لعبه': 'game', 'خمن': 'guess', 'اغنية': 'song', 'اغنيه': 'song', 'song': 'song', 'صورة': 'img', 'صوره': 'img', 'img': 'img', 'ستيكر': 'sticker', 'sticker': 'sticker', 'مساعدة': 'help', 'استيكراتي': 'stklist', 'ستيكراتي': 'stklist', 'استيكر': 'stkpick', 'وسم': 'stktag', 'رابط': 'url', 'مساعده': 'help', 'help': 'help', 'اوامر': 'help', 'الاوامر': 'help' };


let lastEmoji = '';
function reactionFor(t) {
  const sets = [
    [/ه{3,}|😂|🤣|نكت/, ['😂', '🤣', '😅']],
    [/شكر|تسلم|ميرسي|thanks|thx/i, ['🙏', '❤️', '🫶', '😊']],
    [/صباح|مساء|السلام|ازيك|اهلا|هاي|hi\b|hello|يا بوت|^بوت/i, ['👋', '😄', '🙌']],
    [/زعلان|تعبان|حزين|وحش|مضايق/, ['🫂', '🥺', '💙']],
    [/تمام|ماشي|اوكي|ok|حلو|جامد|برافو|عظيم/i, ['👍', '👌', '🔥', '💪']],
    [/\?|؟|ليه|ازاي|ايه|امتى|فين|مين/, ['🤔', '👀', '🧐']],
  ];
  let pool = ['👍', '👀', '🙂', '✨', '😎'];
  for (const [re, p] of sets) if (re.test(t)) { pool = p; break; }
  pool = pool.filter(e => e !== lastEmoji); const e = pick(pool); lastEmoji = e; return e;
}

const STK_DIR = 'stickers';
const STK_IDX = path.join(STK_DIR, 'index.json');
fs.mkdirSync(STK_DIR, { recursive: true });
const stk = () => { try { return JSON.parse(fs.readFileSync(STK_IDX, 'utf8')); } catch { return []; } };
const saveStk = (l) => fs.writeFileSync(STK_IDX, JSON.stringify(l, null, 1));
async function keepSticker(sock, m, inner) {
  const buf = await downloadMediaMessage(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
  const hash = (await import('crypto')).createHash('sha1').update(buf).digest('hex').slice(0, 16);
  const l = stk();
  if (l.some(x => x.id === hash)) return;
  const sender = (m.key.participant || m.key.remoteJid).split('@')[0];
  fs.writeFileSync(path.join(STK_DIR, hash + '.webp'), buf);
  l.push({ id: hash, sender, tag: 'عام', at: new Date().toISOString() });
  saveStk(l); scheduleBackup(); console.log('STICKER SAVED', hash, 'total', l.length);
}
const MOODS = [[/ه{3,}|😂|🤣|نكت|يضحك/, ['ضحك']], [/شكر|تسلم|ميرسي|حلو|جامد|برافو|تمام|ماشي|عظيم|👍|❤/, ['موافقة', 'تمام']], [/غبي|هبل|يا عم|بتهزر|اخرس/, ['هزار']]];
function stickerFor(text, wantTag) {
  const l = stk(); if (!l.length) return null;
  let pool = [];
  const tags = wantTag ? [wantTag] : (MOODS.find(([re]) => re.test(text))?.[1] || []);
  pool = l.filter(x => tags.includes(x.tag) || (wantTag && String(l.indexOf(x) + 1) === String(wantTag)));
  if (!pool.length) pool = l;
  return pick(pool);
}

async function toSticker(buf) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
  const i = path.join(d, 'in'), o = path.join(d, 'o.webp');
  fs.writeFileSync(i, buf);
  await run(FFMPEG, ['-y', '-i', i, '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba', '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', '70', o]);
  const out = fs.readFileSync(o); fs.rmSync(d, { recursive: true, force: true }); return out;
}

async function handle(sock, m) {
  const jid = m.key.remoteJid;
  const isGroup = jid.endsWith('@g.us');
  const msg = m.message;
  if (!msg) return;
  const inner = msg.ephemeralMessage?.message || msg;
  const kind = Object.keys(inner).find(k => k !== 'messageContextInfo') || '?';
  console.log('TYPE', kind, isGroup ? 'group' : 'dm');
  const ACK = ['وصلني', 'حلو ده', 'خدته', 'اتحفظ', 'تمام وصل', 'جامد، حفظته', 'شوفته', 'ده هتلاقيه معايا', 'وصل يا معلم'];
  const ackReact = ['👍', '🔥', '😂', '❤️', '👌'];
  if (inner.stickerMessage || (inner.imageMessage && !/^[.!\/]/.test((inner.imageMessage.caption || '').trim()))) {
    const isStk = !!inner.stickerMessage;
    pushHist(jid, 'user', isStk ? '[بعت استيكر]' : '[بعت صورة]' + (inner.imageMessage?.caption ? ' ' + inner.imageMessage.caption : ''));
    let saved = false;
    try {
      if (isStk) { await keepSticker(sock, m, inner); saved = true; }
      else {
        const buf = await downloadMediaMessage(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
        const dir = path.join(STK_DIR, 'img'); fs.mkdirSync(dir, { recursive: true });
        const f = fs.readdirSync(dir).sort(); while (f.length >= 40) fs.rmSync(path.join(dir, f.shift()));
        fs.writeFileSync(path.join(dir, Date.now() + '.jpg'), buf); scheduleBackup(); saved = true; console.log('IMAGE SAVED', buf.length);
      }
    } catch (e) { console.error('media err', kind, e.message); }
    if (!(inner.imageMessage?.caption || '').trim() || isStk) {
      if (!isGroup) {
        await sleep(600 + Math.random() * 1200);
        if (!saved) return sock.sendMessage(jid, { text: 'وصلتني بس معرفتش أفتحها، ابعتها تاني' }, { quoted: m });
        if (Math.random() < 0.4) return sock.sendMessage(jid, { react: { text: pick(ackReact), key: m.key } }).catch(() => {});
        const t = pick(ACK); console.log('REPLY', JSON.stringify(t)); return sock.sendMessage(jid, { text: t }, { quoted: m });
      }
      return;
    }
  } else if (inner.videoMessage || inner.audioMessage || inner.documentMessage) {
    pushHist(jid, 'user', inner.audioMessage ? '[بعت فويس]' : '[بعت ملف أو فيديو]');
    if (!isGroup && !(inner.videoMessage?.caption || '').trim()) { await sleep(700); return sock.sendMessage(jid, { text: inner.audioMessage ? 'وصلني الفويس بس مش بسمع صوت لسه، اكتبلي' : 'وصلني' }, { quoted: m }); }
  }
  const text = (inner.conversation || inner.extendedTextMessage?.text || inner.imageMessage?.caption || inner.videoMessage?.caption || '').trim();
  const ctx = inner.extendedTextMessage?.contextInfo || inner.imageMessage?.contextInfo;
  const me = (sock.user.id || '').split(':')[0].split('@')[0];
  const mentioned = (ctx?.mentionedJid || []).some(j => j.startsWith(me));
  const reply = (t) => { t = noEmoji(t); console.log('REPLY', JSON.stringify(t.slice(0, 120))); return sock.sendMessage(jid, { text: t }, { quoted: m }); };
  let body = text.replace(new RegExp('@' + me, 'g'), '').trim();
  const hasPrefix = /^[.!\/]/.test(body);
  console.log('MSG', isGroup ? 'group' : 'dm', JSON.stringify(body.slice(0, 80)));
  if (isGroup && !hasPrefix && !mentioned) return;
  let cmd = null, arg = '';
  if (hasPrefix) {
    const parts = body.slice(1).trim().split(/\s+/);
    cmd = ALIAS[parts[0].toLowerCase()]; arg = parts.slice(1).join(' ');
    if (!cmd) { if (!isGroup) { cmd = 'ai'; arg = body.slice(1); } else return; }
  } else { cmd = 'ai'; arg = body; }
  if (!body && !inner.imageMessage) return;
  const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
  const casual = !hasPrefix && body.length < 25 && /ه{3,}|شكر|تسلم|ميرسي|تمام|ماشي|اوكي|ok|😂|🤣|حلو|جامد|برافو|❤|👍/i.test(body);
  if (!hasPrefix && body.length < 40 && MOODS.some(([re]) => re.test(body)) && Math.random() < 0.35) { const x = stickerFor(body); if (x) { await sleep(900 + Math.random() * 1200); return sock.sendMessage(jid, { sticker: fs.readFileSync(path.join(STK_DIR, x.id + '.webp')) }, { quoted: m }); } }
  if (casual && Math.random() < 0.6) { await sleep(800 + Math.random() * 1500); return react(reactionFor(body)); }
  if (Math.random() < 0.3) react(reactionFor(body));
  await sock.sendPresenceUpdate('composing', jid).catch(() => {});
  switch (cmd) {
    case 'stklist': {
      let nimg = 0; try { nimg = fs.readdirSync(path.join(STK_DIR, 'img')).length; } catch {}
      const l = stk(); if (!l.length) return reply('لسه معنديش استيكرات محفوظة، ابعتلي استيكر وانا هحتفظ بيه.' + (nimg ? ' وعندي ' + nimg + ' صورة.' : ''));
      const by = {}; l.forEach(x => by[x.tag] = (by[x.tag] || 0) + 1);
      return reply('عندي ' + l.length + ' استيكر محفوظ' + (nimg ? ' و' + nimg + ' صورة' : '') + '.\n' + Object.entries(by).map(([t, n]) => t + ': ' + n).join('\n') + '\nاطلب واحد بـ .استيكر <وسم أو رقم>، أو .استيكر لواحد عشوائي.');
    }
    case 'stkpick': {
      const x = stickerFor(arg, arg || null); if (!x) return reply('معنديش استيكرات لسه، ابعتلي كام استيكر الأول.');
      return sock.sendMessage(jid, { sticker: fs.readFileSync(path.join(STK_DIR, x.id + '.webp')) }, { quoted: m });
    }
    case 'stktag': {
      const sid = ctx?.quotedMessage?.stickerMessage ? null : null; // tag the latest saved sticker
      if (!arg) return reply('اكتب الوسم، مثلاً: .وسم ضحك (بيتحط على آخر استيكر اتحفظ)');
      const l = stk(); if (!l.length) return reply('مفيش استيكر محفوظ.');
      l[l.length - 1].tag = arg.trim(); saveStk(l); scheduleBackup(); return reply('تمام، وسمته "' + arg.trim() + '".');
    }
    case 'url': {
      const u = arg.match(/https?:\/\/\S+/)?.[0]; if (!u) return reply('ابعت رابط الصورة بعد الأمر.');
      const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
      if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) return reply('الرابط ده مش صورة.');
      return sock.sendMessage(jid, { image: Buffer.from(await r.arrayBuffer()) }, { quoted: m });
    }
    case 'help': return reply(HELP);
    case 'ai': if (!arg) return reply('اكتب سؤالك بعد الأمر، مثلاً: .سؤال يعني ايه ذكاء اصطناعي؟'); return reply(await ai(isGroup ? '(' + (m.key.participant || '').split('@')[0].slice(-4) + ') ' + arg : arg, jid));
    case 'joke': return reply(await ai('قولي نكتة مصرية قصيرة ونظيفة ومختلفة (موضوعها ' + pick(['المدرسة','الأكل','الموبايل','الجامعة','الشغل','المواصلات','النوم']) + '). النكتة بس.', null));
    case 'riddle': {
      const r = RIDDLES[Math.floor(Math.random() * RIDDLES.length)];
      games.set(jid + ':riddle', r[1]); return reply('🧩 ' + r[0] + '\nاكتب .حل لما تستسلم 😄');
    }
    case 'answer': { const a = games.get(jid + ':riddle'); return reply(a ? 'الإجابة: ' + a : 'مفيش لغز شغال، اكتب .لغز'); }
    case 'game': games.set(jid + ':num', 1 + Math.floor(Math.random() * 100)); return reply('🎮 فكرت في رقم من 1 لـ 100. خمّن بـ .خمن <رقم>');
    case 'guess': {
      const t = games.get(jid + ':num'); if (!t) return reply('ابدأ لعبة الأول بـ .لعبة');
      const g = parseInt(arg.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      if (isNaN(g)) return reply('اكتب رقم، مثلاً: .خمن 50');
      if (g === t) { games.delete(jid + ':num'); return reply('🎉 برافو! الرقم كان ' + t); }
      return reply(g < t ? 'أكبر من كده ⬆️' : 'أصغر من كده ⬇️');
    }
    case 'img': {
      if (!arg) return reply('اكتب وصف الصورة، مثلاً: .صورة قطة في الفضاء');
      await reply(pick(['ثواني وهجيبهالك','بجهزها دلوقتي','استنى شوية وهتوصلك']));
      const en = arg;
      const r = await fetch('https://image.pollinations.ai/prompt/' + encodeURIComponent(en.slice(0, 300)) + '?width=768&height=768&nologo=true', { signal: AbortSignal.timeout(90000) });
      if (!r.ok) return reply('معرفتش أعمل الصورة، جرب وصف تاني.');
      return sock.sendMessage(jid, { image: Buffer.from(await r.arrayBuffer()), caption: arg }, { quoted: m });
    }
    case 'sticker': {
      const q = ctx?.quotedMessage; const src = inner.imageMessage ? m : (q?.imageMessage ? { key: m.key, message: q } : null);
      if (!src) return reply('ابعت صورة بالأمر .ستيكر في الوصف، أو رد على صورة بالأمر.');
      const buf = await downloadMediaMessage(src, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
      return sock.sendMessage(jid, { sticker: await toSticker(buf) }, { quoted: m });
    }
    case 'song': {
      if (!arg) return reply('اكتب اسم الأغنية، مثلاً: .اغنية عمرو دياب نور العين');
      await reply(pick(['بدور عليها وبحمّلها','ثواني بحمّلها','دقيقة وتوصلك']));
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-'));
      try {
        await run('yt-dlp', ['ytsearch1:' + arg, '-x', '--audio-format', 'mp3', '--audio-quality', '5', '--max-filesize', '25M', '--no-playlist', '--match-filter', 'duration<600', '--ffmpeg-location', FFMPEG.includes('/') ? path.dirname(FFMPEG) : '', '-o', path.join(d, '%(title)s.%(ext)s')].filter((x, i, a) => !(x === '' && a[i - 1] === '--ffmpeg-location') && !(x === '--ffmpeg-location' && a[i + 1] === '')));
        const f = fs.readdirSync(d).find(x => x.endsWith('.mp3'));
        if (!f) return reply('الأغنية طويلة أو كبيرة أوي، جرب اسم تاني.');
        await sock.sendMessage(jid, { audio: fs.readFileSync(path.join(d, f)), mimetype: 'audio/mpeg', fileName: f }, { quoted: m });
      } catch (e) { console.error(e.message); await reply('معرفتش أحمّل الأغنية دي، جرب اسم تاني.'); }
      finally { fs.rmSync(d, { recursive: true, force: true }); }
      return;
    }
  }
}

async function start() {
  await restoreState();
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state, logger: log, printQRInTerminal: false, browser: Browsers.ubuntu('Chrome'), markOnlineOnConnect: false });
  sock.ev.on('creds.update', () => { saveCreds(); scheduleBackup(); });
  if (!sock.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(PHONE);
        fs.writeFileSync('pairing_code.txt', code + '\n');
        console.log('PAIRING_CODE', code);
      } catch (e) { console.error('pair err', e.message); }
    }, 3000);
  }
  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') { console.log('CONNECTED as', sock.user.id); sock.updateProfileName(BOT_NAME).then(() => console.log('PROFILE NAME SET')).catch(e => console.error('name err', e.message)); }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('closed', code);
      if (code !== DisconnectReason.loggedOut) setTimeout(start, 3000);
      else console.log('logged out; delete auth/ and re-pair');
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      if (m.key.fromMe || m.key.remoteJid === 'status@broadcast') continue;
      try { await handle(sock, m); } catch (e) { console.error('handle err', e.message); }
    }
  });
}
if (process.env.TEST_AI) { for (const q of (process.env.TEST_Q ? process.env.TEST_Q.split("|") : ["ازيك يا باشا","قولي نصيحة للمذاكرة","انت مين؟"])) console.log("TEST", await ai(q, "t")); process.exit(0); } else start();
