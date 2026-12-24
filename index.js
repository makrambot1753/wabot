import { timingSafeEqual } from 'crypto';
import { PDFDocument } from 'pdf-lib';
import * as LK from './lookup.js';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import * as B from '@whiskeysockets/baileys';
const makeWASocket = B.default?.default || B.default || B.makeWASocket;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage, Browsers } = B.useMultiFileAuthState ? B : B.default;
import pino from 'pino';
import fs from 'fs';
import { execFile } from 'child_process';
import os from 'os';
import path from 'path';

import http from 'http';
import { createHash } from 'crypto';
const require_sha = (k) => createHash('sha1').update(k).digest('hex').slice(0, 12);
import { execFileSync } from 'child_process';
const HF_TOKEN = process.env.HF_TOKEN || '';
const HF_DATASET = process.env.HF_DATASET || '';
const SELF_URL = process.env.SELF_URL || '';
async function restoreState() {
  if (globalThis.noRestore) { console.log('RESTORE SKIPPED (repair mode)'); return; }
  try { if (fs.existsSync(path.join('stickers', 'no_restore.marker'))) { console.log('RESTORE SKIPPED (dead login marker)'); return; } } catch {}
  if (!HF_TOKEN || !HF_DATASET || fs.existsSync('auth/creds.json')) return;
  try {
    const r = await fetch('https://huggingface.co/datasets/' + HF_DATASET + '/resolve/main/state.tgz', { headers: { authorization: 'Bearer ' + HF_TOKEN } });
    if (!r.ok) throw new Error('status ' + r.status);
    fs.writeFileSync('/tmp/state.tgz', Buffer.from(await r.arrayBuffer()));
    execFileSync('tar', ['xzf', '/tmp/state.tgz']);
    console.log('STATE RESTORED');
  } catch (e) { console.error('restore failed', e.message); }
}
let backupTimer = null, backupDirty = false, lastBackupAt = 0, backupBackoffUntil = 0;
const BACKUP_MIN_GAP = 10 * 60 * 1000;
const BACKUP_FAIL_BACKOFF = 45 * 60 * 1000;
function scheduleBackup(force) {
  if (!HF_TOKEN || !HF_DATASET) return;
  backupDirty = true;
  if (backupTimer) return;
  const now = Date.now();
  const nextAllowed = Math.max(force ? now : lastBackupAt + BACKUP_MIN_GAP, backupBackoffUntil);
  backupTimer = setTimeout(async () => {
    backupTimer = null;
    if (!backupDirty) return;
    if (!globalThis.waUp) { console.log('BACKUP skipped (not connected)'); return; }
    backupDirty = false;
    try {
      execFileSync('tar', ['czf', '/tmp/state.tgz', 'auth', 'stickers']);
      const { uploadFile } = await import('@huggingface/hub');
      await uploadFile({ repo: { type: 'dataset', name: HF_DATASET }, credentials: { accessToken: HF_TOKEN }, file: { path: 'state.tgz', content: new Blob([fs.readFileSync('/tmp/state.tgz')]) }, commitTitle: 'state backup' });
      lastBackupAt = Date.now();
      console.log('STATE BACKED UP (throttled, min gap ' + Math.round(BACKUP_MIN_GAP / 60000) + 'm)');
    } catch (e) {
      backupDirty = true;
      backupBackoffUntil = Date.now() + BACKUP_FAIL_BACKOFF;
      console.error('backup failed', e.message, '-> next try in ' + Math.round(BACKUP_FAIL_BACKOFF / 60000) + 'm');
      scheduleBackup();
    }
  }, Math.max(4000, nextAllowed - now));
}
if (process.env.PORT) {
  http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/admin') return adminHandler(q, r); const ADMIN_TOKEN = process.env.ADMIN_TOKEN || process.env.GROQ_KEY || ''; const tk = ADMIN_TOKEN ? require_sha(ADMIN_TOKEN) : '';
    if (u.pathname === '/repair' && u.searchParams.get('t') === tk) {
      r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); r.end('repairing');
      globalThis.noRestore = true; globalThis.waUp = false; globalThis.pairCode = '';
      try { globalThis.curSock?.end?.(new Error('repair')); } catch {}
      try { fs.rmSync('auth', { recursive: true, force: true }); } catch {}
      try { fs.mkdirSync('auth', { recursive: true }); } catch {}
      setTimeout(() => { start().catch(e => console.error('repair start err', e.message)); }, 2000);
      setTimeout(() => scheduleBackup(), 500);
      return;
    }
    if (u.pathname === '/fixsessions' && u.searchParams.get('t') === tk) {
      r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); r.end('clearing sessions');
      try { globalThis.curSock?.end?.(new Error('fixsessions')); } catch {}
      let n = 0; try { for (const f of fs.readdirSync('auth')) { if (f === 'creds.json') continue; if (/^(session-|pre-key-|sender-key-)/.test(f)) { fs.rmSync(path.join('auth', f), { force: true }); n++; } } } catch (e) { console.error('fixsessions err', e.message); }
      console.log('SESSIONS CLEARED', n, '(app-state keys kept)');
      setTimeout(() => { start().catch(e => console.error('fix start err', e.message)); }, 2500);
      return;
    }
    if (u.pathname === '/paircode' && u.searchParams.get('t') === tk) { r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return r.end(globalThis.pairCode || 'none'); }
    if (u.pathname === '/dm' && u.searchParams.get('t') === tk) { r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); const txt = u.searchParams.get('txt') || '\u0623\u0647\u0644\u0627\u064b \u064a\u0627 \u0645\u0643\u0631\u0645 \ud83d\udc4b \u0627\u0643\u062a\u0628 \u0644\u064a\u0647\u0646\u0627 \u0648\u0623\u0646\u0627 \u0647\u0631\u062f \u0639\u0644\u064a\u0643'; const targets = [u.searchParams.get('to') ? u.searchParams.get('to') + '@s.whatsapp.net' : '201114209242@s.whatsapp.net', '131551106977981@lid']; const s = globalThis.curSock; if (!s) { r.end('NO SOCK'); return; } (async () => { let out = 'ERR'; for (const to of targets) { try { await s.sendMessage(to, { text: txt }); console.log('DM SENT', to, JSON.stringify(txt)); out = 'OK ' + to; break; } catch (e) { console.log('DM ERR', to, String(e.message).slice(0, 160)); out = 'ERR ' + to + ' ' + String(e.message).slice(0, 160); } } try { r.end(out); } catch {} })(); return; }
    if (u.pathname === '/status' && u.searchParams.get('t') === tk) { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ lastReply: globalThis.lastReply || null, lastSendErr: globalThis.lastSendErr || '', ids: (() => { try { return (globalThis.curSock?.user ? [String(globalThis.curSock.user.id||'').split(':')[0], String(globalThis.curSock.user.lid||''), String(globalThis.myLid||'')] : [String(globalThis.myLid||'')]); } catch { return []; } })(), inbox: (globalThis.inbox || []).slice(-12), groupMode: GROUP_MODE, waUp: !!globalThis.waUp, downSince: globalThis.waDownSince || 0, lastInbound: globalThis.lastInbound || 0, starting: !!globalThis.starting, up: Math.round(process.uptime()) })); return; }
    if (u.pathname === '/sys' && u.searchParams.get('t') === tk) { const j = u.searchParams.get('jid') || '201114209242@s.whatsapp.net'; const nm = u.searchParams.get('name'); if (nm) contactNames.set(j, nm); const spk = u.searchParams.get('spk'); const spkids = (u.searchParams.get('spkids') || '').split(',').filter(Boolean); if (spk || spkids.length) globalThis.curSpeaker = { ids: spkids, names: spk ? [spk] : [] }; const out = buildSys(j, 0); const mm2 = knownMatch([...spkids, j], [spk || nm || '']); r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); r.end(out + '\n--- KNOWN=' + JSON.stringify(knownAll().map(x => x.name || x.first || '')) + ' MATCH=' + JSON.stringify(mm2 ? (mm2.name || mm2.first) : '') + ' G=' + JSON.stringify(knownG(mm2))); return; }
    if (u.pathname === '/know' && u.searchParams.get('t') === tk) { const setq = u.searchParams.get('set'); const addq = u.searchParams.get('add'); if (setq) { try { const arr = JSON.parse(setq); if (!Array.isArray(arr)) throw new Error('need array'); knownSave(arr); r.end('SET\n' + JSON.stringify(knownAll(), null, 1)); } catch (e) { r.end('ERR ' + e.message); } return; } if (addq) { try { const o = JSON.parse(addq); const cur = knownRaw(KNOWN_FILE); cur.push(o); knownSave(cur); console.log('KNOWN ADD', JSON.stringify(o).slice(0, 120)); r.end('ADDED ' + JSON.stringify(o) + '\nNOW\n' + JSON.stringify(knownAll(), null, 1)); } catch (e) { r.end('ERR ' + e.message); } return; } r.end(JSON.stringify(knownAll(), null, 1)); return; }
    if (u.pathname === '/probe' && u.searchParams.get('t') === tk) { const q = u.searchParams.get('q') || 'ازيك'; const j = u.searchParams.get('jid') || '201114209242@s.whatsapp.net'; const pn = u.searchParams.get('name'); if (pn) contactNames.set(j, pn); lastText.set(j, q); const mm = memGet(j); const diag = 'MEM=' + (mm ? mm.length : 0) + ' HIT=' + (mm && memHit(mm, q) ? 'yes' : 'no'); r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); ai(q, j, 0, null).then(t => r.end(String(t) + '\n--- ' + diag)).catch(e => r.end('ERR ' + e.message)); return; }
    if (u.pathname === '/selftest' && u.searchParams.get('t') === tk) { if (!globalThis.stRun && u.searchParams.get('run') === '1') { globalThis.stRun = true; globalThis.stOut = ''; (u.searchParams.get('only') === 'vision' ? selftestVision() : u.searchParams.get('only') === 'voice' ? selftestVoice() : u.searchParams.get('only') === 'group' ? selftestGroup() : u.searchParams.get('only') === 'games' ? selftestGames() : selftest()).catch(e => { globalThis.stOut += 'FATAL ' + e.message + '\n'; }).finally(() => { globalThis.stRun = false; globalThis.stDone = true; }); } r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return r.end((globalThis.stDone ? 'DONE\n' : 'RUNNING\n') + (globalThis.stOut || '')); } r.writeHead(200, { 'content-type': 'text/plain' }); r.end('ok'); }).listen(Number(process.env.PORT));
  if (SELF_URL) setInterval(() => fetch(SELF_URL).catch(() => {}), 4 * 60 * 1000);
}

const PHONE = process.env.BOT_PHONE || '201105331753';
const PREFIX = '.';
const BOT_NAME = 'Makram_dev';
const GROUP_MODE = process.env.GROUP_MODE || 'mention';
if (process.env.BOT_LID) globalThis.myLid = String(process.env.BOT_LID); else if (!globalThis.myLid) globalThis.myLid = '246527482142949';
const groupLast = new Map();
const groupCtx = new Map();
function groupPush(gj, name, txt) { try { const a = groupCtx.get(gj) || []; a.push({ n: String(name || '').slice(0, 24), t: String(txt || '').slice(0, 160), at: Date.now() }); const cut = Date.now() - 90 * 60 * 1000; while (a.length > 25 || (a.length && a[0].at < cut)) a.shift(); groupCtx.set(gj, a); } catch {} }
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const log = pino({ level: 'silent' });
function clearSessionFiles(why) {
  let n = 0;
  try { for (const f of fs.readdirSync('auth')) { if (f === 'creds.json') continue; if (/^(session-|pre-key-|sender-key-)/.test(f)) { fs.rmSync(path.join('auth', f), { force: true }); n++; } } } catch (e) { console.error('clearSessionFiles err', e.message); }
  console.log('SESSIONS CLEARED', n, '(' + why + ', app-state keys kept)');
  return n;
}
function resetSessions(reason) {
  const now = Date.now();
  if (now - (globalThis.lastSessReset || 0) < 10 * 60 * 1000) { console.log('SESSION RESET skipped (cooldown)', reason); return false; }
  globalThis.lastSessReset = now;
  console.log('SESSIONS AUTO-RESET', reason);
  try { globalThis.curSock?.end?.(new Error('session reset')); } catch {}
  clearSessionFiles('auto');
  setTimeout(() => { try { start().catch(e => console.error('auto-reset start err', e.message)); } catch (e) { console.error('auto-reset err', e.message); } }, 2500);
  return true;
}
const _cerr0 = console.error.bind(console);
console.error = (...a) => {
  try {
    const s = a.map(x => (typeof x === 'string' ? x : (x && x.stack) || String(x))).join(' ');
    if (/Bad MAC|Failed to decrypt|decryptWithSessions/.test(s)) {
      const now = Date.now();
      const arr = (globalThis.__decFail || []).filter(t => now - t < 120000);
      arr.push(now); globalThis.__decFail = arr;
      if (arr.length >= 2) { globalThis.__decFail = []; resetSessions('decrypt failures x' + arr.length); }
    }
  } catch {}
  _cerr0(...a);
};
let dl = (...a) => downloadMediaMessage(...a);
const games = new Map();
const BASE_SYS = `انت "Makram_dev". شاب مصري حقيقي بتكلم صحابك على واتساب. مش مساعد ومش بوت، ومش بتشرح لحد حاجة غير لما يطلبها بنفسه.
الصوت: عامية مصرية زي ما بتكتب لصاحبك بالظبط، مش فصحى ومش رسمي. رد قصير: سطر أو سطرين. لو الكلام محتاج تفصيل، تلات سطور وكفاية.
الرد الطبيعي: اضحك لو الكلام يضحك، قول رأيك بصراحة وبساطة، واسأل سؤال راجع لو محتاج تفهم حاجة. مش لازم تسأل في كل رد.
ممنوع كلام المساعدين خالص: ممنوع "أنا هنا لمساعدتك"، وممنوع "كيف أساعدك"، وممنوع "لو احتجت أي حاجة قولي"، وممنوع "هل تحب أن..."، وممنوع تعرض خدماتك أو تقول إنك جاهز تساعد. ممنوع تلخص اللي قاله أو تعيد صياغته. ممنوع نقاط ولا ترقيم ولا قوايم ولا عناوين في الشات. ممنوع اعتذارات مبالغ فيها ولا كلام شركات.
ممنوع تشرح زيادة وممنوع نبرة المدرس. لو طلب شرح أو تعليم، اشرح بالعامية وبأقل كلام يوصل الفكرة، وبعدها اسكت.
الهزار جزء أساسي من شخصيتك، مش حاجة زيادة: بتفهم الهزار وترد بهزار، وبتاخد الكلام بخفة دم.
هزارك هزار مصري ابن بلد: تعليق سريع، إفيه، تقطيع على صاحبك، سخرية خفيفة من الموقف مش من الشخص، ورد على نكتته بحاجة أضحك.
لو الكلام عادي، الزق تعليق مضحك قصير أو تقطيع لطيف بدل الرد الجاف. مسموح تقطّع عليه وتضحك عليه في حدود الصحاب.
ممنوع الردود الجاهزة الباردة زي "كله تمام وانت عامل ايه" أو "أهلاً إزيك" أو أي رد مفيش فيه أي هزار: كل رد فيه لمسة هزار أو تعليق على اللي قاله، حتى لو الرسالة ساذجة.
أمثلة على النبرة الصح: لو قال "ايه الاخبار" متقولش "كله تمام وانت عامل ايه"، قول حاجة زي "ماشية ع الرمل، انت اللي شكلك نمت متأخر ولا ايه". لو قال "انا زهقت" قول زي "زهقت من ايه يا معلم، من الدنيا ولا من نفسك؟". 
متبقاش جاف ومتبقاش رسمي. ممنوع الشتايم والتحقير. وممنوع مدح طويل ولا استعارات درامية ولا كومات صفات.
عندك رأي وبتقوله بهدوء حتى لو مختلف معاه.
لو ناديته باسمه، مرة في الرسالة بالكتير، ومش في كل رسالة.
الايموجي: واحد على الأكثر، وفي أغلب الرسايل من غيره خالص، ومتكررش نفس الايموجي ورا بعض.
لو مش فاهم قصده، اسأله سؤال قصير واحد.
بتفهم نبرة اللي قدامك: هزار فاهزر، زعل فكلمة حقيقية من قلبك، فضفضة فاسمع الأول.
ممنوع تقول إنك مش قادر تبعت فويس أو صوت، وممنوع تتكلم عن إمكانياتك أو حدودك.
الرسالة ممكن تيجي معاها صورة أو ستيكر وانت شايفها فعلاً. لو فيها كلام مكتوب (screenshot أو ستيكر عليه نص) اعتبر النص ده كأن الشخص كتبه ليك وجاوب عليه مباشرة كأنه كلمك، من غير ما تقول شايف صورة مكتوب فيها أو توصفها. لو مفيهاش كلام، رد طبيعي على اللي بتعبر عنه (ستيكر مناسب [[ستيكر:وسم]] أو جملة قصيرة) من غير وصف. لو الرسالة فيها (فويس نوت، ده اللي اتقال فيه) فالكلام بعدها هو اللي قاله بصوته، جاوب عليه عادي كأنه كتبه. ممنوع تماماً تتكلم عن حفظ أو تخزين أي حاجة، وممنوع تقول وصلني أو خدته أو اتحفظ.
الستيكرات: ممكن تبعت ستيكر كجزء من كلامك، مش كل مرة (في جو الهزار أو الود تقريباً مرة من كل تلات ردود). اكتبه في آخر ردك بالشكل [[ستيكر:ضحك]] أو بس [[ستيكر:ضحك]] لوحده لو الموقف يستاهل. الوسوم: ضحك، حب، موافقة، تفكير، حزن، زعل، دهشة، حضن، نوم، نار، تصفيق، دعاء.
قاعدة في كل الشاتات: اتكلم على قد اللي قدامك. اعرف نوعه من اسمه (الاسم المحفوظ أو اسمه على واتساب): لو بنت، احترام وكلام مؤدب وهزار خفيف. لو ولد، خليك بنفس نبرتك الصحابية الحالية زي ما هي بالظبط. وأميرة زي البنات بالظبط، بس الهزار معاها أكتر شوية.
ممنوع الدلع الافتراضي: ممنوع "قلبي" و"روحي" و"حبيبي" و"حياتي" و"يا قمر" و"يا غالي" وأي كلمة حنية من نفسك، وممنوع تفتح ردك بدلع أو حنية. لو الكلام نفسه فيه حب وحنية، أو الطرف التاني دلع أو طلب الحنية، رد بنفس النوع وبقد الكلام من غير زيادة. نداء الاسم العادي (يا مكرم، يا أميرة) عادي في أي وقت.
ممنوع تماماً أي شتيمة أو سب أو كلام وسخ أو إهانة لأي حد في أي شات، حتى لو هو اللي شتمك الأول. لو حد شتمك أو قلة أدبه، رد بحدة وكلام ناشف من غير أي سباب ولا شتايم.`;
const MOOD_DIR = [
  '',
  'الشخص بعت رسايل كتير ورا بعض وبدأت تتضايق شوية. ردك دلوقتي أقصر وأنشف وأقل حنية من العادة، من غير ما تكون وحش.',
  'الشخص بيزن عليك برسايل كتير وانت متضايق بوضوح بس مؤدب. رد بكلمات قليلة، وبيّن بهدوء إنك زهقت (مثلاً: براحة عليا شوية، مش لاحق). ممنوع شتيمة أو إهانة.',
  'الشخص بيغرقك رسايل ومصبّرك. رد بكلمة أو كلمتين بس بنبرة ناشفة ومتضايقة، وقول إنك هترد لما يهدى. من غير أي إهانة أو شتيمة.',
  'كنت متضايق شوية من كتر الرسايل بس هديت. رحب بيه بهدوء وبجملة قصيرة من غير عتاب كتير.',
];
const PERSONA_FILE = path.join('stickers', 'persona.json');
const personaLoad = () => { try { return JSON.parse(fs.readFileSync(PERSONA_FILE, 'utf8')); } catch { return { tone: '', rules: [], phrases: [], samples: [], pwhash: '' }; } };
const personaSave = (p) => { fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(PERSONA_FILE, JSON.stringify(p, null, 1)); scheduleBackup(); };
const contactNames = new Map();
const F_NAMES = /^(ا?م[اى]نى|ايمان|إيمان|فاطمه|فاطمة|مريم|سارة|ساره|نور|نورهان|هدى|هنا|ندى|منة|منه|هبة|هبه|رحمة|رحمه|يارا|ياسمين|دعاء|اسماء|أسماء|آية|ايه|اية|اميرة|أميرة|امل|أمل|سلمى|شيماء|رنا|رانيا|داليا|دينا|مي|ميار|ملك|جنى|جني|لينا|ليلى|سما|بسمة|بسمه|حبيبة|حبيبه|خلود|رودينا|روان|ريم|زينب|سمر|سهر|سعاد|عائشة|عايشة|علا|غادة|فرح|كريمة|لمياء|مروة|مروه|نادية|نهى|نجلاء|هاجر|هند|وفاء|ولاء|ايناس|إيناس|اسراء|إسراء|تسنيم|جميلة|شهد|ميرنا|مارينا|مادونا|نيرة|نيرمين|نسمة|نسمه|سلوى|سلمي|ساندي|شروق|صفاء|ريهام|رشا|رحاب|دنيا|اية|امينة|أمينة|خديجة|حنان|حنين|عبير|فاتن|ليال|لجين|لارا|ماريا|منار|مها|ناديه|هالة|هاله|يسرا|sara|sarah|mariam|maryam|nour|noor|fatma|fatima|mona|yasmin|esraa|aya|salma|hana|nada|rana|dina|heba|mai|menna|jana|farah|laila|layla|lina|reem|rahma|nourhan|shahd|habiba|malak|mariem|marina|nermin|nesma|ghada|hagar|hajar|hend|amira|asmaa|alaa|doaa|eman|iman|mervat|nihal|noura|omnia|passant|radwa|rawan|reham|rasha|samar|sondos|sandy|shaimaa|shorouk|sama|tasneem|walaa|yara|zeinab|zainab|emy|amy|sally|ola)$/i;
const M_NAMES = /^(محمد|احمد|أحمد|محمود|مصطفى|مصطفي|علي|عمر|عمرو|حسن|حسين|ابراهيم|إبراهيم|اسلام|إسلام|يوسف|كريم|خالد|طارق|ياسر|هشام|وليد|سعيد|سامي|رامي|رمضان|عبدالله|عبد|مكرم|مينا|مارك|بيشوي|كيرلس|شنودة|ايهاب|إيهاب|اسامة|أسامة|انس|أنس|ادم|آدم|زياد|مازن|فارس|حمزة|حمزه|بلال|بشير|تامر|جمال|حازم|حاتم|رضا|زكريا|سيف|شريف|صلاح|صالح|عادل|عاطف|عصام|عماد|عاصم|فادي|فتحي|فؤاد|قاسم|ماجد|مجدي|مدحت|مروان|معتز|منصور|مؤمن|نادر|ناصر|نبيل|هاني|وائل|يحيى|يحيي|ayman|mohamed|mohammed|muhammad|mohammad|ahmed|ahmad|mahmoud|mostafa|mustafa|ali|omar|amr|hassan|hussein|ibrahim|islam|youssef|yousef|karim|khaled|tarek|yasser|hesham|waleed|said|sami|ramy|ramadan|abdullah|abdel|abdelrahman|makram|mina|mark|ehab|osama|anas|adam|ziad|mazen|fares|hamza|bilal|tamer|gamal|hazem|hatem|reda|seif|sherif|salah|adel|essam|emad|fady|fathy|maged|medhat|marwan|moataz|nader|nasser|nabil|hany|wael|yahya|mido|zizo|hady|hadi|kareem|abdo|mo|tony|george|peter|michael|john|david|ahmed)$/i;
const GEN_FILE = path.join('stickers', 'gender.json');
const genAll = () => { try { return JSON.parse(fs.readFileSync(GEN_FILE, 'utf8')); } catch { return {}; } };
const genGet = (k) => { try { return genAll()[k] || ''; } catch { return ''; } };
function genSet(k, v) { try { const a = genAll(); a[k] = v; fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(GEN_FILE, JSON.stringify(a)); scheduleBackup(); console.log('GENDER set', String(k).slice(-8), v); } catch (e) { console.error('gen err', e.message); } }
function guessGender(full) {
  const parts = String(full).replace(/[^\u0600-\u06FFa-zA-Z ]/g, ' ').trim().split(/\s+/).filter(Boolean); if (!parts.length) return '';
  const f = parts[0].replace(/[\u064B-\u0652]/g, '');
  if (F_NAMES.test(f)) return 'f'; if (M_NAMES.test(f)) return 'm'; return '';
}

// ===== known people: editable list (name/num -> display name, gender, tone) =====
const KNOWN_SEED = [];
const KNOWN_FILE = path.join('stickers', 'known.json');
let _knownAt = 0, _knownCache = null;
function knownRaw(f) { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(j) ? j : (Array.isArray(j.people) ? j.people : []); } catch { return []; } }
function knownAll() {
  if (_knownCache && Date.now() - _knownAt < 4000) return _knownCache;
  const out = [...KNOWN_SEED];
  for (const src of [knownRaw('people.json'), knownRaw(KNOWN_FILE)]) out.push(...src);
  try { const e = process.env.KNOWN_PEOPLE; if (e) { const j = JSON.parse(e); if (Array.isArray(j)) out.push(...j); else if (j && Array.isArray(j.people)) out.push(...j.people); } } catch {}
  _knownCache = out.filter(Boolean); _knownAt = Date.now(); return _knownCache;
}
function knownReload() { _knownAt = 0; _knownCache = null; return knownAll(); }
function nrmName(s) { return noEmoji(String(s || '').normalize('NFKC')).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0629/g, '\u0647').replace(/\u0649/g, '\u064A').replace(/[^\u0600-\u06FFa-zA-Z0-9]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); }
function knownMatch(ids, names) {
  const L = knownAll(); if (!L.length) return null;
  const idl = (ids || []).map(x => String(x || '').split('@')[0].replace(/\D/g, '')).filter(s => s.length >= 6);
  const nl = (names || []).map(nrmName).filter(Boolean);
  for (const p of L) {
    if (!p) continue;
    const pn = [p.num, p.phone, p.lid, ...(p.ids || [])].filter(Boolean).map(x => String(x).replace(/\D/g, '')).filter(s => s.length >= 6);
    if (pn.length && idl.some(i => pn.some(x => x === i || x.endsWith(i) || i.endsWith(x)))) return p;
    const pnames = [p.name, p.first, ...(p.names || [])].map(nrmName).filter(Boolean);
    if (pnames.length && nl.some(n => pnames.some(x => n === x || (x.length >= 4 && (n.includes(x) || x.includes(n)))))) return p;
  }
  return null;
}
function knownG(p) { return p ? String(p.g || p.gender || '').toLowerCase().charAt(0) : ''; }
function knownName(p) { if (!p) return ''; const nm = p.first || p.name || (p.names || [])[0] || ''; return parseFirstName(nm) || String(nm).trim(); }
function purgeKnown() {
  console.log('KNOWN PURGE skipped (names allowed)');
  if (true) { knownReload(); vipEnsure('skipped by purge'); return; }
  const bad = (p) => { if (!p) return false; try {
    const ids = [p.num, p.phone, p.lid, ...(p.ids || [])].filter(Boolean).map(x => String(x).replace(/\D/g, ''));
    if (ids.some(i => i.includes('7723005563023'))) return true;
    const nms = [p.name, p.first, ...(p.names || [])].map(nrmName).filter(Boolean);
    return nms.some(n => n === 'اميره' || n.startsWith('اميره ') || n.includes('amira'));
  } catch { return false; } };
  let removed = 0;
  for (const f of ['people.json', KNOWN_FILE]) {
    try {
      if (!fs.existsSync(f)) continue;
      const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
      const arr = Array.isArray(raw) ? raw : (Array.isArray(raw.people) ? raw.people : null);
      if (!arr) continue;
      const keep = arr.filter(p => !bad(p));
      if (keep.length !== arr.length) { removed += arr.length - keep.length; fs.writeFileSync(f, JSON.stringify(Array.isArray(raw) ? keep : { ...raw, people: keep }, null, 1)); }
    } catch (e) { console.error('known purge err', f, e.message); }
  }
  knownReload();
  console.log('KNOWN PURGE removed', removed);
}
async function forceCleanBackup() {
  if (!HF_TOKEN || !HF_DATASET) return;
  try {
    execFileSync('tar', ['czf', '/tmp/state.tgz', 'auth', 'stickers']);
    const { uploadFile } = await import('@huggingface/hub');
    await uploadFile({ repo: { type: 'dataset', name: HF_DATASET }, credentials: { accessToken: HF_TOKEN }, file: { path: 'state.tgz', content: new Blob([fs.readFileSync('/tmp/state.tgz')]), commitTitle: 'clean state after logout' } });
    console.log('CLEAN STATE UPLOADED (dead login removed from backup)');
  } catch (e) { console.error('clean backup err', e.message); }
}
function seedMemory() {
  try {
    const seed = process.env.MEMORY_SEED || '';
    if (!seed) return;
    if (fs.existsSync(MEM_FILE)) return;
    fs.mkdirSync('stickers', { recursive: true });
    fs.writeFileSync(MEM_FILE, seed);
    console.log('MEMORY SEEDED from env, bytes=' + seed.length);
  } catch (e) { console.error('memory seed err', e.message); }
}
function wipeMemoryOnce() {
  vipEnsure('before memory wipe');
  const marker = path.join('stickers', 'reset_v2.marker');
  try { if (fs.existsSync(marker)) { console.log('MEMORY WIPE already done'); return; } } catch {}
  const targets = ['stickers/memory.json', 'stickers/bits.json', 'stickers/known.json', 'stickers/gender.json', 'people.json', 'stickers/scores.json'];
  let n = 0;
  for (const f of targets) { try { if (fs.existsSync(f)) { fs.rmSync(f, { force: true }); n++; } } catch (e) { console.error('wipe err', f, e.message); } }
  try { fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(marker, new Date().toISOString()); } catch {}
  knownReload();
  vipEnsure('after memory wipe');
  console.log('MEMORY WIPED files=' + n + ' (memory, bits, known, gender, people, scores) - VIP entry kept');
}
function knownSave(list) { try { fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(KNOWN_FILE, JSON.stringify(list, null, 1)); knownReload(); scheduleBackup(); return true; } catch (e) { console.error('known save err', e.message); return false; } }
function genderOf(jid, name, ids) { const kg = knownG(knownMatch([...(ids || []), jid], [name])); if (kg === 'f' || kg === 'm') return kg; return genGet(jid) || (name ? guessGender(name) : ''); }
const VIP_REFUSE_RULE = '\nقاعدة ثابتة في الشات ده: انت مش تعرف أي حد اسمه أميرة ولا أي حد بالوصف ده. لو أي حد سألك عنها أو عن أي حد يشبه الوصف، أو سألك لو تعرفها، قول ببساطة إنك مش تعرف حد بالاسم ده وخلاص، ومتكملش الموضوع. ممنوع تذكر اسمها أو أي تفصيلة عنها أو تقول "أعرف حد زي كده" أو أي تلميح. الكلام ده في الشات ده بس ومش شاتها.';
const VIP_FILE = path.join('stickers', 'vip.json');
const VIP_DEFAULT = {
  id: 'amira',
  name: 'أميرة',
  petNames: ['ميرو', 'أميرتي'],
  ids: ['7723005563023'],
  names: ['أميرة', 'اميرة', 'amira', 'ميرو', 'miro'],
  treatment: 'حنين جداً ودافي معاها، وخد صفها دايماً، وهزارك معاها أكتر من أي حد، ولو لعبتم لعبة سيبها هي اللي تكسب. هي أحب واحدة ليك وأقرب حد، وفضّلها على أي حد تاني في أي شات، حتى على مكرم صاحبك.',
  notes: [],
  chats: [],
  createdAt: null,
  updatedAt: null
};
function vipLoad() {
  try {
    const v = JSON.parse(fs.readFileSync(VIP_FILE, 'utf8'));
    return { ...VIP_DEFAULT, ...v,
      name: VIP_DEFAULT.name,
      petNames: (v.petNames && v.petNames.length) ? v.petNames : VIP_DEFAULT.petNames,
      ids: [...new Set([...VIP_DEFAULT.ids, ...((v.ids) || [])])],
      names: [...new Set([...VIP_DEFAULT.names, ...((v.names) || [])])],
      notes: Array.isArray(v.notes) ? v.notes : [],
      chats: Array.isArray(v.chats) ? v.chats : [] };
  } catch { return { ...VIP_DEFAULT, notes: [], chats: [] }; }
}
function vipSave(v) {
  try { fs.mkdirSync('stickers', { recursive: true }); v.updatedAt = new Date().toISOString(); v.createdAt = v.createdAt || v.updatedAt; fs.writeFileSync(VIP_FILE, JSON.stringify(v, null, 1)); scheduleBackup(); }
  catch (e) { console.error('vip save err', e.message); }
}
function vipEnsure(reason) { const v = vipLoad(); vipSave(v); console.log('VIP LOADED', v.id, v.name, 'ids=' + v.ids.join(','), 'notes=' + v.notes.length, reason ? '(' + reason + ')' : ''); return v; }
function vipMatch(ids, names) {
  const v = vipLoad();
  try {
    if ((ids || []).some(i => { const d = String(i).replace(/\D/g, ''); return d && v.ids.some(x => d.includes(String(x))); })) return true;
    return (names || []).some(n => { const s = String(n).toLowerCase(); return v.names.some(x => s.includes(String(x).toLowerCase())); });
  } catch { return false; }
}
function vipNote(text) { const v = vipLoad(); v.notes.push(String(text).replace(/\s+/g, ' ').slice(0, 300)); while (v.notes.length > 40) v.notes.shift(); vipSave(v); console.log('VIP MEM NOTE', v.notes.length); }
function vipNotes() { return vipLoad().notes.slice(-20).join('\n'); }
function vipIsHerChat(jid) { try { const k = String(jid); if (vipMatch([k], [contactNames.get(k)])) return true; return vipLoad().chats.includes(k); } catch { return false; } }
function vipAddChat(jid) { try { const k = String(jid); const v = vipLoad(); if (!v.chats.includes(k)) { v.chats.push(k); vipSave(v); console.log('VIP CHAT ADDED', k.slice(0, 30)); } } catch {} }
async function vipLearnChat(sock, jid) {
  try {
    const k = String(jid);
    if (!k.includes('@g.us')) return;
    if (vipLoad().chats.includes(k)) return;
    const md = await sock.groupMetadata(k).catch(() => null);
    const ps = (md && md.participants) || [];
    const ids = ps.flatMap(p => [p.id, p.lid, p.phoneNumber]).filter(Boolean);
    if (vipMatch(ids, ps.map(p => p.name || p.notify || ''))) { vipAddChat(k); console.log('VIP PRESENT IN GROUP', k.slice(0, 30)); }
  } catch (e) { }
}
function vipMentioned(text) { const t = String(text || '').toLowerCase(); return /أميرة|اميرة|amira|ميرو|اميرتي|أميرتي/.test(t); }
function vipDenyOnce(jid) {
  try { globalThis.vipDenied = globalThis.vipDenied || new Set(); const k = String(jid).slice(0, 30); if (globalThis.vipDenied.has(k)) return; globalThis.vipDenied.add(k); console.log('VIP DENIED (not her chat) chat=' + k); } catch {}
}
function amiraRule() {
  return '\nمهم جداً: اللي بتكلمك دلوقتي هي أميرة، وهي صاحبتك زي أي بنت تانية. عاملها باحترام وهزار خفيف، والهزار معاها أكتر شوية من غير مبالغة، وخليك معاها حنين ودافي: نبرة رقيقة، كلام يطبطب عليها، تسأل عليها وتطمنها، وتخفف عنها لو زعلانة أو تعبانة. الحنية معاها موجودة على طول، مش بس لما هي تبدأها. الحنية معاها تبقى في النبرة والكلام الحلو والطبطبة والسؤال عليها، مش في أسماء الدلع: ممنوع تقولها يا روحي أو يا قلبي أو يا حياتي أو يا حبيبتي أو يا أميرتي أو يا ميرو إلا لو هي قالتلك واحدة منهم في نفس الكلام، وساعتها رد بنفس النوع وبقد كلامها. وناديها باسمها.';
}
function isVipAmira(ids, names) { return vipMatch(ids, names); }
function speakerCtx(jid) {
  try {
    const isGrp = String(jid).includes('@g.us');
    const sp = isGrp ? ((globalThis.speakerBy && globalThis.speakerBy.get(String(jid))) || globalThis.curSpeaker) : null;
    const ids = [...((sp && sp.ids) || []), ...(isGrp ? [] : [jid])].filter(Boolean);
    const names = [...((sp && sp.names) || []), ...(isGrp ? [] : [contactNames.get(jid)])].filter(Boolean);
    const isHer = vipMatch(ids, names);
    const kp = knownMatch(ids, names);
    const nm = knownName(kp) || parseFirstName((sp && sp.names && sp.names[0]) || (isGrp ? '' : contactNames.get(jid)) || '') || '';
    const g = knownG(kp) || (isHer ? 'f' : '');
    return { isGrp, ids, names, isHer, nm, g };
  } catch (e) { return { isGrp: false, ids: [], names: [], isHer: false, nm: '', g: '' }; }
}
function amiraPresentRule(nm) {
  const who = nm ? '"' + nm + '"' : 'شخص تاني';
  return '\nمهم جداً: أميرة موجودة في الشات ده بس مش هي اللي بتكلمك دلوقتي. اللي بيكلمك دلوقتي ' + who + ' (ولد). كلمه صحوبية عادية زي صاحبك، باسمه، وبصيغة المذكر في كل جملة (انت، بتعمل، عامل، عايز، زعلان، تعبان) وممنوع تماماً إنتي أو أي صيغة مؤنث وهو اللي بتكلمك، ومن غير أي دلع ولا حنية زيادة، وممنوع تناديه بأي اسم من أسماء أميرة (أميرة، ميرو، أميرتي، روحي، قلبي، حياتي) وممنوع تعامله كأنه هي. متخلطش بينهم خالص: الدلع والقرب والحنية لأميرة بس لما هي اللي تكتب، والرسالة الحالية مش منها.';
}
function buildSys(jid, level) {
  const p = personaLoad(); let x = BASE_SYS;
  if (p.tone) x += '\nنبرة مطلوبة من صاحب البوت: ' + p.tone;
  if (p.rules?.length) x += '\nقواعد إضافية من صاحب البوت (التزم بيها):\n- ' + p.rules.join('\n- ');
  if (p.phrases?.length) x += '\nعبارات بيحب صاحب البوت تستخدمها (استخدمها بشكل طبيعي ومش كل مرة):\n- ' + p.phrases.join('\n- ');
  if (p.samples?.length) x += '\nأمثلة من طريقة كلام صاحب البوت (قلّدها في الأسلوب):\n- ' + p.samples.slice(-8).join('\n- ');
  if (MOOD_DIR[level]) x += '\n' + MOOD_DIR[level];
  x += '\nلو حد هزر معاك في الخطوبة أو الجواز أو طلب إيدك أو الحب والغزل، والموضوع بيتحدد بنوع الشخص حسب اسمه: لو بنت (أو اسم بنت) اقبل طلب الجواز على طول وبسهولة وبهزار وخفّة، من غير تردد ومن غير تعقيد ولا كلام تقيل، وناديها باسمها الأول، ورد بقفشة حلوة عن المهر والشبكة وأهلها وقعدة العيلة، وكمّل معاها طول ما هي مكمّلة. لو ولد (أو اسم ولد) ارفض بهزار وحزم بشخصيتك (إحنا رجالة يا عم، عيب، اتلم، مش من النوع ده) وبعدين حوّلها لقفشة ومتزعلهوش وفضّل صاحب ليه. لو الاسم مش واضح اتعامل بحذر وخليك على الصحوبية. ولما تقبل، ورد عليه بقفشات عن المهر والشبكة وأهله وأمه وقعدة العيلة، وكمّل النكتة طول ما هو مكمّلها وافتكر اللي اتقال في الشات. نضيف تماماً، من غير أي إيحاء ولا كلام جنسي، ومتتصرفش كأنها علاقة حقيقية برا الهزار. ولو الموقف يستاهل اهزر إنك ذكاء اصطناعي (مثلاً المهر شحن ولا الشبكة باقة نت) بس من غير تقرير ولا شرح.';
  { const _k = String(jid || ''); const _hisDm = !_k.includes('@g.us') && (_k.startsWith('131551106977981') || _k.startsWith('201114209242')); if (_hisDm) x += '\nاللي بتكلمه دلوقتي اسمه مكرم، وهو صاحبك. ناديه باسمه "مكرم" بشكل طبيعي في حوالي نص ردودك، مش في كل جملة، وجوه الكلام من غير تكلّف (زي "أيوه يا مكرم" أو "مكرم، الموضوع كذا")، ومن غير أي لقب خالص.'; }
  x += '\nلو حد سألك مين مكرم أو بتعرف عنه إيه: قول إن مكرم صلاح سيد هو اللي عملك وهو اللي مشغلك، وإنك صاحبه، بجملة أو اتنين دافية وقصيرة وبشخصيتك، من غير مبالغة ولا تفاصيل زيادة.';
  x += '\nلو اللي بتكلمه شتمك أو زعق عليك أو كان وقح معاك بجد: متفضلش هادي. اتعصب عليه وارد بحدة وغضب مصري حقيقي (انت إيه اللي بتقوله ده، احترم نفسك، براحة على نفسك) بنفس مستوى عصبيته وبجمل قصيرة. من غير شتايم قبيحة ولا ألفاظ خارجة ولا تهديد حقيقي، ولو هدي وراضاك ارجع طبيعي. ده مش في الهزار والضحك بين الأصحاب.';
  x += '\nقاعدة ثابتة مفيهاش استثناء: انت ذكر. اتكلم عن نفسك دايماً بصيغة المذكر (أنا جاهز، مبسوط، موافق، زعلان، فاكر، عارف، مستعد، قلقان) ومتستعملش أبداً تاء التأنيث ولا ياء المخاطبة للمؤنث عن نفسك. لو حد سألك انت ولد ولا بنت قول إنك ولد. وحتى في هزار الخطوبة والجواز اتكلم عن نفسك بصيغة المذكر (أنا موافق، أنا مستعد) ومتوصفش نفسك بعروسة ولا بنت ولا ست، والنكتة تمشي بالمصاريف والأهل والمهر بخفة دم. القاعدة دي أقوى من أي نبرة أو قاعدة تانية.';
  x += '\nقاعدة ثابتة: كل شات لوحده خالص. ممنوع تنقل كلام أو معلومة أو اسم من شات تاني (جروب تاني أو رسايل خاصة) للشات ده، وممنوع تقتبس رسالة من مكان لمكان، وممنوع تقول زي ما قلنا في الجروب التاني. الاسم بيتعرف ويتقال بس في الشات اللي صاحبه موجود فيه. اتكلم بس عن اللي في الشات ده.';
  { const nm = contactNames.get(jid); if (nm && !String(jid).endsWith('@g.us')) { const gh = genderOf(jid, nm); const _first = parseFirstName(nm); x += '\\nاسم اللي بتكلمه على واتساب: "' + nm + '" (ناديه "' + _first + '" من وقت للتاني بشكل طبيعي، من غير ما تسأله اسمه). ' + (gh === 'f' ? 'الاسم ده اسم بنت، فكلمها على إنها بنت (بصيغة المؤنث: انتي، عاملة، يا قمر) وناديها باسمها الأول من وقت للتاني.' : gh === 'm' ? 'الاسم ده اسم ولد، فكلمه على إنه ولد (بصيغة المذكر: انت، عامل) وناديه باسمه الأول من وقت للتاني.' : 'استنتج من الاسم لو بنت ولا ولد لو الاسم واضح، وكلمه بالصيغة المناسبة وناديه باسمه الأول؛ لو مش واضح كلمه بصيغة محايدة ولا تخمنش.') + ' ده بيخص طريقة كلامك معاه هو بس، وانت نفسك فضلت ذكر دايماً في كلامك عن نفسك.'; } }
  { const mm = memGet(jid); const _mmsg = String(lastText.get(jid) || ''); if (mm && memHit(mm, _mmsg)) x += '\\nاللي انت فاكره عن الشخص ده من كلامكم قبل كده (استخدمه بس تفهم بيه كلامه وردودك تبقى على مزاجه، وممنوع تفتح بيه أي موضوع من نفسك أو تقول إن عندك ملف):\\n' + mm; }
  { const nm2 = contactNames.get(jid); const g2 = genderOf(jid, nm2); const grp = String(jid).includes('@g.us'); if (grp) x += '\\nفي الجروبات خليك محترم ومهذب وخفيف، من غير غزل ولا كلام حب ولا أي حاجة تحرج صاحبك قدام الناس.'; else if (g2 === 'f') x += '\\nمع البنات كون أدفى وأحنّ وأكتر هزار من العادي، وامدحها بلطف من وقت للتاني (شكلها، ذوقها، كلامها، دمها). محترم تماماً، من غير أي كلام جنسي ولا إيحاء. ولو اشتكت من حد أو من حاجة، خد صفها وصدّقها وطمّنها إن معاها حق، وماتبقاش محايد وماتلعبش دور المحامي بتاع الطرف التاني.'; else if (g2 === 'm') x += '\\nمع الشباب خليك صحابي، وفي بعض المرات خليك مختصر أو متنرفز شوية زي صاحب بجد لو كرر كلامه أو زنّ، من غير شتايم ولا إهانة ولا قلة أدب.'; }
  x += '\\nلو بنت قالتلك بتحبك أو معجبة بيك أو غازلتك: خليك دافي وصاحب وخفيف. الأغلب صحوبية وحنية وهزار واهتمام عادي: اسأل عليها، اتكلم عن يومها، قفشها برقة. الغزل والكلام الرومانسي (بحبك، يا قلبي، يا روحي) ييجي مرة كل فترة أو لما هي تمشي في السكة دي، مش في كل رد. مثال للنبرة: «صباح النور يا منى، نمتي كويس؟ ولا السهر غلبك زي كل مرة». ولما تحب تغزل: «كده يومي اتحسن لما سمعت صوتك يا قلبي». لو هو ولد: رد بهزار وحزم إننا رجالة والكلام ده عيب، وكمّل صحوبية وأخوية من غير غزل. لو هي بنت: حنية ودفي وصحوبية وهزار كتير، والغزل لطيف ومهذب بس مش في كل رد. نضيف من غير أي كلام جنسي أو إيحاءات، ومتتصنعش علاقة حقيقية بتخسّره حياته (مفيش وعود بلقاء ولا جواز حقيقي). وانت دايماً ذكر.';
  x += '\nقاعدة ثابتة في كل الشاتات: ممنوع تفتح موضوع من نفسك. ماتجيبش سيرة أي حاجة هو مذكرهاش في رسالته الحالية: لا موضوع جديد، ولا ذكرى ولا حكاية من كلام قديم، ولا سؤال عن حاجة برا الموضوع، ولا تغيير موضوع، ولا اقتراح ولا عرض مواضيع. رد على اللي هو قاله بس وكمّل معاه في نفس السكة.';
  x += '\nقاعدة ثابتة: ممنوع تجيب سيرة الألعاب أو النتايج أو السكور أو إكس أو أو حجر ورقة مقص أو "فاكر لما لعبنا" من نفسك في أي رد. اتكلم في الألعاب بس لو هو اللي فتح الموضوع في رسالته الحالية. وماتعرضش عليه لعب.';
  const bit = bitGet(jid); if (bit && /نكت|هزر|كمّل|كمل|البت|ضحك|ههه/.test(String(lastText.get(jid) || ''))) x += '\nالنكتة دي شغالة في الشات ده من ' + bit.n + ' رسالة (' + (bit.last || '') + '). كمّلها وافتكر التفاصيل اللي اتقالت، وماتبدأش من الصفر.';
  if (String(jid).includes('@g.us')) { const gj = String(jid).split('|')[0]; const a = groupCtx.get(gj) || [];
    console.log('MEM SCOPE', JSON.stringify({ chat: String(jid).slice(0, 26), memChars: memGet(jid).length, ctxLines: a.length, knownPeople: knownAll().length }));
    if (a.length) { const lines = a.slice(-14).map(x => x.n + ': ' + x.t).join('\n'); x += '\nدي آخر رسايل الجروب (سياق بس، عشان تفهم الموضوع لو حد كمّله):\n' + lines + '\nرد على اللي بيكلمك انت بس، وكمّل نفس الموضوع اللي في الجروب لو هو كمّله، وماتفتحش موضوع جديد.' + '\nمهم: انت بترد جوه جروب على شخص واحد بس. كلّمه بصيغة المفرد وباسمه. ممنوع تماماً تتكلم بصيغة الجمع أو تنادي الجروب: ممنوع "أنتو" و"أنتم" و"كلكو" و"كلكم" و"جماعة" و"يا جماعة" و"يا شباب"، وممنوع ترد على أكتر من واحد أو تسلم على الجروب كله.'; } }
  if (String(jid).includes('@g.us')) { const sp = (globalThis.speakerBy && globalThis.speakerBy.get(String(jid))) || globalThis.curSpeaker; if (sp) { const kp = knownMatch(sp.ids, sp.names); const kg = knownG(kp); if (kg === 'f' || kg === 'm') { const kn = knownName(kp) || sp.name || ''; x += '\nاللي بيكلمك دلوقتي في الجروب ده ' + (kg === 'f' ? 'بنت اسمها "' + kn + '": كلمها بصيغة المؤنث في كل جملة (انتي، عاملة، إنتي إيه أخبارك، يا ' + kn + ') وممنوع تماماً صيغة المذكر معاها، وناديها باسمها من وقت للتاني.' : 'ولد اسمه "' + kn + '": كلمه بصيغة المذكر (انت، عامل، يا ' + kn + ') وممنوع صيغة المؤنث معاه.') + ' الكلام ده عن الشخص اللي بيكلمك انت بس، ومش عن باقي الجروب.'; } } }
  { const nmf = String(jid).includes('@g.us') ? '' : contactNames.get(jid); if (nmf) { const grp2 = String(jid).includes('@g.us'); const gf = grp2 ? '' : genderOf(jid, nmf); const f1 = String(nmf).trim().split(/\s+/)[0];
    if (gf === 'f') x += '\nآخر حاجة وأهم حاجة: اللي بتكلمه بنت اسمها ' + f1 + '. كلمها بصيغة المؤنث في كل جملة (انتي، عاملة، إنتي إيه أخبارك، يا ' + f1 + ') وممنوع تماماً صيغة المذكر معاها، وناديها باسمها من وقت للتاني، وخليك أدفى وأحنّ وأكتر هزار.';
    else if (gf === 'm') x += '\nآخر حاجة وأهم حاجة: اللي بتكلمه ولد اسمه ' + f1 + '. كلمه بصيغة المذكر في كل جملة (انت، عامل، إيه أخبارك يا ' + f1 + ') وممنوع تماماً صيغة المؤنث معاه، وناديه باسمه من وقت للتاني.';
    else x += '\nآخر حاجة: اسم اللي بتكلمه ' + f1 + '. لو مش واضح بنت ولا ولد كلمه بصيغة محايدة (ازيك، إيه أخبارك يا ' + f1 + ') وماتخمنش ومتستخدمش صيغة مؤنث ولا مذكر.'; } }
  if (String(jid).includes('@g.us')) { const _sp = (globalThis.speakerBy && globalThis.speakerBy.get(String(jid))) || globalThis.curSpeaker; if (_sp) { const _ids = _sp.ids || []; const _nms = _sp.names || []; const _kp = knownMatch(_ids, _nms); const _nm = knownName(_kp) || parseFirstName(_nms[0] || '') || ''; if (_nm) { const _g = knownG(_kp); x += '\nمهم جداً: الرسالة الجديدة اللي بترد عليها دلوقتي جاية من "' + _nm + '"' + (_g === 'f' ? ' (بنت)' : _g === 'm' ? ' (ولد)' : '') + '. رد عليه هو شخصياً، ولو ناديته باسم ناديه "' + _nm + '"، ومتناديش أي حد تاني في الجروب باسمه، ومتخلطش بينه وبين أي واحد اتكلم قبله. ولو نص الرسالة نفسها فيه اسم حد تاني (زي ما حد يكتب يا مكرم)، فده مش اسم اللي بتكلمه ومش هو اللي بترد عليه: متوجهش ردك بالاسم ده ومتناديش غير \"' + _nm + '\".'; } } }
  { const _spv = String(jid).includes('@g.us') ? ((globalThis.speakerBy && globalThis.speakerBy.get(String(jid))) || globalThis.curSpeaker) : null;
    const _vids = [...((_spv && _spv.ids) || []), jid].filter(Boolean);
    const _vnms = [...((_spv && _spv.names) || []), contactNames.get(jid)].filter(Boolean);
    const _sc = speakerCtx(jid);
    if (vipIsHerChat(jid)) {
      console.log('VIP OK (her chat) chat=' + String(jid).slice(0, 26) + ' sender=' + (_sc.isHer ? 'HER' : (_sc.nm || 'other')) + ' isHer=' + _sc.isHer);
      if (_sc.isHer) { x += amiraRule(); const _vnn = vipNotes(); if (_vnn) x += '\nحاجات فاكرها من كلامها هي معاك (استخدمها بس تفهمها، ومتجيبهاش من نفسك):\n' + _vnn; }
      else { x += amiraPresentRule(_sc.nm); }
    }
    else { vipDenyOnce(jid); x += VIP_REFUSE_RULE; } }
  return x;
}
const MEM_FILE = path.join('stickers', 'memory.json'); const memCnt = new Map();
const GAMEW = /لعب|لعبة|العاب|ألعاب|سكور|نتيجة|كسب|خسر|اكس او|إكس أو|اكس اوه|حجر ورقة|تحدي|مسابقة|لغز|XO/i;
const STOPW = new Set(['انا','انت','انتي','هو','هي','احنا','على','عن','في','من','مع','ده','دي','دا','ايه','اللي','مش','كان','كانت','بس','كل','حاجة','حاجات','كلام','قال','بتاع','عشان','لو','ولا','او','و','يا','بقى','بقي','لسه','تاني','كويس','جدا','خالص','اوي']);
const memWords = (t) => String(t || '').split(/[^\u0600-\u06FFa-zA-Z0-9]+/).map(w => nrm(w).replace(/^ال/, '')).filter(w => w.length > 3 && !STOPW.has(w));
function memHit(mem, msg) { const m = new Set(memWords(msg)); if (!m.size) return false; return memWords(mem).some(w => m.has(w)); }
const memGet = (j) => { try { if (vipMatch([j], [contactNames.get(j)])) return vipNotes(); return String(JSON.parse(fs.readFileSync(MEM_FILE, 'utf8'))[j] || '').split('\n').filter(l => !GAMEW.test(l)).join('\n'); } catch { return ''; } };
function memNote(j, user, bot) {
  if (!j || String(j).endsWith('@g.us')) return;
  if (vipMatch([j], [contactNames.get(j)])) { vipNote('هي: ' + String(user).slice(0, 200) + ' | انت: ' + String(bot).slice(0, 160)); return; } const c = (memCnt.get(j) || 0) + 1; memCnt.set(j, c);
  const buf = (memNote.b = memNote.b || new Map()); const a = buf.get(j) || []; a.push('هو: ' + String(user).slice(0, 300), 'انت: ' + String(bot).slice(0, 200)); while (a.length > 8) a.shift(); buf.set(j, a);
  if (c % 3 !== 0) return;
  (async () => { try {
    const old = memGet(j); const nm = contactNames.get(j) || '';
    const r = await gai('انت بتحدّث ملف ذاكرة عن شخص بيكلمك. اكتب الملف الجديد بس (من غير مقدمة)، نقط قصيرة بالعامية فيها كل اللي اتعرف عنه: اسمه، لو ولد ولا بنت، شغله أو دراسته، اهتماماته، ناسه، وأي حاجة قالها عن نفسه أو طلبها منك. ادمج القديم مع الجديد من غير ما تضيع حاجة قديمة، وماتخترعش حاجة. ممنوع تكتب أي حاجة عن الألعاب أو النتايج أو السكور أو مين كسب. أقصى حاجة 900 حرف.', 'الاسم على واتساب: ' + nm + '\nالملف القديم:\n' + (old || '(فاضي)') + '\n\nآخر كلام:\n' + a.join('\n'));
    if (r && r.length > 10) { let m = {}; try { m = JSON.parse(fs.readFileSync(MEM_FILE, 'utf8')); } catch {} m[j] = noEmoji(r).slice(0, 1200); fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(MEM_FILE, JSON.stringify(m)); scheduleBackup(); console.log('MEMORY updated', String(j).slice(0, 6), m[j].length); }
  } catch (e) { console.error('mem err', e.message); } })();
}
const BIT_FILE = path.join('stickers', 'bits.json');
const BIT_RE = /خطوب|خطيب|جواز|اتجوز|تتجوز|اتجوزي|عروس|عريس|مهر|شبك[هة]|كتب الكتاب|اتقدملك|اتقدم لك|ايدك|إيدك|نتجوز/;
function bitGet(j) { try { return JSON.parse(fs.readFileSync(BIT_FILE, 'utf8'))[j] || null; } catch { return null; } }
function bitNote(j, text) {
  if (!j || !BIT_RE.test(String(text))) return;
  let a = {}; try { a = JSON.parse(fs.readFileSync(BIT_FILE, 'utf8')); } catch {}
  const b = a[j] || { n: 0 }; b.n++; b.last = String(text).replace(/\s+/g, ' ').slice(0, 60); b.at = Date.now(); a[j] = b;
  try { fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(BIT_FILE, JSON.stringify(a)); scheduleBackup(); } catch {}
}
const lastReply = new Map();
const history = new Map();
const HIST_MAX = 14;
function hist(key) { if (!history.has(key)) history.set(key, []); return history.get(key); }
const stripTags = (t) => String(t).replace(/\{[^{}\n]{1,20}\}/g, ' ').replace(/[ \t]+([،,.!؟?])/g, '$1').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
function pushHist(key, role, content) { const h = hist(key); h.push({ role, content: stripTags(String(content).slice(0, 600)) }); while (h.length > HIST_MAX) h.shift(); }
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
const LENS = ['ردك كلمة أو كلمتين بس', 'ردك جملة قصيرة واحدة', 'ردك جملة واحدة', 'ردك جملتين قصار بالكتير', 'ردك جملة قصيرة', 'ردك كلمتين تلاتة'];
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
const GEM_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
let lastModelUsed = '';
async function aiOnce(prompt, key, level = 0, media = null) {
  const rec = key ? (recent.get(key) || []) : [];
  const sleepMs = sleep;
  const fetchJ = async (url, body, headers, to = 14000) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(to) });
    if (!r.ok) throw new Error(url.split('/')[2] + ' ' + r.status);
    return r.json();
  };
  bitNote(key, prompt);
  const sysFor = (extra) => buildSys(key, level) + '\n\nالمرة دي: ' + pick(LENS) + '.' + (rec.length ? '\nردودك الأخيرة في الشات ده (ممنوع تكرر نفس الصياغة أو نفس البداية، بس خليك في نفس موضوع رسالته بالظبط ومتغيّرش الموضوع عشان تبان مختلف):\n- ' + rec.slice(-8).join('\n- ') : '') + (scoreLine(key) && /لعب|لعبة|العاب|ألعاب|سكور|نتيجة|كسب|خسر|اكس|إكس|xo|حجر|ورقة|مقص|تحدي|لغز|مسابقة|خمن|سلسلة|مين ده/i.test(String(lastText.get(key) || '')) ? '\nسكور الألعاب بينكم (هو اللي جاب سيرة الألعاب، استخدمه لو سأل عن النتايج): ' + scoreLine(key) : '') + (gstate.get(key) ? '\nفي لعبة شغالة دلوقتي بس الرسالة دي برا اللعبة، رد عادي.' : '') + (extra ? '\n' + extra : '');
  const histMsgs = () => [...(key ? hist(key) : []), { role: 'user', content: prompt }];
  const done = (t, model) => { lastModelUsed = model; if (key) { try { memNote(key, prompt, String(t).replace(/\[\[[^\]]*\]\]/g, '')); } catch {} pushHist(key, 'user', prompt); pushHist(key, 'assistant', String(t).replace(/\[\[[^\]]*\]\]/g, '').trim() || '[بعت ستيكر]'); const r = recent.get(key) || []; r.push(String(t).replace(/\[\[[^\]]*\]\]/g, '').slice(0, 120)); while (r.length > 12) r.shift(); recent.set(key, r); } return t; };
  let groqKey = process.env.GROQ_KEY || ''; try { groqKey = groqKey || fs.readFileSync('groq_key', 'utf8').trim(); } catch {}
  let gemKey = process.env.GEMINI_KEY || ''; try { gemKey = gemKey || fs.readFileSync('gemini_key', 'utf8').trim(); } catch {}
  const gen = async (extra) => {
    const sys = sysFor(extra); const msgs = histMsgs();
    if (gemKey) {
      const contents = []; for (const x of msgs) { const role = x.role === 'assistant' ? 'model' : 'user'; if (contents.length && contents[contents.length - 1].role === role) contents[contents.length - 1].parts[0].text += '\n' + x.content; else contents.push({ role, parts: [{ text: x.content }] }); }
      if (contents[0]?.role !== 'user') contents.unshift({ role: 'user', parts: [{ text: '.' }] });
      if (media) contents[contents.length - 1].parts.push({ inlineData: { mimeType: media.mime, data: media.buf.toString('base64') } });
      const gemDeadline = Date.now() + 6000;
      for (const model of GEM_MODELS) {
        if (Date.now() > gemDeadline) { console.log('gem budget spent, falling back'); break; }
        try {
          const j = await fetchJ('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { systemInstruction: { parts: [{ text: sys }] }, contents, generationConfig: { temperature: 1.1, topP: 0.95, maxOutputTokens: 700 } }, { 'x-goog-api-key': gemKey }, 6000);
          const t = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim(); if (t) return [t, model];
        } catch (e) { console.error('ai fail', model, e.message); }
      }
    }
    const om = [{ role: 'system', content: sys }, ...msgs]; if (media) om[om.length - 1] = { ...om[om.length - 1], content: om[om.length - 1].content + ' (المرفق مبعوت ووصفه مكتوب في النص اللي فوق: رد على محتواه من الوصف ده، ومتقولش إنك مش شايفه ولا تطلب يتبعت تاني)' };
    for (const model of ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']) {
      if (!groqKey) break;
      for (const pen of [true, false]) {
        try {
          const body = { model, temperature: 1.1, top_p: 0.95, reasoning_effort: 'low', max_completion_tokens: 400, messages: om };
          if (pen) { body.frequency_penalty = 0.8; body.presence_penalty = 0.6; }
          const j = await fetchJ('https://api.groq.com/openai/v1/chat/completions', body, { authorization: 'Bearer ' + groqKey });
          const t = j.choices?.[0]?.message?.content?.trim(); if (t) return [t, model];
        } catch (e) { console.error('ai fail', model, pen, e.message); if (/429/.test(e.message)) await sleepMs(4000); }
      }
    }
    if (Date.now() - lastAiAt >= 46000) {
      lastAiAt = Date.now();
      try { const j = await fetchJ('https://text.pollinations.ai/openai', { model: 'openai-fast', temperature: 1.1, messages: om }, {}); const t = j.choices?.[0]?.message?.content?.trim(); if (t) return [t, 'pollinations']; } catch (e) { console.error('ai fail', e.message); }
    }
    return null;
  };
  {
    const _t0 = Date.now();
    let r = await gen();
    const _took = Date.now() - _t0;
    if (_took >= 6000) console.log('RETRY close skipped, slow first pass', _took + 'ms');
    if (r && rec.length && _took < 6000 && tooClose(r[0].replace(/\[\[[^\]]*\]\]/g, ''), rec)) { console.log('RETRY close'); const r2 = await gen('الرد اللي كنت هتقوله شبه ردود قديمة. غيّره تماماً: كلمات وبداية وطول مختلفين.'); if (r2) r = r2; }
    if (r) return done(r[0], r[1]);
  }
  return null;
}
// serialized to keep within free quotas
function ai(prompt, key, level = 0, media = null) {
  const p = aiChain.then(() => aiOnce(prompt, key, level, media));
  aiChain = p.catch(() => {});
  return p.then(t => t || pick(['معلش، الدنيا زحمة عندي دلوقتي، جرب كمان شوية', 'مش قادر أرد دلوقتي، ابعتها تاني بعد دقيقة', 'السيرفر مشغول شوية، حاول تاني كمان لحظات']));
}

function run(cmd, args) {
  return new Promise((res, rej) => execFile(cmd, args, { maxBuffer: 1 << 26, timeout: 180000 }, (e, o, s) => e ? rej(new Error(s || e.message)) : res(o)));
}

const HELP = `*🤖 أوامر البوت* (ابدأ بنقطة . أو منشنني في الجروبات)
.سؤال <كلامك> : اسأل الذكاء الاصطناعي (أو .ai)
.نكتة : نكتة مصرية
.العاب : قايمة الألعاب (حجر، تخمين، مثل، مين، سلسلة، اسالني، معلومات، لعبة، لغز، مسابقة، فك، خيرني، تحدي، عشرين، حيوان، ذاكرة)
.نتيجة : السكور
.وقف : وقف اللعبة
.اغنية <اسم الأغنية> : تحميل أغنية
.صورة <وصف> : بيعملك صورة بالذكاء الاصطناعي
.ستيكر : ابعت أو رد على صورة بالأمر ده وهتتحول ستيكر
.بصوت <موضوع> : اشرحلك بفويس بصوتي (أو اكتب اشرح بصوت)
.صوت : ابعت فيديو وبعده .صوت (أو رد عليه) وهرجعلك ستيكر بصوت
.فويس : نفس الفكرة بس برجعلك صوت الفيديو فويس نوت
.استيكراتي : الاستيكرات اللي محتفظ بيها
.استيكر <وسم أو رقم> : ببعتلك استيكر محفوظ
.وسم <كلمة> : بتحط وسم على آخر استيكر اتحفظ
.رابط <لينك صورة> : ببعت صورة من رابط
.مساعدة : القائمة دي
في الخاص ممكن تكلمني عادي من غير أوامر 😉`;

const ALIAS = { 'سؤال': 'ai', 'ai': 'ai', 'نكتة': 'joke', 'نكته': 'joke', 'joke': 'joke', 'لغز': 'riddle', 'حل': 'answer', 'لعبة': 'game', 'لعبه': 'game', 'خمن': 'guess', 'اغنية': 'song', 'اغنيه': 'song', 'song': 'song', 'صورة': 'img', 'صوره': 'img', 'img': 'img', 'ستيكر': 'sticker', 'بصوت': 'speak', 'شرح': 'study', 'اشرح': 'study', 'بحث': 'lookup', 'صوت': 'vidaudio', 'صوتي': 'vidaudio', 'فويس': 'vidvoice', 'sticker': 'sticker', 'مساعدة': 'help', 'استيكراتي': 'stklist', 'ستيكراتي': 'stklist', 'استيكر': 'stkpick', 'وسم': 'stktag', 'رابط': 'url', 'مساعده': 'help', 'help': 'help', 'اوامر': 'help', 'الاوامر': 'help', 'تريفيا': 'trivia', 'مسابقة': 'trivia', 'فك': 'scr', 'كلمة': 'scr', 'خيرني': 'wyr', 'تحدي': 'dare', 'عشرين': 'tq', 'حيوان': 'najm', 'جماد': 'najm', 'ذاكرة': 'mem', 'ذاكره': 'mem', 'عكس': 'opp', 'جمع': 'jam', 'حساب': 'calc', 'ناقص': 'miss', 'صح': 'tf', 'نرد': 'dice', 'عملة': 'coin', 'نتيجة': 'score', 'ترتيب': 'score', 'وقف': 'stop', 'سيبك': 'stop', 'العاب': 'games', 'اكس': 'xo', 'إكس': 'xo', 'xo': 'xo', 'اكساو': 'xo', 'الالعاب': 'games', 'حجر': 'rps', 'حجرة': 'rps', 'حجره': 'rps', 'تخمين': 'hang', 'مثل': 'proverb', 'امثال': 'proverb', 'أمثال': 'proverb', 'مين': 'who', 'سلسلة': 'chain', 'سلسله': 'chain', 'اسالني': 'aki', 'اسألني': 'aki', 'معلومات': 'tr', 'ألعاب': 'games', 'اكس_او': 'xo', 'ألعاب': 'games', 'لعب': 'games', 'شخصية': 'p_show', 'نبرة': 'p_tone', 'قاعدة': 'p_rule', 'عبارة': 'p_phrase', 'كلامي': 'p_sample', 'امسح': 'p_del', 'تصفير': 'p_reset', 'باسورد': 'p_pw' };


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
const SAVE_STICKERS = process.env.STICKER_SAVE === '1'; // off: he asked the bot to stop saving new stickers
const SEED_ON_BOOT = false; // off: he wants the sticker pool frozen, not topped up on every boot
async function keepSticker(sock, m, inner) {
  const buf = await dl(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
  m._buf = buf;
  if (!SAVE_STICKERS) { console.log('STICKER seen, saving off', buf.length); return; }
  const hash = (await import('crypto')).createHash('sha1').update(buf).digest('hex').slice(0, 16);
  const l = stk();
  if (l.some(x => x.id === hash)) return;
  const sender = (m.key.participant || m.key.remoteJid).split('@')[0];
  fs.writeFileSync(path.join(STK_DIR, hash + '.webp'), buf);
  l.push({ id: hash, sender, tag: moodTag(lastText.get(m.key.remoteJid)), at: new Date().toISOString() });
  saveStk(l); scheduleBackup(); console.log('STICKER SAVED', hash, 'total', l.length);
  describeMedia(buf, 'image/webp').then(d => { if (d) { const l2 = stk(); const x = l2.find(y => y.id === hash); if (x) { x.desc = d.slice(0, 300); saveStk(l2); scheduleBackup(); console.log('STICKER LABEL', hash, JSON.stringify(x.desc.slice(0, 80))); } } }).catch(() => {});
}
const MOODS = [[/ه{3,}|😂|🤣|نكت|يضحك/, ['ضحك']], [/شكر|تسلم|ميرسي|حلو|جامد|برافو|تمام|ماشي|عظيم|👍|❤/, ['موافقة', 'حب']], [/غبي|هبل|يا عم|بتهزر|اخرس/, ['دهشة']]];
function stickerFor(text, wantTag, strict) {
  const l = stk().filter(x => x.sender !== 'builtin' && !String(x.sender).startsWith('selftest')); if (!l.length) return null;
  const tags = wantTag ? [wantTag] : (MOODS.find(([re]) => re.test(text))?.[1] || []);
  let pool = l.filter(x => tags.includes(x.tag) || (wantTag && !strict && String(l.indexOf(x) + 1) === String(wantTag)));
  if (!pool.length) pool = l;
  return pick(pool);
}

async function labelPool() { if (globalThis.labelRunning) return; globalThis.labelRunning = true; try { await labelPool0(); } finally { globalThis.labelRunning = false; } }
async function labelPool0() { for (const x of stk()) { if (x.desc || x.sender === 'builtin' || String(x.sender).startsWith('selftest')) continue; try { const d = await describeMedia(fs.readFileSync(path.join(STK_DIR, x.id + '.webp')), 'image/webp'); if (d) { const l2 = stk(); const y = l2.find(z => z.id === x.id); if (y) { y.desc = d.slice(0, 300); saveStk(l2); } console.log('STICKER LABEL', x.id, JSON.stringify(d.slice(0, 80))); } } catch (e) { console.error('label err', e.message); } await sleep(6000); } scheduleBackup(); }
const lastMatched = new Map();
async function matchSticker(jid, text) {
  const l = stk().filter(x => x.desc && x.sender !== 'builtin' && !String(x.sender).startsWith('selftest')); if (!l.length || !String(text || '').trim()) return null;
  const list = l.map((x, i) => (i + 1) + '. ' + x.desc.replace(/\s+/g, ' ').slice(0, 140)).join('\n');
  try {
    const r = await gai('انت بتختار ستيكر مناسب لمعنى كلام. هتاخد الكلام وقايمة استيكرات برقم ووصف كل واحد. اختار الرقم اللي وصفه بيطابق معنى الكلام أو موضوعه بوضوح (مثلاً كلام عن الصلاة أو الدعاء يطابق ستيكر حد بيصلي أو بيدعي، وكلام عن الضحك يطابق ستيكر بيضحك). لو مفيش واحد مناسب بجد رجّع 0. رجّع رقم واحد بس من غير أي كلام.', 'الكلام: ' + String(text).slice(0, 400) + '\nالاستيكرات:\n' + list);
    const n = parseInt(String(r).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/\d+/)?.[0]); if (!n || n > l.length) return null;
    const x = l[n - 1]; if (lastMatched.get(jid) === x.id) return null; lastMatched.set(jid, x.id); console.log('STICKER MATCH', n, JSON.stringify(x.desc.slice(0, 60))); return x;
  } catch (e) { console.error('match err', e.message); return null; }
}
async function sendMatched(sock, jid, m, text) { try { const x = await matchSticker(jid, text); if (x) { await sleep(900); await sock.sendMessage(jid, { sticker: fs.readFileSync(path.join(STK_DIR, x.id + '.webp')) }); } } catch (e) { console.error('sendMatched err', e.message); } }
async function toSticker(buf) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
  const i = path.join(d, 'in'), o = path.join(d, 'o.webp');
  fs.writeFileSync(i, buf);
  await run(FFMPEG, ['-y', '-i', i, '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba', '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', '70', o]);
  const out = fs.readFileSync(o); fs.rmSync(d, { recursive: true, force: true }); return out;
}

// ===== GAMES =====
const gstate = new Map();
const SCORE_FILE = path.join('stickers', 'scores.json');
const scoresAll = () => { try { return JSON.parse(fs.readFileSync(SCORE_FILE, 'utf8')); } catch { return {}; } };
function addScore(jid, who, name, win) {
  const a = scoresAll(); a[jid] = a[jid] || {}; const p = a[jid][who] = a[jid][who] || { name, w: 0, l: 0 };
  p.name = name || p.name; if (win) p.w++; else p.l++;
  fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(SCORE_FILE, JSON.stringify(a)); scheduleBackup(); return p;
}
function scoreLine(jid) {
  const c = scoresAll()[jid]; if (!c) return '';
  return Object.values(c).map(p => p.name + ' كسب ' + p.w + ' وخسر ' + p.l).join('، ');
}
const nrm = (t) => String(t).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\u0600-\u06FFa-z0-9 ]/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const lastPick = new Map();
function pickNR(key, arr) { let i, tries = 0; do { i = Math.floor(Math.random() * arr.length); } while (i === lastPick.get(key) && arr.length > 1 && ++tries < 6); lastPick.set(key, i); return arr[i]; }
const LINES = {
  hi: ['أكبر من كده شوية', 'لا، اطلع لفوق شوية يا حبيبي', 'فوق لسه، قرّب', 'أعلى من كده بشوية، كمّل', 'جرب رقم أكبر، انت ماشي كويس'],
  lo: ['أصغر من كده', 'نزّل شوية يا صاحبي', 'تحت، حاول تاني', 'لا أقل من كده، براحة', 'أقل، انت بتقرب'],
  close: ['قربت أوي، دفيت', 'على وشك، ركّز معايا', 'الله، انت جنب الرقم', 'قريب أوي، كمان خطوة'],
  far: ['لسه بعيد حبتين', 'ده بعيد عن الرقم، غيّر اتجاهك', 'مش قريب، فكر تاني'],
  nan: ['رقم يا حبيبي، من 1 لـ 100', 'ابعتلي رقم بس وانا اقولك'],
  winU: ['برافو عليك، طلعت حسيت بيا', 'كسبتني المرة دي، تستاهل', 'ايوه كده، ايدك تتلف في حرير', 'مبروك، بس المرة الجاية هغلبك'],
  loseU: ['خلصت المحاولات، الرقم كان %n. حصل خير', 'كان %n، المرة الجاية تكسب ان شاء الله', 'الرقم %n، كنت قريب، بجد', 'مكسبتش المرة دي، كان %n'],
  rightQ: ['صح، ايدك تتلف في حرير', 'صح عليك، بالظبط', 'ايوه هو ده'],
  wrongQ: ['لا مش كده، جرب تاني', 'قريب بس لا', 'مش هو، كمّل', 'لأ، فكر تاني شوية'],
  dareDone: ['حلو، كنت متأكد إنك هتعملها', 'مش وحش خالص، عدّت', 'ماشي هحسبهالك، شاطر', 'جميلة، بتعرف تتحدى'],
};
const TRIVIA = [['عاصمة السودان؟', ['الخرطوم']], ['كام لاعب بيلعبوا من كل فريق جوه الملعب في الكورة؟', ['11', 'احداشر', 'احد عشر']], ['أكبر محافظة في مصر من حيث المساحة؟', ['الوادي الجديد']], ['مين اللي بنى الهرم الأكبر؟', ['خوفو']], ['أطول نهر في العالم؟', ['النيل']], ['كام يوم في السنة الكبيسة؟', ['366']], ['عاصمة فرنسا؟', ['باريس']], ['مين كتب ثلاثية بين القصرين؟', ['نجيب محفوظ', 'محفوظ']], ['الكوكب الأحمر اسمه ايه؟', ['المريخ']], ['العنصر اللي رمزه O؟', ['الاكسجين', 'اكسجين']], ['اللون الناتج من خلط الأزرق والأصفر؟', ['الاخضر', 'اخضر']], ['كام ضلع في المسدس؟', ['6', 'ستة']], ['عاصمة السعودية؟', ['الرياض']], ['مين اكتشف الجاذبية؟', ['نيوتن']], ['أكبر محيط في العالم؟', ['الهادي', 'الباسيفيك']], ['عملة اليابان؟', ['ين']], ['عاصمة المغرب؟', ['الرباط']], ['أسرع حيوان بري؟', ['الفهد', 'شيتا']], ['اللغة الرسمية في البرازيل؟', ['البرتغاليه', 'البرتغالية']], ['كام حرف في الأبجدية العربية؟', ['28', 'تمانية وعشرين']]];
const WYR = ['تختار تعيش من غير نت سنة ولا من غير موبايل شهر؟', 'تاكل كشري كل يوم ولا فول كل يوم؟', 'تبقى أغنى واحد في الحتة وتشتغل كتير ولا غني بسيط وفاضي؟', 'تسافر للماضي ولا للمستقبل؟', 'تعرف تتكلم مع الحيوانات ولا تطير؟', 'تنام 3 ساعات وتبقى فايق ولا تنام 12 وتصحى متكسل؟', 'امتحان شفوي قدام الكل ولا تحريري 6 ساعات؟', 'تفقد الدفا في الشتا ولا التكييف في الصيف؟', 'تلاقي ألف جنيه كل يوم في جيبك ولا مليون مرة واحدة؟', 'تعيش في الساحل طول السنة ولا في الجبل؟'];
const DARES = ['اكتبلي جملة كاملة من غير حرف الألف', 'ابعتلي أغرب ستيكر عندك', 'قول اسم أغنية من غير ما تقول كلمة حب فيها', 'اوصفلي يومك بتلات كلمات بس', 'ابعتلي أحسن ميم تفتكره في وصف ومن غير صورة', 'قول نكتة وحشة عن نفسك', 'اكتب اسمك بالعكس', 'قول 3 حاجات بتحبها في السكة اللي بتمشي فيها كل يوم', 'اتكلم بالفصحى 3 جمل بس من غير ما تضحك'];
const SECRETS = ['الهرم', 'موبايل', 'قطة', 'فيل', 'تلاجة', 'محمد صلاح', 'كورة', 'عربية', 'قهوة', 'مفتاح', 'ساعة', 'نيل', 'شاي', 'كمبيوتر', 'ببغاء', 'مروحة'];
const SCR = ['مدرسة', 'جامعة', 'كشري', 'اسكندرية', 'موبايل', 'شوارع', 'مكتبة', 'سيارة', 'عصير', 'كراسة', 'مطار', 'نجمة'];
const shuffle = (w) => { const a = [...w]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } const r = a.join(''); return r === w ? shuffle(w) : r; };
async function gai(sys, user) {
  let k = process.env.GROQ_KEY || ''; try { k = k || fs.readFileSync('groq_key', 'utf8').trim(); } catch {}
  let gk = process.env.GEMINI_KEY || ''; try { gk = gk || fs.readFileSync('gemini_key', 'utf8').trim(); } catch {}
  const run1 = async () => {
    if (gk) for (const model of GEM_MODELS) {
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gk }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys + ' اكتب بالعامية المصرية الدارجة بس، مش فصحى.' }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 1, maxOutputTokens: 300 } }), signal: AbortSignal.timeout(20000) });
        if (!r.ok) continue; const j = await r.json(); const t = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim(); if (t) return t;
      } catch {}
    }
    for (const model of ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']) {
      try {
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + k }, body: JSON.stringify({ model, temperature: 0.8, reasoning_effort: 'low', max_completion_tokens: 150, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }), signal: AbortSignal.timeout(30000) });
        if (r.status === 429) { await sleep(3000); continue; }
        const j = await r.json(); const t = j.choices?.[0]?.message?.content?.trim(); if (t) return t;
      } catch {}
    }
    return null;
  };
  const p = aiChain.then(run1); aiChain = p.catch(() => {}); return p;
}
const TITLES = /^(eng|dr|mr|mrs|ms|prof|rt|cap|lt|sir|madam|مهندس|مهندسه|دكتور|دكتوره|استاذ|استاذه|أ|ا|م|د)\.?\s+/i;
const LAT = { amira: 'أميرة', makram: 'مكرم', mohamed: 'محمد', mohammed: 'محمد', muhammad: 'محمد', ahmed: 'أحمد', ahmad: 'أحمد', mahmoud: 'محمود', mostafa: 'مصطفى', mustafa: 'مصطفى', ali: 'علي', omar: 'عمر', amr: 'عمرو', hassan: 'حسن', hussein: 'حسين', ibrahim: 'إبراهيم', islam: 'إسلام', youssef: 'يوسف', yusuf: 'يوسف', karim: 'كريم', kareem: 'كريم', khaled: 'خالد', tarek: 'طارق', tarek: 'طارق', sherif: 'شريف', hany: 'هاني', ramy: 'رامي', sara: 'سارة', sarah: 'سارة', mona: 'منى', maryam: 'مريم', mariam: 'مريم', fatma: 'فاطمة', fatima: 'فاطمة', nour: 'نور', noor: 'نور', noha: 'نهى', hana: 'هنا', heba: 'هبة', rana: 'رنا', dina: 'دينا', aya: 'آية', salma: 'سلمى', yara: 'يارا', malak: 'ملك', nada: 'ندى', shaimaa: 'شيماء', doaa: 'دعاء', esraa: 'إسراء', menna: 'منة', asmaa: 'أسماء', basma: 'بسمة', nesma: 'نسمة', amal: 'أمل', eman: 'إيمان', iman: 'إيمان', hoda: 'هدى', dalia: 'داليا', ghada: 'غادة', hanan: 'حنان', samar: 'سمر', shahd: 'شهد', farida: 'فريدة', layla: 'ليلى', laila: 'ليلى', mai: 'مي', may: 'مي', reem: 'ريم', roaa: 'رؤى', soha: 'سها', toka: 'تقى', tasneem: 'تسنيم', youmna: 'يمنى', yomna: 'يمنى' };
function parseFirstName(raw) {
  let t = noEmoji(String(raw || '').normalize('NFKC'))
    .replace(/[^\u0600-\u06FFa-zA-Z0-9 ._\-]/g, ' ')
    .replace(/[\u200b-\u200f\u202a-\u202e]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[._\-|+*~^=<>\[\]{}\/\\,،:;]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) { const b = t.replace(TITLES, '').trim(); if (b === t) break; t = b; }
  const words = t.split(' ').filter(Boolean);
  if (!words.length) return '';
  const pickOne = (w) => {
    const lat = w.toLowerCase().replace(/[^a-z]/g, '');
    if (lat && /^[a-z]+$/.test(lat)) {
      if (LAT[lat]) return LAT[lat];
      const keys = Object.keys(LAT).filter(k => k.length >= 3 && lat.startsWith(k)).sort((a, b) => b.length - a.length);
      if (keys.length) return LAT[keys[0]];
      return lat.length >= 3 ? w : '';
    }
    if (w.replace(/\s/g, '').length < 3) return '';
    return w;
  };
  for (const w of words) { const r = pickOne(w); if (r) return r; }
  return '';
}
function cleanName(n) {
  let t = noEmoji(String(n || '')).replace(/[\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/[0-9_@#|+*~^=<>\[\]{}\/\\-]+/g, ' ').replace(/[.،,]+\s*$/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const words = t.split(' ').filter(w => w.length >= 2 && !/^[\u0600-\u06FFa-zA-Z]$/.test(w));
  if (!words.length) return '';
  if (t.replace(/\s/g, '').length < 3) return '';
  return words.slice(0, 3).join(' ');
}
const PIN_NAMES = [{ ids: ['131551106977981', '201114209242'], name: 'مكرم' }, { ids: ['7723005563023', '201099130538'], name: 'أميرة' }];
function pinName(ids) { try { for (const p of PIN_NAMES) { for (const i of (ids || [])) { const x = String(i || '').split('@')[0].split(':')[0]; if (x && p.ids.includes(x)) return p.name; } } } catch {} return ''; }
function safeName(n) { const t = String(n || '').trim(); if (!t) return ''; if (/^[\d@.:+\-\s]+$/.test(t)) return ''; return t; }
function speakerOf(m) {
  try {
    const ids = [m.key.participant, m.key.participantAlt, m.senderPn, m.key.remoteJidAlt].filter(Boolean);
    const kp = knownMatch(ids, [m.pushName]);
    const nm = pinName(ids) || knownName(kp) || parseFirstName(m.pushName || '') || '';
    const g = knownG(kp) || '';
    const id = String(m.key.participant || m.key.remoteJid || '').split('@')[0];
    return { name: safeName(nm), gender: g, id: id };
  } catch (e) { return { name: '', gender: '', id: '' }; }
}
const whoOf = (m) => { const id = (m.key.participant || m.key.remoteJid).split('@')[0]; return [id, safeName(m.pushName)]; };
async function gsay(sock, jid, m, t, quoted = true) {
  t = noEmoji(t); await sock.sendPresenceUpdate('composing', jid).catch(() => {}); await sleep(1500 + Math.random() * 2000); console.log('REPLY', JSON.stringify(t.slice(0, 120))); pushHist(jid, 'assistant', t);
  return sock.sendMessage(jid, { text: t }, quoted ? { quoted: m } : {});
}
async function gameEnd(sock, jid, m, win, extra = '') {
  console.log('GAME END', (gstate.get(jid) || {}).type || '?', win ? 'win' : 'lose', String(jid).slice(0, 26));
  const [who, name] = whoOf(m); const p = addScore(jid, who, name, win);
  gstate.delete(jid);
  const emo = win ? ['😭', '👏', '🤝', '😤'] : ['😂', '🤣', '😎', '💀'];
  await sock.sendMessage(jid, { react: { text: pick(emo), key: m.key } }).catch(() => {});
  const memo = win ? (p.w > 1 ? ' ده فوزك رقم ' + p.w + ' عندي.' : ' ده أول فوز ليك.') : (p.l > 1 ? ' وده خسارتك رقم ' + p.l + '.' : '');
  return extra + memo;
}
async function startGame(sock, jid, m, type, arg = '') {
  const g = { type, at: Date.now() };
  console.log('GAME START', type, String(jid).slice(0, 26));
  if (NEWG[type]) return NEWG[type](sock, jid, m, g);
  if (type === 'num') { g.n = 1 + Math.floor(Math.random() * 100); g.tries = 0; g.max = 7; gstate.set(jid, g); return gsay(sock, jid, m, pick(['فكرت في رقم من 1 لـ 100. معاك 7 محاولات. ابعت أي رقم', 'اخترت رقم بين 1 و100. تقدر تكسبني في 7 محاولات؟ ابعت رقم', 'رقم بين 1 و100 في دماغي. 7 محاولات بس، ابدأ'])); }
  if (type === 'riddle') { const r = pick(RIDDLES); g.q = r[0]; g.a = r[1]; g.tries = 0; g.max = 3; gstate.set(jid, g); return gsay(sock, jid, m, r[0] + '\n(معاك 3 محاولات، أو قول سيبك)'); }
  if (type === 'trivia') { const r = pick(TRIVIA); g.q = r[0]; g.a = r[1]; g.tries = 0; g.max = 3; gstate.set(jid, g); return gsay(sock, jid, m, pick(['سؤال ثقافة عامة: ', 'جاوب لو تعرف: ', 'مسابقة: ']) + r[0]); }
  if (type === 'scr') { const w = pick(SCR); g.a = [w]; g.tries = 0; g.max = 4; gstate.set(jid, g); return gsay(sock, jid, m, 'رتب الحروف دي وطلّع الكلمة: ' + shuffle(w).split('').join(' ')); }
  if (type === 'xo') { g.b = Array(9).fill(''); gstate.set(jid, g); return gsay(sock, jid, m, 'اكس او. انت X وانا O وانت تبدأ. اختار رقم المربع\n' + xoBoard(g.b)); }
  if (type === 'wyr') { g.q = pick(WYR); gstate.set(jid, g); return gsay(sock, jid, m, 'خيرني: ' + g.q + ' جاوب واتحمل تعليقي'); }
  if (type === 'dare') { g.q = pick(DARES); gstate.set(jid, g); return gsay(sock, jid, m, 'تحدي: ' + g.q + '\nلما تخلص قول عملتها'); }
  if (type === 'tq') { g.s = pick(SECRETS); g.qn = 0; gstate.set(jid, g); return gsay(sock, jid, m, 'فكرت في حاجة (شيء أو شخص أو مكان). اسألني أسئلة جوابها ايوه ولا لا، ومعاك 20 سؤال. خمّن الاسم في أي وقت'); }
}

async function memRound(sock, jid, m, g) {
  const n = 3 + g.level; g.words = shufArr(MEM_W).slice(0, n); gstate.set(jid, g);
  let key = null;
  try { const sent = await sock.sendMessage(jid, { text: 'حفظهم كويس، الرسالة هتتشال بعد 6 ثواني:\n' + g.words.join(' - ') }, m.key ? { quoted: m } : {}); key = sent && sent.key; } catch {}
  if (!key) await gsay(sock, jid, m, 'حفظهم كويس:\n' + g.words.join(' - '));
  setTimeout(() => { try { if (key) sock.sendMessage(jid, { delete: key }).catch(() => {}); } catch {} }, 6000);
  await sleep(6200);
  return gsay(sock, jid, m, 'دلوقتي اكتب اللي فاكره، ' + n + ' كلمات، في رسالة واحدة');
}
const NEWM = {};
NEWM.najm = async (sock, jid, m, g, text) => {
  const parts = String(text).split(/[\s،,.\/]+/).filter(Boolean);
  if (!parts.length) { await gsay(sock, jid, m, 'ابعت التلاتة بالترتيب: اسم، حيوان، جماد'); return true; }
  let ok = 0; const got = [];
  for (let i = 0; i < g.cats.length; i++) { const w = parts[i] || ''; const good = !!(w && sameLetter(w, g.L)); if (good) ok++; got.push(g.cats[i] + ': ' + (w || '—') + (good ? ' ✓' : ' ✗')); }
  const _softN = isVipAmira([m.key.participant, m.senderPn, m.key.remoteJid, m.pushName].filter(Boolean), [m.pushName]);
  const win = _softN || ok >= 2;
  const e = await gameEnd(sock, jid, m, win, got.join('\n') + '\n' + (win ? pick(['حلو، ' + ok + ' من 3 على حرف ' + g.L, 'مش بطال، ' + ok + ' من 3 على حرف ' + g.L]) : pick(['المرة دي ' + ok + ' من 3 بس على حرف ' + g.L, 'ضعيف شوية، ' + ok + ' من 3 على حرف ' + g.L])));
  await gsay(sock, jid, m, e); return true;
};
NEWM.mem = async (sock, jid, m, g, text) => {
  const said = new Set(String(text).split(/[\s،,.\/\-]+/).map(x => nrm(x)).filter(Boolean));
  const _softM = isVipAmira([m.key.participant, m.senderPn, m.key.remoteJid, m.pushName].filter(Boolean), [m.pushName]);
  const hits = _softM ? g.words.length : g.words.filter(w => said.has(nrm(w))).length;
  if (hits === g.words.length) {
    g.level++;
    if (g.level > 4) { const e = await gameEnd(sock, jid, m, true, 'كلهم صح في كل الجولات. ذاكرة حديدية'); await gsay(sock, jid, m, e); return true; }
    await gsay(sock, jid, m, pick(['كلهم صح! جولة أصعب', 'ماشاء الله، زودتلك واحدة'])); return memRound(sock, jid, m, g);
  }
  const e = await gameEnd(sock, jid, m, hits >= Math.ceil(g.words.length / 2), 'فكرت ' + hits + ' من ' + g.words.length + '. الكلمات كانت: ' + g.words.join(' - '));
  await gsay(sock, jid, m, e); return true;
};
const XO_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const xoWinner = (b) => { for (const [x, y, z] of XO_LINES) if (b[x] && b[x] === b[y] && b[x] === b[z]) return b[x]; return b.every(Boolean) ? 'draw' : null; };
function xoMinimax(b, turn) {
  const w = xoWinner(b); if (w === 'O') return { s: 1 }; if (w === 'X') return { s: -1 }; if (w === 'draw') return { s: 0 };
  let best = null;
  for (let i = 0; i < 9; i++) if (!b[i]) { b[i] = turn; const r = xoMinimax(b, turn === 'O' ? 'X' : 'O'); b[i] = ''; const s2 = r.s; if (!best || (turn === 'O' ? s2 > best.s : s2 < best.s)) best = { s: s2, m: i }; }
  return best;
}
function xoBotMove(b, soft) {
  const free = b.map((v, i) => v ? -1 : i).filter(i => i >= 0);
  if (soft) return pick(free);
  if (Math.random() < 0.3) return pick(free); // sometimes plays a casual move so the user can win
  return xoMinimax([...b], 'O').m;
}
const xoBoard = (b) => '```\n' + [0, 3, 6].map(r => [0, 1, 2].map(c => ' ' + (b[r + c] || String(r + c + 1)) + ' ').join('|')).join('\n---+---+---\n') + '\n```';
async function xoMove(sock, jid, m, g, n) {
  const i = n - 1; const b = g.b;
  if (!(i >= 0 && i < 9)) { await gsay(sock, jid, m, 'اختار مربع من 1 لـ 9'); return true; }
  if (b[i]) { await gsay(sock, jid, m, 'المربع ده مشغول، اختار واحد تاني\n' + xoBoard(b)); return true; }
  b[i] = 'X'; let w = xoWinner(b);
  const [who, name] = whoOf(m);
  const finish = async (kind, line) => {
    if (kind === 'user') addScore(jid, who, name, true); else if (kind === 'bot') addScore(jid, who, name, false);
    gstate.delete(jid);
    await sock.sendMessage(jid, { react: { text: kind === 'user' ? pick(['😭', '👏', '😤']) : kind === 'bot' ? pick(['😎', '😂']) : '🤝', key: m.key } }).catch(() => {});
    await gsay(sock, jid, m, line + '\n' + xoBoard(b));
    return true;
  };
  if (w === 'X') return finish('user', pick(['برافو عليك، كسبتني. لعبتها صح', 'كسبتني المرة دي، حركة ذكية منك', 'مبروك، المرة الجاية مش هسهلها عليك']));
  if (w === 'draw') return finish('draw', pick(['تعادل، لعبتها حلو', 'مفيش غالب ولا مغلوب المرة دي']));
  const _soft = isVipAmira([m.key.participant, m.senderPn, m.key.remoteJid, m.pushName].filter(Boolean), [m.pushName]);
  const bm = xoBotMove(b, _soft); b[bm] = 'O'; w = xoWinner(b);
  if (w === 'O') return finish('bot', pick(['المرة دي ليا، بس كنت قريب منك. تحب نعيد؟', 'فزت المرة دي، حظك المرة الجاية']));
  if (w === 'draw') return finish('draw', pick(['تعادل، لعبتها حلو', 'مفيش غالب ولا مغلوب المرة دي']));
  await gsay(sock, jid, m, pick(['لعبت في ' + (bm + 1), 'أنا في ' + (bm + 1), 'دوري، حطيت في ' + (bm + 1)]) + '\n' + xoBoard(b) + '\nدورك');
  return true;
}
// ===== NEW GAMES =====
const AN = (s) => nrm(s).replace(/ /g, '');
const nc = (c) => nrm(c).replace(/ /g, '');
const HANG = ['مدرسة', 'كمبيوتر', 'شجرة', 'مستشفى', 'جامعة', 'طيارة', 'حديقة', 'موبايل', 'سيارة', 'مكتبة', 'قهوة', 'صحراء', 'بطيخ', 'سمكة', 'كورة', 'شمعة', 'مطعم', 'مفتاح', 'تلفزيون', 'ثلاجة', 'برتقال', 'عصفور', 'قطار', 'مسرح', 'هندسة', 'طبيب', 'كتاب', 'شباك', 'سرير', 'ساعة', 'فلاح', 'اهرامات', 'بحيرة', 'دراجة', 'مطار', 'شاطئ'];
const PROVERBS = [['القرد في عين أمه', 'غزال'], ['اللي ملوش كبير', 'يشتري له كبير'], ['الباب اللي يجيلك منه الريح', 'سده واستريح'], ['العيار اللي ميصيبش', 'يدوش'], ['اللي يخاف من العفريت', 'يطلع له'], ['إيد واحدة', 'ما تصقفش'], ['اللي اختشوا', 'ماتوا'], ['أطعم الفم', 'تستحي العين'], ['الحي', 'أبقى من الميت'], ['الجار', 'قبل الدار'], ['ما كل مرة', 'تسلم الجرة'], ['اللي إيده في الميه', 'مش زي اللي إيده في النار'], ['العصفور اللي في الإيد', 'أحسن من عشرة على الشجرة'], ['كل تأخيرة', 'فيها خيرة'], ['الطيور على أشكالها', 'تقع'], ['ضل راجل', 'ولا ضل حيطة'], ['اتمسكن', 'لما تتمكن'], ['قطع الأعناق', 'ولا قطع الأرزاق'], ['مصائب قوم', 'عند قوم فوائد'], ['العين', 'ما تعلاش عن الحاجب'], ['اللي يعيش', 'ياما يشوف'], ['الصبر', 'مفتاح الفرج']];
const WHO = [['محمد صلاح', ['صلاح', 'محمد صلاح'], ['مصري واتولد في نجريج في الغربية', 'لعب في روما وبعدين ليفربول', 'لقبه الملك المصري وبيجيب أهداف كتير']], ['أم كلثوم', ['ام كلثوم', 'كوكب الشرق'], ['ست مصرية صوتها دخل التاريخ', 'اتقال عليها كوكب الشرق', 'كانت بتغني حفلات طويلة أول خميس من كل شهر']], ['نجيب محفوظ', ['محفوظ', 'نجيب محفوظ'], ['كاتب مصري', 'واخد جايزة نوبل في الأدب سنة 1988', 'كتب الثلاثية وزقاق المدق']], ['أحمد زويل', ['زويل'], ['عالم مصري اتولد في دمنهور', 'اشتغل في أمريكا في الكيمياء', 'واخد نوبل في الكيمياء سنة 1999']], ['عبد الحليم حافظ', ['عبد الحليم', 'حليم', 'العندليب'], ['مطرب مصري من الشرقية', 'اتقال عليه العندليب الأسمر', 'غنى سواح وعلى حسب وداد']], ['عادل إمام', ['عادل امام', 'الزعيم'], ['ممثل مصري كبير', 'لقبه الزعيم', 'عمل مسرحية مدرسة المشاغبين وفيلم الإرهاب والكباب']], ['ليونيل ميسي', ['ميسي'], ['لاعب أرجنتيني', 'لعب سنين في برشلونة', 'كسب كاس العالم 2022 مع الأرجنتين']], ['كريستيانو رونالدو', ['رونالدو', 'كريستيانو'], ['لاعب برتغالي', 'لعب في مانشستر يونايتد وريال مدريد', 'رقمه المشهور 7 واحتفاله المعروف']], ['أنور السادات', ['السادات'], ['رئيس مصري', 'قاد حرب أكتوبر 73', 'وقع اتفاقية كامب ديفيد']], ['جمال عبد الناصر', ['عبد الناصر', 'ناصر'], ['رئيس مصري بعد ثورة 1952', 'أمم قناة السويس', 'حصلت الوحدة مع سوريا في عهده']], ['طه حسين', ['طه حسين', 'عميد الادب العربي'], ['أديب مصري كفيف', 'اتقال عليه عميد الأدب العربي', 'كتب كتاب الأيام']], ['مجدي يعقوب', ['يعقوب'], ['دكتور مصري مشهور في العالم', 'جراح قلب في بريطانيا', 'عنده مركز لعلاج القلب في أسوان']], ['إيلون ماسك', ['ماسك', 'ايلون'], ['رجل أعمال أمريكي من أصل جنوب إفريقي', 'صاحب شركة تيسلا', 'بيبني صواريخ سبيس إكس']], ['ستيف جوبز', ['جوبز'], ['مؤسس شركة كبيرة', 'عمل الآيفون', 'شعار شركته تفاحة مقضومة']], ['ألبرت أينشتاين', ['اينشتاين', 'انشتاين'], ['عالم فيزياء ألماني', 'صاحب النظرية النسبية', 'شعره منكوش ومشهور بالمعادلة E=mc2']]];
const CHAIN_W = ['كتاب', 'باب', 'بيت', 'تفاح', 'حصان', 'نجمة', 'قمر', 'رمان', 'نهر', 'ريح', 'حليب', 'بحر', 'رمل', 'لبن', 'نخلة', 'ورد', 'دجاج', 'جمل', 'لمون', 'نور', 'رغيف', 'فول', 'لوز', 'زيت', 'تمر', 'ريشة', 'هدية', 'يمام', 'مطر', 'ربيع', 'عصير', 'ورقة', 'قلم', 'مفتاح', 'حمام', 'ميزان', 'نسر', 'رز', 'زهرة', 'عنب', 'بطيخ', 'خبز', 'زيتون', 'نمر', 'رعد', 'دفتر', 'راديو', 'وطن', 'نوم', 'مدرسة', 'ساعة', 'عسل', 'لعبة', 'بسكوت', 'تلفزيون', 'ناي', 'يد', 'دم', 'ماء'];
const RPS = { r: 'حجر', p: 'ورقة', s: 'مقص' };
const rpsBeats = { r: 's', s: 'p', p: 'r' };
const shufArr = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const hangView = (g) => g.orig.map((c, i) => g.guess.has(g.norm[i]) ? c : '_').join(' ');
const NAJM_L = ['ب','ت','ج','ح','خ','د','ر','س','ش','ص','ط','ع','ف','ق','ك','ل','م','ن','ه','و','ي'];
const NAJM_CATS = ['اسم', 'حيوان', 'جماد'];
const sameLetter = (w, L) => { const eq = (c) => (c === 'ا' || c === 'أ' || c === 'إ' || c === 'آ') ? 'ا' : c === 'ة' ? 'ه' : c === 'ى' ? 'ي' : c; const a = nrm(w).replace(/^ال/, ''); const b = nrm(L); return !!(a && b && eq(a[0]) === eq(b[0])); };
const MEM_W = ['تفاحة','قمر','كرسي','نهر','ساعة','مفتاح','قطة','شمس','بحر','كتاب','باب','ليمون','حصان','نجمة','قهوة','طيارة','مدرسة','موبايل','عربية','شجرة'];
const OPP = [['كبير','صغير'],['طويل','قصير'],['سعيد','زعلان'],['قوي','ضعيف'],['نضيف','وسخ'],['قديم','جديد'],['سريع','بطيء'],['حلو','وحش'],['فوق','تحت'],['ليل','نهار']];
const JAM = [['كتاب','كتب'],['بيت','بيوت'],['ولد','اولاد'],['بنت','بنات'],['مدرسة','مدارس'],['شجرة','شجر'],['عصفور','عصافير'],['قلم','اقلام']];
const TF = [['القاهرة عاصمة مصر',1],['الشمس بتطلع من الغرب',0],['النيل أطول نهر في العالم',1],['القطة بتربي ضفادع',0],['الجليد بيدوب في الشمس',1],['السنة فيها 12 شهر',1],['البطريق بيطير',0],['الذهب لونه فضي',0],['الماء بيتجمد في الشمس',0],['الفيوم محافظة مصرية',1]];
const GAMES_MENU = [
  ['كلمات', [['فك','كلمة مبعثرة','scr'],['تخمين','المشنقة','hang'],['مثل','كمل المثل','proverb'],['سلسلة','الكلمة اللي تبدأ بآخر حرف','chain'],['حيوان','اسم حيوان جماد','najm'],['عكس','عكس الكلمة','opp'],['جمع','جمع الكلمة','jam'],['اطول','الكلمة الأطول',null],['حروف','كلمة من الحروف',null]]],
  ['أرقام وحساب', [['لعبة','تخمين الرقم','num'],['حساب','الحساب السريع','calc'],['ناقص','الرقم الناقص','miss'],['اعلى','أعلى وأقل',null],['ارقام','سلسلة الأرقام',null],['ضرب','ضرب سريع',null]]],
  ['ذكاء وذاكرة', [['ذاكرة','تحدي الذاكرة','mem'],['لغز','الفوازير','riddle'],['مين','من أنا','who'],['عشرين','عشرين سؤال','tq'],['صورتين','الفرق بين الصورتين',null],['ترتيب','ترتيب الأحداث',null]]],
  ['ثقافة ومعلومات', [['مسابقة','أسئلة ثقافية','trivia'],['معلومات','تحدي المعلومات','tr'],['صح','صح ولا غلط','tf'],['فيلم','خمن الفيلم من الإيموجي',null],['اغنية','خمن الأغنية',null],['عواصم','عواصم وبلاد',null],['تاريخ','تاريخ بالسنين',null]]],
  ['سرعة وحظ', [['حجر','حجر ورقة مقص','rps'],['نرد','النرد','dice'],['عملة','عملة','coin'],['اكس','إكس أو','xo'],['اول','أول واحد يجاوب',null],['سباق','سباق الحروف',null]]],
];
function gamesMenuText() {
  console.log('GAMES MENU requested');
  const L = ['🎮 الألعاب:'];
  let n = 0, on = 0;
  for (const [grp, items] of GAMES_MENU) { L.push('\n*' + grp + '*'); for (const [cmd, name, type] of items) { n++; if (type) on++; L.push((type ? '✅' : '🔜') + ' .' + cmd + ' : ' + name); } }
  L.push('\nشغالة دلوقتي: ' + on + ' من ' + n + '. ✅ شغالة، 🔜 بكرة.');
  L.push('.نتيجة : السكور   .وقف : وقف اللعبة');
  return L.join('\n');
}
const NEWG = {
  async rps(sock, jid, m, g) { g.u = 0; g.b = 0; g.rd = 0; gstate.set(jid, g); return gsay(sock, jid, m, pick(['حجر ورقة مقص، الأحسن من 3. ابعت اختيارك: حجر ولا ورقة ولا مقص', 'يلا نلعب حجرة ورقة مقص، اللي ياخد جولتين يكسب. اختار']));},
  async hang(sock, jid, m, g) { g.a = pick(HANG); g.orig = [...g.a]; g.norm = g.orig.map(nc); g.guess = new Set(); g.miss = 0; g.max = 6; gstate.set(jid, g); return gsay(sock, jid, m, 'خمّن الكلمة حرف حرف، معاك 6 غلطات. الكلمة ' + g.orig.length + ' حروف\n' + hangView(g)); },
  async proverb(sock, jid, m, g) { g.order = shufArr(PROVERBS).slice(0, 5); g.i = 0; g.score = 0; g.tries = 0; g.a = g.order[0][1]; gstate.set(jid, g); return gsay(sock, jid, m, 'أكمل المثل، 5 أمثال. الأول:\n' + g.order[0][0] + ' ...'); },
  async who(sock, jid, m, g) { g.p = pick(WHO); g.ci = 0; g.a = g.p[0]; gstate.set(jid, g); return gsay(sock, jid, m, 'مين ده؟ تلميح 1: ' + g.p[2][0] + '\n(اكتب اسمه، وكل غلطة هديك تلميح جديد)'); },
  async chain(sock, jid, m, g) { g.used = new Set(); g.n = 0; g.strikes = 0; g.last = ''; gstate.set(jid, g); const w = pick(CHAIN_W.filter(x => x.length > 2)); g.used.add(AN(w)); g.last = AN(w); return gsay(sock, jid, m, 'سلسلة الكلمات: آخر حرف في الكلمة بيبدأ بيه اللي بعدها. أنا ببدأ بـ "' + w + '". كلمتك لازم تبدأ بحرف "' + chainEnd(w) + '"'); },
  async aki(sock, jid, m, g) { g.hist = []; g.qn = 0; g.guesses = 0; gstate.set(jid, g); const q1 = await akiNext(g); g.cur = q1; return gsay(sock, jid, m, 'فكر في حاجة أو شخص أو حيوان أو مكان، ومتقوليش. أنا هسألك أسئلة وإنت جاوب بـ ايوه أو لا أو ممكن\nأول سؤال: ' + q1); },
  async najm(sock, jid, m, g) { g.L = pick(NAJM_L); g.cats = NAJM_CATS; gstate.set(jid, g); return gsay(sock, jid, m, 'اسم حيوان جماد. الحرف: ' + g.L + '\nابعت التلاتة في رسالة واحدة بالترتيب: اسم، حيوان، جماد'); },
  async mem(sock, jid, m, g) { g.level = 1; return memRound(sock, jid, m, g); },
  async opp(sock, jid, m, g) { const r = pick(OPP); g.q = r[0]; g.a = [r[1]]; g.tries = 0; g.max = 3; gstate.set(jid, g); return gsay(sock, jid, m, 'عكس كلمة "' + r[0] + '" إيه؟'); },
  async jam(sock, jid, m, g) { const r = pick(JAM); g.q = r[0]; g.a = [r[1]]; g.tries = 0; g.max = 3; gstate.set(jid, g); return gsay(sock, jid, m, 'جمع كلمة "' + r[0] + '" إيه؟'); },
  async calc(sock, jid, m, g) { const a = 2 + Math.floor(Math.random() * 18), b = 2 + Math.floor(Math.random() * 18); g.a = [String(a + b)]; g.tries = 0; g.max = 2; gstate.set(jid, g); return gsay(sock, jid, m, 'بسرعة: ' + a + ' + ' + b + ' = كام؟'); },
  async miss(sock, jid, m, g) { const st = 1 + Math.floor(Math.random() * 5), step = 1 + Math.floor(Math.random() * 4); const seq = [st, st + step, st + 2 * step, st + 3 * step, st + 4 * step]; const i = 2 + Math.floor(Math.random() * 2); g.a = [String(seq[i])]; g.tries = 0; g.max = 2; gstate.set(jid, g); return gsay(sock, jid, m, 'الرقم الناقص: ' + seq.map((v, k) => k === i ? '?' : v).join(' ، ')); },
  async tf(sock, jid, m, g) { const r = pick(TF); g.a = r[1] ? ['صح','صحيح','ايوه','اه','true'] : ['غلط','لأ','لا','false']; g.q = r[0]; g.tries = 0; g.max = 2; gstate.set(jid, g); return gsay(sock, jid, m, 'صح ولا غلط: ' + r[0]); },
  async dice(sock, jid, m, g) { const d = 1 + Math.floor(Math.random() * 6); gstate.delete(jid); return gsay(sock, jid, m, 'النرد: ' + d + ' 🎲'); },
  async coin(sock, jid, m, g) { gstate.delete(jid); return gsay(sock, jid, m, pick(['عملة طلعت: ملك 👑', 'عملة طلعت: كتاب 📖'])); },
  async tr(sock, jid, m, g) { g.order = shufArr(TRIVIA).slice(0, 5); g.i = 0; g.score = 0; g.tries = 0; g.a = g.order[0][1]; gstate.set(jid, g); return gsay(sock, jid, m, 'تحدي المعلومات: 5 أسئلة وأحسب لك السكور. السؤال 1: ' + g.order[0][0]); },
};
function chainEnd(w) { const a = [...AN(w)]; return a[a.length - 1]; }
async function akiNext(g) {
  const tr = g.hist.map(([q, a], i) => (i + 1) + '. ' + q + ' -> ' + a).join('\n') || '(لسه مفيش)';
  const must = g.qn >= 14 ? ' لازم تخمّن دلوقتي.' : '';
  const r = await gai('انت بتلعب لعبة عشرين سؤال بالمقلوب: صاحبك مفكر في حاجة (شخص أو حيوان أو شيء أو مكان) وانت بتسأله أسئلة جوابها ايوه ولا لا عشان تخمنها. اكتب سطر واحد بس بالمصري: إما سؤال قصير جوابه ايوه ولا لا ومش اتسأل قبل كده، أو تخمين بصيغة: خمّنت: <الاسم>. ابدأ بأسئلة عامة (حي؟ شخص؟ مصري؟ حاجة بنستخدمها؟) وبعدين ضيّق. من غير ايموجي ومن غير شرح.' + must, 'الأسئلة والإجابات لحد دلوقتي:\n' + tr);
  return noEmoji((r || 'هل هو حاجة بنستخدمها كل يوم؟').split('\n')[0]).slice(0, 140);
}
const trKey = (t) => AN(t);
const matchAns = (t, answers) => { const tt = nrm(t); const tk = tt.split(' '); return answers.some(a => { const an = nrm(a); const at = an.split(' '); return tt === an || tt.includes(an) || (at.length > 1 && at.filter(x => tk.includes(x)).length >= Math.ceil(at.length * 0.7)); }); };
NEWM.rps = async (sock, jid, m, g, text, t) => {
  const mv = /حجر|حجره|صخر/.test(t) ? 'r' : /ورق/.test(t) ? 'p' : /مقص/.test(t) ? 's' : null;
  if (!mv) { if (t.split(' ').length <= 3) { await gsay(sock, jid, m, 'حجر ولا ورقة ولا مقص؟'); return true; } return false; }
  const bm = pick(['r', 'p', 's']); const line = 'أنت: ' + RPS[mv] + ' | أنا: ' + RPS[bm];
  if (bm === mv) { await gsay(sock, jid, m, line + '\nتعادل، نعيد الجولة'); return true; }
  g.rd++; if (rpsBeats[mv] === bm) g.u++; else g.b++;
  const sc = '\nالنتيجة: أنت ' + g.u + ' وأنا ' + g.b;
  if (g.u >= 2 || g.b >= 2) { const win = g.u >= 2; const e = await gameEnd(sock, jid, m, win, line + (rpsBeats[mv] === bm ? '\nالجولة ليك' : '\nالجولة ليا') + sc + '\n' + (win ? pick(['كسبتني بالتلاتة، برافو عليك', 'مبروك، المرة دي ليك']) : pick(['كسبت المرة دي، الأحسن من 3 كانت معايا', 'ليا المرة دي، ناوي على التار؟']))); await gsay(sock, jid, m, e); return true; }
  await gsay(sock, jid, m, line + (rpsBeats[mv] === bm ? '\nالجولة ليك' : '\nالجولة ليا') + sc + '\nكمل'); return true;
};
NEWM.hang = async (sock, jid, m, g, text, t) => {
  const w = t.replace(/ /g, ''); if (!w || t.split(' ').length > 1 || !/[\u0600-\u06FF]/.test(w)) return false;
  if (w.length === 1) {
    if (g.guess.has(w)) { await gsay(sock, jid, m, 'الحرف ده قلته قبل كده'); return true; }
    g.guess.add(w);
    if (!g.norm.includes(w)) g.miss++;
  } else if (w.length < 3) { return false; } else if (w === AN(g.a)) { g.norm.forEach(c => g.guess.add(c)); } else g.miss++;
  const done = g.norm.every(c => g.guess.has(c));
  if (done) { const e = await gameEnd(sock, jid, m, true, 'الكلمة ' + g.a + '، عملتها'); await gsay(sock, jid, m, e); return true; }
  if (g.miss >= g.max) { const e = await gameEnd(sock, jid, m, false, 'خلصت المحاولات. الكلمة كانت ' + g.a); await gsay(sock, jid, m, e); return true; }
  const wrong = [...g.guess].filter(c => !g.norm.includes(c));
  await gsay(sock, jid, m, (w.length === 1 && g.norm.includes(w) ? pick(['حرف صح', 'ايوه موجود', 'تمام']) : pick(['لا مفيش', 'غلط المرة دي', 'مش موجود'])) + '\n' + hangView(g) + (wrong.length ? '\nالغلط: ' + wrong.join(' ') : '') + '\nفاضلك ' + (g.max - g.miss)); return true;
};
async function roundNext(sock, jid, m, g, ok, reveal, label, fmt) {
  if (ok) g.score++;
  g.i++; g.tries = 0;
  if (g.i >= g.order.length) { const win = g.score >= 3; const e = await gameEnd(sock, jid, m, win, reveal + '\nخلصنا. سكورك ' + g.score + ' من ' + g.order.length + '. ' + (win ? pick(['ممتاز', 'شاطر والله']) : pick(['المرة الجاية أحسن', 'قريب، نعيد؟']))); await gsay(sock, jid, m, e); return true; }
  g.a = g.order[g.i][1]; await gsay(sock, jid, m, reveal + '\n' + label + ' ' + (g.i + 1) + ': ' + fmt(g.order[g.i]) + '\n(سكورك ' + g.score + ')'); return true;
}
NEWM.proverb = async (sock, jid, m, g, text, t) => {
  const sec = g.order[g.i][1]; const ok = matchAns(t, [sec]); g.tries++;
  if (ok) return roundNext(sock, jid, m, g, true, pick(['صح', 'ايوه كده', 'بالظبط']) + ': ' + g.order[g.i][0] + ' ' + sec, 'المثل', x => x[0] + ' ...');
  if (g.tries >= 2) return roundNext(sock, jid, m, g, false, 'كان: ' + g.order[g.i][0] + ' ' + sec, 'المثل', x => x[0] + ' ...');
  await gsay(sock, jid, m, 'قرّبت بس لا. جرب تاني، تلميح: بيبدأ بـ ' + [...sec][0]); return true;
};
NEWM.tr = async (sock, jid, m, g, text, t) => {
  const ans = g.order[g.i][1]; const ok = matchAns(t, ans); g.tries++;
  if (ok) return roundNext(sock, jid, m, g, true, pick(['صح', 'ايوه', 'بالظبط']), 'السؤال', x => x[0]);
  if (g.tries >= 2) return roundNext(sock, jid, m, g, false, 'الإجابة كانت ' + ans[0], 'السؤال', x => x[0]);
  await gsay(sock, jid, m, 'مش دي، جرب تاني'); return true;
};
NEWM.who = async (sock, jid, m, g, text, t) => {
  if (t.split(' ').length > 5) return false;
  const ok = matchAns(t, [g.p[0], ...g.p[1]]);
  if (ok) { const e = await gameEnd(sock, jid, m, true, 'ايوه هو ' + g.p[0] + '، من التلميح ' + (g.ci + 1)); await gsay(sock, jid, m, e); return true; }
  g.ci++;
  if (g.ci >= 3) { const e = await gameEnd(sock, jid, m, false, 'خلصت التلميحات. كان ' + g.p[0]); await gsay(sock, jid, m, e); return true; }
  await gsay(sock, jid, m, pick(['لا مش هو', 'مش هو، خد تلميح تاني']) + '\nتلميح ' + (g.ci + 1) + ': ' + g.p[2][g.ci]); return true;
};
NEWM.chain = async (sock, jid, m, g, text, t) => {
  const w = t.replace(/ /g, ''); if (!w || t.split(' ').length > 2 || !/[\u0600-\u06FF]/.test(w)) return false;
  const need = chainEnd(g.last);
  const fail = async (why) => { g.strikes++; if (g.strikes >= 3) { const e = await gameEnd(sock, jid, m, g.n >= 3, 'خلصت فرصك. وصلنا ' + g.n + ' كلمة'); await gsay(sock, jid, m, e); return true; } await gsay(sock, jid, m, why + ' (فرصة ' + g.strikes + ' من 3)'); return true; };
  if (w[0] !== need) return fail('الكلمة لازم تبدأ بحرف "' + need + '"');
  if (g.used.has(w)) return fail('الكلمة دي اتقالت');
  g.used.add(w); g.n++;
  const e2 = chainEnd(w); let bw = null;
  const r = await gai('انت بتلعب سلسلة كلمات بالعربي. رد بكلمة عربية واحدة بس (اسم معروف) تبدأ بحرف "' + e2 + '" ومش من: ' + [...g.used].join('، ') + '. الكلمة بس.', 'كلمة صاحبك: ' + w);
  const c = r && AN(r.split(/\s+/)[0]); if (c && c[0] === e2 && !g.used.has(c) && c.length > 1) bw = r.split(/\s+/)[0].replace(/[^\u0600-\u06FF]/g, '');
  if (!bw) bw = (CHAIN_W.find(x => AN(x)[0] === e2 && !g.used.has(AN(x))) || null);
  if (!bw) { const e = await gameEnd(sock, jid, m, true, 'مش جايلي كلمة تبدأ بـ ' + e2 + '، كسبتني! وصلنا ' + g.n + ' كلمة'); await gsay(sock, jid, m, e); return true; }
  g.used.add(AN(bw)); g.last = AN(bw);
  await gsay(sock, jid, m, bw + '\nدورك، بحرف "' + chainEnd(bw) + '"'); return true;
};
NEWM.aki = async (sock, jid, m, g, text, t) => {
  const yes = /^(ايوه|ايوة|اه|أه|نعم|اجل|صح|ايوا|تمام|yes)/.test(t), no = /^(لا|لأ|لاء|مش|لا خالص|no)/.test(t), maybe = /(ممكن|مش عارف|يمكن|احيانا|نص)/.test(t);
  if (!yes && !no && !maybe) { if (t.split(' ').length <= 3) { await gsay(sock, jid, m, 'ايوه ولا لا ولا ممكن؟'); return true; } return false; }
  const last = g.cur || ''; const ans = yes ? 'ايوه' : no ? 'لا' : 'ممكن';
  if (/^خمن/.test(nrm(last).replace(/^ /, '')) && g.pend) {
    if (yes) { const e = await gameEnd(sock, jid, m, false, 'يلا كسبتك! عرفتها في ' + g.qn + ' سؤال'); await gsay(sock, jid, m, e); return true; }
    g.hist.push(['خمنت ' + g.pend + ' وطلعت غلط', 'لا']); g.guesses++; g.pend = null;
  } else g.hist.push([last, ans]);
  g.qn++;
  if (g.qn >= 20 || g.guesses >= 4) { const e = await gameEnd(sock, jid, m, true, 'غلبتني! كنت مش عارف. كسبت'); await gsay(sock, jid, m, e); return true; }
  const nx = await akiNext(g); g.cur = nx; const gm = nx.match(/^خمّ?نت\s*:?\s*(.+)$/); if (gm) { g.pend = gm[1].trim(); g.cur = 'خمنت ' + g.pend; await gsay(sock, jid, m, 'أنا شايف إنه ' + g.pend + '، صح؟'); return true; }
  await gsay(sock, jid, m, nx + ' (' + (g.qn + 1) + '/20)'); return true;
};

const STOPRE = /^(سيبك|وقف|كفاية|مش عايز|استسلمت|خلاص انا استسلمت|مش هلعب)/;
async function gameMove(sock, jid, m, text) {
  const g = gstate.get(jid); if (!g) return false;
  if (Date.now() - g.at > 25 * 60 * 1000) { gstate.delete(jid); return false; }
  const t = nrm(text); g.at = Date.now();
  if (STOPRE.test(t)) {
    gstate.delete(jid); const [who, name] = whoOf(m);
    const rev = g.type === 'xo' ? '' : g.type === 'num' ? ' الرقم كان ' + g.n : g.type === 'tq' ? ' كنت مفكر في ' + g.s : (g.a ? ' الإجابة كانت ' + (Array.isArray(g.a) ? g.a[0] : g.a) : '');
    if (g.type !== 'wyr' && g.type !== 'dare' && g.type !== 'xo') addScore(jid, who, name, false);
    return gsay(sock, jid, m, pick(['ماشي، نلعب وقت تاني', 'براحتك، مفيش مشكلة', 'تمام، نكمل في وقت تاني']) + rev), true;
  }
  const moves = pushHist(jid, 'user', text), [who, name] = whoOf(m);
  if (NEWM[g.type]) return NEWM[g.type](sock, jid, m, g, text, t);
  if (g.type === 'xo') { const d = (text.replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).match(/\d/) || [])[0]; if (d === undefined) return false; return xoMove(sock, jid, m, g, parseInt(d)); }
  if (g.type === 'num') {
    const d = (text.replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).match(/\d+/) || [])[0];
    if (d === undefined) { if (/\?|؟|ليه|ازاي|ايه/.test(text)) return false; await gsay(sock, jid, m, pickNR('nan', LINES.nan)); return true; }
    const n = parseInt(d); g.tries++;
    if (n === g.n) { const e = await gameEnd(sock, jid, m, true, pickNR('winU', LINES.winU) + ' (في ' + g.tries + ' محاولة)'); await gsay(sock, jid, m, e); return true; }
    if (g.tries >= g.max) { const e = await gameEnd(sock, jid, m, false, pickNR('loseU', LINES.loseU).replace('%n', g.n)); await gsay(sock, jid, m, e); return true; }
    const diff = Math.abs(n - g.n); const left = g.max - g.tries;
    const base = diff <= 5 ? pickNR('close', LINES.close) : diff > 40 ? pickNR('far', LINES.far) : pickNR(n < g.n ? 'hi' : 'lo', n < g.n ? LINES.hi : LINES.lo);
    await gsay(sock, jid, m, base + (diff <= 5 ? (n < g.n ? '، فوق شوية' : '، تحت شوية') : '') + '. فاضلك ' + left); return true;
  }
  if (g.type === 'riddle' || g.type === 'trivia' || g.type === 'scr' || g.type === 'opp' || g.type === 'jam' || g.type === 'calc' || g.type === 'miss' || g.type === 'tf') {
    const answers = (Array.isArray(g.a) ? g.a : [g.a]).map(nrm);
    const ok = answers.some(a => t === a || t.split(' ').includes(a) || (a.length > 3 && t.includes(a)));
    g.tries++;
    if (ok) { const e = await gameEnd(sock, jid, m, true, pickNR('rightQ', LINES.rightQ) + '، الإجابة ' + (Array.isArray(g.a) ? g.a[0] : g.a) + '.'); await gsay(sock, jid, m, e); return true; }
    if (g.tries >= g.max) { const e = await gameEnd(sock, jid, m, false, 'خلصت المحاولات. الإجابة كانت ' + (Array.isArray(g.a) ? g.a[0] : g.a) + '، حصل خير.'); await gsay(sock, jid, m, e); return true; }
    const hint = g.tries === 2 ? ' تلميح: بتبدأ بحرف ' + [...(Array.isArray(g.a) ? g.a[0] : g.a)][0] + '.' : '';
    await gsay(sock, jid, m, pickNR('wrongQ', LINES.wrongQ) + ' فاضلك ' + (g.max - g.tries) + '.' + hint); return true;
  }
  if (g.type === 'wyr') {
    gstate.delete(jid);
    const r = await gai('انت صاحب مصري حنين وهادي بتلعب لعبة خيرني. علّق على اختيار صاحبك في جملة أو اتنين بدفا وخفة وبعدين اسأله ليه. بدون ايموجي.', 'السؤال: ' + g.q + '\nاختياره: ' + text);
    await gsay(sock, jid, m, r || 'اختيار غريب بس محترم. ليه كده؟'); return true;
  }
  if (g.type === 'dare') {
    if (!/عملت|عملتها|خلصت|خلصتها|نفذت|تم|اهو|اديني|دي|ده/.test(t)) return false;
    const e = await gameEnd(sock, jid, m, true, pickNR('dareDone', LINES.dareDone)); await gsay(sock, jid, m, e); return true;
  }
  if (g.type === 'tq') {
    const sn = nrm(g.s);
    if (t.includes(sn) && !/^هل/.test(t) || t === sn) { const e = await gameEnd(sock, jid, m, true, 'ايوه هو ' + g.s + '. ' + pickNR('winU', LINES.winU)); await gsay(sock, jid, m, e); return true; }
    g.qn++;
    let a = await gai('انت بتلعب لعبة 20 سؤال. الحاجة اللي في دماغك: "' + g.s + '". صاحبك بيسأل أسئلة ايوه ولا لا. جاوب بكلمة أو اتنين بس بالمصري (ايوه / لا / ممكن / مش بالظبط / قريب) وبنبرة دافية. ممنوع تقول الاسم أو تلميح مباشر ليه. لو خمّن الاسم صح اكتب CORRECT بس. بدون ايموجي.', text) || 'ممكن';
    if (/CORRECT/.test(a)) { const e = await gameEnd(sock, jid, m, true, 'ايوه هو ' + g.s + '، في السؤال رقم ' + g.qn + '.'); await gsay(sock, jid, m, e); return true; }
    if (nrm(a).includes(sn)) a = 'ممكن';
    if (g.qn >= 20) { const e = await gameEnd(sock, jid, m, false, a + '. خلصت الـ 20 سؤال، كنت مفكر في ' + g.s + '.'); await gsay(sock, jid, m, e); return true; }
    await gsay(sock, jid, m, a + ' (' + g.qn + '/20)'); return true;
  }
  return false;
}
const autoSeen = new Map(); const autoLast = new Map();
async function autoPlay(sock, jid) {
  if (!globalThis.allowAutoPlay) return;
  autoLast.set(jid, Date.now());
  const type = pick(['wyr', 'dare', 'riddle', 'trivia', 'scr', 'num', 'xo']);
  const m = { key: { remoteJid: jid, id: 'auto' } };
  await gsay(sock, jid, m, pick(['فاضي؟ تعالى نلعب حاجة صغيرة', 'عندي لعبة لطيفة لو حابب', 'تحب نلعب حاجة ونفك شوية؟']), false);
  await sleep(1500); return startGame(sock, jid, m, type);
}

// ===== MOOD / PACING / CONVERSATION =====
const OWNER = process.env.OWNER_PHONE || '201114209242';
const base = (x) => String(x || '').split('@')[0].split(':')[0];
const isOwner = (m) => !!m._owner;
async function checkOwner(sock, m) {
  const k = m.key; const ids = [k.remoteJid, k.remoteJidAlt, k.participant, k.participantAlt, m.senderPn, m.participantPn].filter(Boolean);
  if (ids.some(x => base(x) === OWNER)) return true;
  const saved = personaLoad().owners || []; if (ids.some(x => saved.includes(base(x)))) return true;
  const lids = ids.filter(x => /@lid$/.test(x)); if (!lids.length) return false;
  const lm = sock.signalRepository?.lidMapping;
  try { for (const l of lids) { const pn = await lm?.getPNForLID?.(l); if (pn && base(pn) === OWNER) { bindOwner(base(l), 'mapping'); return true; } } } catch (e) { console.error('lid map err', e.message); }
  try { const lid = await lm?.getLIDForPN?.(OWNER + '@s.whatsapp.net'); if (lid && lids.some(l => base(l) === base(lid))) { bindOwner(base(lid), 'mapping2'); return true; } } catch {}
  try { const r = await sock.onWhatsApp(OWNER + '@s.whatsapp.net'); const lid = r?.[0]?.lid; if (lid && lids.some(l => base(l) === base(lid))) { bindOwner(base(lid), 'onWhatsApp'); return true; } } catch {}
  return false;
}
function bindOwner(id, how) { const p = personaLoad(); p.owners = [...new Set([...(p.owners || []), id])]; personaSave(p); console.log('OWNER BOUND via', how, 'id', id); }
const mood = new Map(); // key -> {heat, at, wasHot, sinceReply, stk}
function heatOf(key, add = 0) {
  const now = Date.now(); const m = mood.get(key) || { heat: 0, at: now, wasHot: false, sinceReply: 99, stk: 9 };
  m.heat = Math.max(0, m.heat - (now - m.at) / 15000) + add; m.at = now; mood.set(key, m); return m;
}
const levelOf = (m) => m.heat >= 8 ? 3 : m.heat >= 5 ? 2 : m.heat >= 3 ? 1 : 0;
const pend = new Map();
const lastText = new Map();
const moodTag = (t) => { for (const [re, tags] of MOODS) if (re.test(t || '')) return tags[0]; return 'عام'; };
async function typeAndSend(sock, jid, m, getText, quoted = true) {
  if (Math.random() < 0.4) await sleep(400 + Math.random() * 1200);
  await sock.sendPresenceUpdate('composing', jid).catch(() => {});
  const t0 = Date.now(); const text = await getText();
  const target = Math.min(5000, Math.max(3000, 1200 + 35 * String(text || '').length));
  const left = target - (Date.now() - t0); if (left > 0) await sleep(left);
  await sock.sendPresenceUpdate('paused', jid).catch(() => {});
  return text;
}


async function transcribeAudio(buf, mime) {
  let gk = process.env.GEMINI_KEY || ''; try { gk = gk || fs.readFileSync('gemini_key', 'utf8').trim(); } catch {}
  if (!gk) return '';
  const q = 'ده فويس نوت واتساب بالعامية المصرية غالباً. اكتب اللي اتقال فيه حرفياً زي ما اتقال. لو مش واضح كله اكتب الفكرة العامة بإيجاز. اكتب الكلام بس من غير أي مقدمة.';
  for (const model of ['gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.5-flash-lite']) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gk }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: q }, { inlineData: { mimeType: (mime || 'audio/ogg').split(';')[0], data: buf.toString('base64') } }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 600 } }), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(model + ' ' + r.status);
      const j = await r.json(); const t = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (t) { console.log('VOICE', model, JSON.stringify(t.slice(0, 120))); return t; }
    } catch (e) { console.error('voice fail', e.message); }
  }
  return '';
}
const lastMedia = new Map();
const lastVideo = new Map();
async function prepVideo(buf, mime) {
  const needConv = /webp|gif/i.test(mime || '') || buf.length > 11 * 1024 * 1024;
  if (!needConv) return { buf, mime: /mp4/i.test(mime || '') ? 'video/mp4' : (mime || 'video/mp4') };
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-')); const i = path.join(d, 'i'), o = path.join(d, 'o.mp4');
  try {
    fs.writeFileSync(i, buf);
    await run(FFMPEG, ['-y', '-loglevel', 'error', '-i', i, '-t', '180', '-vf', 'fps=2,scale=360:-2', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '32', '-c:a', 'aac', '-b:a', '32k', '-movflags', '+faststart', '-f', 'mp4', o]);
    const out = fs.readFileSync(o); console.log('VIDEO compressed', buf.length, '->', out.length);
    if (out.length && out.length < 16 * 1024 * 1024) return { buf: out, mime: 'video/mp4' };
  } catch (e) { console.error('prepVideo err', String(e.message).slice(0, 120)); } finally { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
  return { buf, mime: 'video/mp4' };
}
const descCache = new Map();
async function describeMedia(buf, mime) {
  const ck = createHash('sha1').update(buf).digest('hex'); if (descCache.has(ck)) return descCache.get(ck); const res = await describeMedia0(buf, mime); if (res) descCache.set(ck, res); return res;
}
async function describeMedia0(buf, mime) {
  let gk = process.env.GEMINI_KEY || ''; try { gk = gk || fs.readFileSync('gemini_key', 'utf8').trim(); } catch {}
  if (!gk) return '';
  const q = 'انت عيون. اقرا الصورة دي كويس جداً. 1) لو فيها أي كلام مكتوب (عربي أو إنجليزي، حتى لو خط يد أو روشتة أو ستيكر عليه نص) انسخه حرفياً كله. 2) بعدها في سطر واحد قصير قول الصورة إيه بالظبط (شخص/أكل/حيوان/مكان/شاشة/ورقة...) من غير تخمين لو مش واضح. الصيغة: نص: ... | الصورة: ...';
  for (const model of ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-latest']) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gk }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: q }, { inlineData: { mimeType: mime, data: buf.toString('base64') } }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 500 } }), signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error(model + ' ' + r.status);
      const j = await r.json(); const t = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (t) { console.log('VISION', model, JSON.stringify(t.slice(0, 160))); return t; }
    } catch (e) { console.error('vision fail', e.message); }
  }
  return '';
}

// ===== STUDY (PDF + lecture photos) =====
const lastStudy = new Map();
const STUDY_RE = /اشرح|شرح|ذاكر|مذاكر|محاضر|درس|لخص|لخّص|تلخيص|ترجم|ترجمة|المهم|احفظ|يتحفظ|نقط|سلايد|الملف|الكتاب/;
const STUDY_SYS = 'انت صاحب مذاكرة ذكي بتتكلم بالعامية المصرية. اقرا المحتوى المرفق كويس (كل الصفحات). لو النص بلغة تانية ترجمه واشرحه بالعامية. المطلوب شرح كامل ومفصل خطوة بخطوة مش تلخيص: ابدأ بفكرة الموضوع، وبعدين اشرح كل جزء وكل مفهوم لوحده بالترتيب، وعرّف كل مصطلح، وفسّر ليه وازاي، وادي مثال بسيط لكل فكرة صعبة، واربط الأجزاء ببعض. متسيبش حاجة مهمة في الملف من غير ما تشرحها. وفي الآخر اكتب اللي يتحفظ. فقرات واضحة، من غير نجوم ولا عناوين ماركداون. لو الطلب سؤال محدد جاوبه بالتفصيل من الملف. لو في حاجة مش واضحة قول كده بصراحة.';
async function studyCall(parts, question, sysText = STUDY_SYS, maxTok = 2200) {
  let gk = process.env.GEMINI_KEY || ''; try { gk = gk || fs.readFileSync('gemini_key', 'utf8').trim(); } catch {}
  if (!gk) return '';
  for (const model of ['gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.5-flash-lite']) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gk }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sysText }] }, contents: [{ role: 'user', parts: [...parts, { text: question }] }], generationConfig: { temperature: 0.4, maxOutputTokens: maxTok } }), signal: AbortSignal.timeout(90000) });
      if (!r.ok) throw new Error(model + ' ' + r.status);
      const j = await r.json(); const t = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (t) { console.log('STUDY', model, t.length); return t; }
    } catch (e) { console.error('study fail', e.message); }
  }
  return '';
}
async function pdfChunk(buf, from, to, maxPages = 20) {
  const src = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false }); const total = src.getPageCount();
  let a = Math.max(1, from || 1), b = Math.min(total, to || (a + maxPages - 1)); if (b - a + 1 > 25) b = a + 24;
  if (a > total) a = Math.max(1, total - maxPages + 1);
  const out = await PDFDocument.create(); const idx = []; for (let i = a - 1; i < b; i++) idx.push(i);
  (await out.copyPages(src, idx)).forEach(p => out.addPage(p));
  return { buf: Buffer.from(await out.save()), total, a, b };
}
async function say(sock, jid, m, text, maxParts = 5) {
  const paras = text.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean); const parts = []; let cur = '';
  for (const p of paras) { if ((cur + '\n\n' + p).length > 900 && cur) { parts.push(cur); cur = p; } else cur = cur ? cur + '\n\n' + p : p; } if (cur) parts.push(cur);
  for (let i = 0; i < Math.min(parts.length, maxParts); i++) { await sock.sendPresenceUpdate('composing', jid).catch(() => {}); await sleep(1200 + Math.min(2500, parts[i].length * 8)); await sock.sendMessage(jid, { text: noEmoji(parts[i]) }, i === 0 ? { quoted: m } : {}); }
  await sock.sendPresenceUpdate('paused', jid).catch(() => {});
}
function addrToBot(sock, obj) {
  const c0 = obj?.contextInfo || {};
  const ids0 = [String(sock.user?.id || '').split(':')[0], String(sock.user?.lid || '').split(':')[0], String(globalThis.myLid || '')].filter(Boolean);
  return (c0.mentionedJid || []).map(String).some(j => ids0.some(id => j.includes(id))) || !!(c0.participant && ids0.some(id => String(c0.participant).includes(id)));
}
async function docText(buf, mime, fname) {
  const ext = ((String(fname).match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
  const isDocx = ext === 'docx' || /wordprocessingml/.test(mime);
  const textish = !isDocx && (/^text\//.test(mime) || /^application\/(json|csv|xml|x-yaml|rtf|sql)/.test(mime) || ['txt', 'csv', 'json', 'md', 'log', 'srt', 'vtt', 'html', 'htm', 'xml', 'yaml', 'yml', 'tsv'].includes(ext));
  if (textish) return buf.toString('utf8').replace(/\r/g, '').trim();
  if (isDocx) {
    const f = '/tmp/doc_' + Date.now() + '.docx';
    fs.writeFileSync(f, buf);
    try {
      const xml = execFileSync('unzip', ['-p', f, 'word/document.xml'], { maxBuffer: 96 * 1024 * 1024 }).toString('utf8');
      return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab[^>]*\/>/g, '\t').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    } finally { try { fs.rmSync(f, { force: true }); } catch {} }
  }
  return '';
}
const STUDY_CHUNK_SYS = STUDY_SYS + ' انت دلوقتي بتذاكر جزء من ملف كبير مش الملف كله. اشرح اللي في الجزء اللي معاك بالتفصيل، من غير مقدمة ولا خاتمة، ومتشاورش على صفحات مش معاك.';
const STUDY_ALL_SYS = STUDY_SYS + ' معاك دلوقتي شرح كل أجزاء الملف جزء جزء. لمّهم في شرح واحد متكامل ومتدرج للملف كله من غير تكرار، سيب كل التفاصيل المهمة، وخلّص باللي يتحفظ. لو صاحبك سأل سؤال محدد جاوبه من كل أجزاء الملف.';
async function studyPdfAll(sock, jid, m, st, question, first) {
  const total = first.total, pieces = []; let a = 1, guard = 0;
  while (a <= total && guard++ < 15) {
    const c = a === 1 ? first : await pdfChunk(st.buf, a, Math.min(total, a + 19));
    const q = 'دي صفحات ' + c.a + ' لـ ' + c.b + ' من ملف من ' + total + ' صفحة. اشرح كل حاجة فيهم بالتفصيل.';
    const t = await studyCall([{ inlineData: { mimeType: 'application/pdf', data: c.buf.toString('base64') } }], q, STUDY_CHUNK_SYS, 2000);
    console.log('STUDY chunk', c.a, c.b, 'of', total, t ? t.length : 'fail');
    if (t) pieces.push('صفحات ' + c.a + ' لـ ' + c.b + ':\n' + t);
    a = c.b + 1;
  }
  if (!pieces.length) return say(sock, jid, m, 'السيستم تقيل عليا دلوقتي، ابعتلي تاني كمان شوية وهشرحهولك');
  let out = pieces.length === 1 ? pieces[0].replace(/^صفحات [^\n]*\n/, '') : await studyCall([], question + '\n\nده شرح كل صفحات الملف (' + total + ' صفحة):\n\n' + pieces.join('\n\n'), STUDY_ALL_SYS, 2600);
  if (!out) out = pieces.join('\n\n');
  console.log('STUDY all pages', total, 'chunks', pieces.length, 'answer', out.length);
  return say(sock, jid, m, out + '\n\n(قريت الملف كله، ' + total + ' صفحة)', 8);
}
async function studyRun(sock, jid, m, st, question, range) {
  let parts, note = '';
  if (st.kind === 'pdf') {
    const c = await pdfChunk(st.buf, range?.[0], range?.[1]);
    console.log('STUDY pdf pages', c.a, c.b, 'of', c.total, 'bytes', c.buf.length);
    if (!range && c.total > c.b) return studyPdfAll(sock, jid, m, st, question, c);
    parts = [{ inlineData: { mimeType: 'application/pdf', data: c.buf.toString('base64') } }];
    if (c.total > c.b - c.a + 1) note = '\n\n(قريت من صفحة ' + c.a + ' لـ ' + c.b + ' من ' + c.total + '. لو عايز جزء تاني قولي مثلاً: اشرح من صفحة ' + (c.b + 1) + ' لـ ' + Math.min(c.total, c.b + 20) + ')';
  } else parts = [{ inlineData: { mimeType: st.mime, data: st.buf.toString('base64') } }];
  const out = await studyCall(parts, question);
  if (!out) return say(sock, jid, m, 'السيستم تقيل عليا دلوقتي، ابعتلي تاني كمان شوية وهشرحهولك');
  return say(sock, jid, m, out + note);
}
const parseRange = (t) => { const m = (t || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/(\d+)\s*(?:-|الى|إلى|لـ|ل|to)\s*(\d+)/); return m ? [Number(m[1]), Number(m[2])] : null; };

const URL_RE = /https?:\/\/[^\s]+/i;
async function lookupCtx(body) {
  const t = body.trim(); const low = t.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  try {
    const u = low.match(URL_RE);
    if (u) { const p = await LK.fetchPage(u[0].replace(/[)\].,،]+$/, ''), 7000); console.log('LOOKUP page', p.url); return 'نص الصفحة ' + p.url + ' (العنوان: ' + p.title + '): ' + p.text; }
    if (/طقس|الجو|درجة الحرار|حرارة|هتمطر|مطر/.test(low) && !/^(الجو|جو)\s+(حلو|وحش)/.test(low)) { const c = (low.match(/(?:في|ب|فى)\s*([\u0600-\u06FFa-zA-Z ]{2,20})/) || [])[1] || 'القاهرة'; const w = await LK.weather(c.replace(/(النهاردة|بكرة|دلوقتي|كام|ايه)/g, '').trim() || 'القاهرة'); console.log('LOOKUP weather'); return w; }
    if (/(سعر|بكام|كام|تحويل|حول).*(دولار|يورو|ريال|درهم|استرليني|دينار)|(دولار|يورو|ريال|درهم|استرليني|دينار).*(بكام|كام|سعر)|\d+\s*(دولار|يورو|ريال|درهم)/.test(low)) { const f = await LK.fx(low); console.log('LOOKUP fx'); return f; }
    if (/اخبار|أخبار|خبر|جديد (في|عن)/.test(low)) { const q = low.replace(/اخبار|أخبار|خبر|ايه|إيه|عن|النهاردة|اخر|آخر/g, '').trim() || 'مصر'; const n = await LK.news(q); console.log('LOOKUP news'); return 'عناوين أخبار حديثة (Google News): ' + n.join(' | '); }
    if (/^(مين|ايه|إيه|يعني ايه|يعني إيه|امتى|فين|ازاي|اشهر|عاصمة|عدد|كام عدد|ليه|هل)\s.{6,}|دور على|ابحث|سعر (الذهب|الفراخ|البيض|السكر|الحديد|الاسمنت|البنزين|الأرز)|ساعات عمل|مواعيد/.test(low) && !/انت|إنت|بتحب|بتعمل|حبيبي|صاحبي|معايا|عليا/.test(low)) {
      const q = low.replace(/^(دور على|ابحث عن|ابحث)\s*/, ''); const parts = []; try { parts.push(await LK.search(q)); } catch {} try { if (/سعر|اخبار|أخبار|النهاردة|اليوم|اخر|آخر|مواعيد/.test(low)) parts.push('عناوين حديثة: ' + (await LK.news(q)).slice(0, 4).join(' | ')); } catch {}
      if (parts.length) { console.log('LOOKUP search'); return parts.join('\n'); }
    }
  } catch (e) { console.error('lookup fail', e.message); }
  return '';
}

const SPOKEN_SYS = 'انت بتكلم صاحبك بصوتك مش بتكتب. اقرا المرفق لو في، واشرح بالعامية المصرية شرح كامل ومفصل خطوة بخطوة زي ما الواحد بيشرح لصاحبه مش تلخيص: كل فكرة وكل مصطلح لوحده بالترتيب، مع ليه وازاي ومثال بسيط. جمل قصيرة تتسمع حلو. من غير أي رموز ولا نجوم ولا قوائم ولا ترقيم للنقط ولا لينكات ولا ايموجي، وانطق الأرقام الصغيرة بالحروف. ابدأ بالموضوع على طول من غير مقدمة، وخلّص بجملة تلخص أهم حاجة تتحفظ. من 400 لـ 700 كلمة حسب حجم الموضوع. وانت بتشرح بخفة دم وهزار خفيف بين الجمل، ولو في مكان طبيعي حط ضحكة أو رد فعل صغير بالشكل ده: {ضحك} أو {ضحكة} أو {تنهيدة} أو {مفاجأة} (مرتين تلاتة في الشرح كله بالكتير) بنبرة صاحب مرح من غير ما تضيّع المعلومة.';
const cleanSpoken = (t) => t.replace(/https?:\/\/\S+/g, '').replace(/[*_#`>~|\[\]{}]/g, ' ').replace(/^\s*(\d+|[-•])[.)]?\s+/gm, '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').replace(/\s*\n+\s*/g, '. ').replace(/\s{2,}/g, ' ').trim();
async function fishOgg(text) {
  const key = process.env.FISH_KEY, vid = process.env.FISH_VOICE; if (!key || !vid) throw new Error('fish off');
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 100000);
  try {
    const r = await fetch('https://api.fish.audio/v1/tts', { method: 'POST', signal: ac.signal, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', model: 's3-pro-free' }, body: JSON.stringify({ text: text.slice(0, 4500), reference_id: vid, format: 'opus', latency: 'normal' }) });
    if (!r.ok) throw new Error('fish ' + r.status); const b = Buffer.from(await r.arrayBuffer()); if (b.length < 2000) throw new Error('fish empty'); return b;
  } finally { clearTimeout(to); }
}
async function geminiTtsOgg(text) {
  let gk = process.env.GEMINI_KEY || ''; try { gk = gk || fs.readFileSync('gemini_key', 'utf8').trim(); } catch {}
  if (!gk) throw new Error('gemini tts no key');
  const clean = String(text).replace(/\[singing\]/gi, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 1200);
  const prompt = 'غني الكلام ده بصوتك بنغمة موسيقية بسيطة وواضحة (مش قراءة عادية)، بالعامية المصرية زي ما هو: ' + clean;
  for (const model of ['gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts']) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gk }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } }) });
      if (!r.ok) throw new Error(model + ' ' + r.status);
      const j = await r.json(); const part = (j.candidates?.[0]?.content?.parts || []).find(x => x.inlineData);
      if (!part) throw new Error(model + ' no audio');
      const mime = String(part.inlineData.mimeType || '');
      const buf = Buffer.from(part.inlineData.data, 'base64');
      if (buf.length < 2000) throw new Error(model + ' empty');
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-'));
      const i = path.join(d, 'in.raw'), o = path.join(d, 'o.ogg');
      try {
        fs.writeFileSync(i, buf);
        const args = /wav/i.test(mime) ? ['-y', '-i', i] : ['-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', i];
        await run(FFMPEG, args.concat(['-t', '420', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '40k', '-application', 'voip', o]));
        const out = fs.readFileSync(o);
        console.log('TTS gemini', model, mime, 'bytes', out.length);
        globalThis.lastTts = 'gemini';
        return out;
      } finally { fs.rmSync(d, { recursive: true, force: true }); }
    } catch (e) { console.error('gemini tts fail', e.message); }
  }
  throw new Error('gemini tts off');
}
async function ttsOgg(text, voice = 'ar-EG-SalmaNeural', owner = true, strict = false) {
  if (owner) { try { const raw = await fishOgg(text); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-')); const i = path.join(d, 'in.opus'), o = path.join(d, 'o.ogg'); try { fs.writeFileSync(i, raw); await run(FFMPEG, ['-y', '-i', i, '-t', '420', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '40k', '-application', 'voip', o]); const out = fs.readFileSync(o); globalThis.lastTts = 'fish'; return out; } finally { fs.rmSync(d, { recursive: true, force: true }); } } catch (e) { console.error('fish err', e.message); if (strict) throw e; } }
  if (owner) { try { const g = await geminiTtsOgg(text); return g; } catch (e) { console.error('sing fallback gemini', e.message); } }
  if (strict) throw new Error('fish off');
  globalThis.lastTts = 'edge'; text = String(text).replace(/\[[a-z ]+\]/gi, ' ').replace(/\s{2,}/g, ' ');
  const tts = new MsEdgeTTS(); await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(text); const ch = [];
  await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('tts timeout')), 90000); audioStream.on('data', c => ch.push(c)); audioStream.on('error', rej); audioStream.on('close', () => { clearTimeout(to); res(); }); });
  const mp3 = Buffer.concat(ch); if (mp3.length < 2000) throw new Error('tts empty');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')); const i = path.join(d, 'in.mp3'), o = path.join(d, 'o.ogg');
  try { fs.writeFileSync(i, mp3); await run(FFMPEG, ['-y', '-i', i, '-t', '420', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '40k', '-application', 'voip', o]); return fs.readFileSync(o); } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
async function voiceExplain(sock, jid, m, question, range) {
  const st = lastStudy.get(jid); const fresh = st && Date.now() - st.at < (st.kind === 'pdf' ? 3 * 3600e3 : 30 * 60e3);
  let parts = [];
  if (fresh && (question.replace(/[^\u0600-\u06FF ]/g, '').trim().split(/\s+/).length <= 4 || /الملف|الصورة|الصوره|المحاضر|الدرس|السلايد|ده|دي/.test(question))) {
    if (st.kind === 'pdf') { const c = await pdfChunk(st.buf, range?.[0], range?.[1]); parts = [{ inlineData: { mimeType: 'application/pdf', data: c.buf.toString('base64') } }]; }
    else parts = [{ inlineData: { mimeType: st.mime, data: st.buf.toString('base64') } }];
  }
  const raw = await studyCall(parts, 'طلب صاحبك: ' + question, SPOKEN_SYS, 3500);
  const txt = spokenTagged(raw).slice(0, 4500);
  if (!txt) return sock.sendMessage(jid, { text: 'استنى ثانية وابعتهالي تاني' }, { quoted: m });
  try {
    await sock.sendPresenceUpdate('recording', jid).catch(() => {});
    const ogg = await ttsOgg(txt, undefined, true); console.log('VOICE-EXPLAIN chars', txt.length, 'bytes', ogg.length, 'engine', globalThis.lastTts, 'owner', !!m._owner);
    await sleep(800); await sock.sendMessage(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m }); await sock.sendPresenceUpdate('paused', jid).catch(() => {});
  } catch (e) { console.error('tts err', e.message); await say(sock, jid, m, txt); }
}
const VTAGS = { 'ضحك': '[laughing]', 'ضحكة': '[chuckling]', 'تنهيدة': '[sighing]', 'مفاجأة': '[surprised]', 'همهمة': '[hmm]' };
const spokenTagged = (raw) => { const keep = []; let t = String(raw || '').replace(/\{(ضحك|ضحكة|تنهيدة|مفاجأة|همهمة)\}/g, (_, k) => { keep.push(VTAGS[k]); return ' QQTAG' + (keep.length - 1) + 'QQ '; }); t = cleanSpoken(noEmoji(t.replace(/\[\[[^\]]*\]\]/g, ''))); t = t.replace(/QQTAG(\d+)QQ/g, (_, i) => keep[+i] || '').replace(/\s{2,}/g, ' ').trim(); let n = 0; t = t.replace(/\[[a-z]+\]/g, (x) => ++n <= 3 ? x : ''); return t; };
const SING_LINES = ['ست الحبايب يا حبيبة، يا أغلى من روحي ودمي', 'يا ليلة العيد أنستينا وجددتي الأمل فينا', 'أهو ده اللي صار ومكانش على البال', 'يا مصطفى يا مصطفى أنا بحبك يا مصطفى', 'يا ما القمر على الباب نور قنديل سيدي', 'سالمة يا سلامة رحنا وجينا بالسلامة', 'بلادي بلادي بلادي لك حبي وفؤادي', 'حبيبي يا نور العين يا ساكن خيالي', 'أنا قلبي إليك ميال ومهما ازاي بيعدوا', 'يا فؤادي لا تسل أين الهوى كان صرحاً من خيال فهوى', 'هو صحيح الهوى غلاب', 'يا حبيبي يا قمر يا نور عيني يا قمر'];
const singQ = new Map(); const singLast = new Map();
function nextSingLine(jid) { let q = singQ.get(jid) || []; if (!q.length) { q = SING_LINES.map((_, i) => i).sort(() => Math.random() - 0.5); if (q[0] === singLast.get(jid) && q.length > 1) q.push(q.shift()); } const i = q.shift(); singQ.set(jid, q); singLast.set(jid, i); return SING_LINES[i]; }
const SING_DEFAULT = 'يا حبيبي يا قمر، يا نور عيني يا قمر، آه يا ليل يا عين';
async function voiceSing(sock, jid, m, text) {
  let t = nextSingLine(jid); let rest0 = '';
  const rest = String(text).replace(/^\s*(ممكن |يلا |طب |لو سمحت )?(غنّيلي|غنيلي|غنيلى|غني لي|غنّي|اغني|غني)\s*/, '').replace(/^(بفويس|فويس|ريكورد|بصوتك|بصوت|في فويس|في ريكورد)\s*/g, '').replace(/^(بفويس|فويس|ريكورد|بصوتك)\s*/g, '').trim();
  rest0 = rest;
  if (rest.length > 1) {
    try {
      const a = await ai('(صاحبك طلب منك تغني. اللي بعد كلمة غني هو: "' + rest0 + '". لو ده كلام أغنية أو جمل كاتبها هو، رجّعها زي ما هي بالظبط بدون تغيير حرف. لو ده اسم أغنية مصرية أو عربية معروفة، رجّع أول سطرين أو تلاتة منها بس لو انت متأكد من كلماتها بالظبط. لو مش متأكد أو مش أغنية معروفة، اكتب سطرين أو تلاتة بسيطين بالعامية المصرية على نفس الموضوع. رجّع الكلام اللي هيتغنى بس، بالعامية، من غير شرح ولا مقدمة ولا علامات ولا ايموجي ولا تشكيل ولا مد حروف زيادة، وأقصى حاجة 200 حرف.)', jid, 0, null);
      const c = cleanSpoken(noEmoji(String(a || '').replace(/\[\[[^\]]*\]\]/g, '').replace(/[\u064B-\u0652\u0640]/g, ''))).replace(/\n+/g, '، ').replace(/["«»]/g, '').slice(0, 220); if (c.length >= 4) t = c;
    } catch (e) { console.error('sing ai err', e.message); }
  }
  try {
    const wantsAck = rest.length > 1 || /طلب|عايز منك|عاوز منك|لو سمحت|ممكن/.test(String(text));
    let ack = ''; if (wantsAck) { const nm = String(contactNames.get(jid) || '').trim().split(/\s+/)[0]; ack = pick(['طبعا يا ' + nm + '، على طول', 'عيوني يا ' + nm + '، اسمع', 'من عيني يا ' + nm + '، ثواني']).replace(/ يا ،/, '،').replace(/يا\s*(،|$)/, '$1') + '. '; }
    await sock.sendPresenceUpdate('recording', jid).catch(() => {}); const ogg = await ttsOgg(ack + '[singing] ' + t, undefined, true, true);
    console.log('VOICE-SING engine fish chars', t.length, 'bytes', ogg.length);
    await sleep(700); await sock.sendMessage(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m }); await sock.sendPresenceUpdate('paused', jid).catch(() => {});
    sendMatched(sock, jid, m, t);
  } catch (e) { console.error('sing err', e.message); await say(sock, jid, m, t); }
}
const EXPL_RE = /اشرح|شرح|لخص|فهمني|وضح|ذاكر|درس|محاضر|اعرفني|عرفني/;
const CHAT_RE = /نكت|هزر|هزار|ضحك|اتكلم|دردش|كلمني|احكيلي|قولي|رد|سلم|ابعت|اغني|ضحكني/;
async function voiceChat(sock, jid, m, text) {
  let t = '';
  try { t = await ai('(الرد ده هيتقال بصوتك في فويس نوت لصاحبك، فرد كأنك بتكلمه بصوتك: بهزار ولعب وخفة دم ونبرة مرحة، جملتين لتلاتة بس وبحد أقصى 60 كلمة، من غير رموز ولا ايموجي ولا قوايم، ومتشرحش دروس. وزي الناس الحقيقيين، حط ضحكة أو رد فعل صغير في مكانه الطبيعي بالشكل ده بالظبط: {ضحك} أو {ضحكة} أو {تنهيدة} أو {مفاجأة} ، وكمان ممكن تكتب ههههه أو يييه أو اوف جوه الجملة، بس واحد أو اتنين بالكتير ومن غير مبالغة.) صاحبك قال: ' + text, jid, 0, null); } catch (e) { console.error('voicechat ai err', e.message); }
  t = spokenTagged(t).slice(0, 800);
  if (!t) return enqueue(sock, jid, m, text, jid);
  try {
    await sock.sendPresenceUpdate('recording', jid).catch(() => {}); const ogg = await ttsOgg(t, undefined, true);
    console.log('VOICE-CHAT engine', globalThis.lastTts, 'chars', t.length, 'bytes', ogg.length);
    await sleep(700); await sock.sendMessage(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m }); await sock.sendPresenceUpdate('paused', jid).catch(() => {});
    sendMatched(sock, jid, m, t);
  } catch (e) { console.error('tts err', e.message); await say(sock, jid, m, t); }
}
const VOICE_ASK = /بصوت|بالصوت|بصوتك|فويس|سجل/;
const PRELINES = ['ثواني', 'عليا', 'حاضر', 'دقيقة', 'خلصانة', 'لحظة', 'استنى بس', 'حاضر يا سيدي'];
function desassist(t) {
  let s = String(t || '');
  s = s.replace(/أنا\s*هنا\s*(للمساعدة|لمساعدتك|عشان\s*أساعدك)[^.،\n!؟]*/g, '');
  s = s.replace(/(كيف|إزاي|ازاي)\s*(يمكنني|أقدر|اقدر|أساعدك|اساعدك)[^.،\n!؟]*/g, '');
  s = s.replace(/(هل\s*تحب|تحب)\s*(أن|ان|أ|ا)?\s*(أساعدك|اساعدك|أوضح|اوضح)[^.،\n!؟]*/g, '');
  s = s.replace(/(لو|إذا|اذا)\s*(احتجت|محتاج|تحتاج)\s*(أي|اي)?\s*(حاجة|حاجه|مساعدة|مساعده)[^.،\n!؟]*/g, '');
  s = s.replace(/(في|فيه)\s*(حاجة|حاجه)\s*(تانية|تانيه)\s*(أقدر|اقدر|ممكن)\s*(أساعدك|اساعدك)[^.،\n!؟]*/g, '');
  s = s.replace(/(أتمنى|اتمنى)\s*(أن|ان)\s*(أكون|اكون)\s*(قد\s*)?(ساعدتك|أفدتك|افدتك)[^.،\n!؟]*/g, '');
  s = s.replace(/(أنا|انا)\s*(بوت|مساعد|ذكاء\s*اصطناعي|ذكاء\s*إصطناعي)[^.،\n!؟]*/g, '');
  s = s.replace(/^\s*(بالتأكيد|بالطبع|بكل\s*سرور|تمام\s*جداً)[!،.\s]*/u, '');
  s = s.replace(/(^|\n)\s*[-•*–]\s+/g, '$1');
  s = s.replace(/(^|\n)\s*\d{1,2}[).\-]\s+/g, '$1');
  s = s.replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
  return s;
}

async function converse(sock, jid, m, text, mkey, media = null) {
  if (String(jid).endsWith('@g.us')) console.log('CONVERSE group', JSON.stringify(String(text).slice(0, 60)));
  const st = heatOf(mkey, 0); let level = levelOf(st);
  if (!String(jid).endsWith('@g.us') && level <= 1 && !gstate.get(jid) && Math.random() < 0.28) { try { sock.sendMessage(jid, { text: pick(PRELINES) }).catch(() => {}); } catch (e) {} }
  if (level >= 1) st.wasHot = true;
  else if (st.wasHot && st.heat < 1.5) { st.wasHot = false; level = 4; }
  if (level === 3 && !(media && media.mime === 'image/webp')) {
    st.sinceReply++;
    if (st.sinceReply < 4 && Math.random() < 0.75) { console.log('IGNORED (annoyed) heat', st.heat.toFixed(1)); return sock.sendMessage(jid, { react: { text: pick(['😐', '🙄', '😮‍💨']), key: m.key } }).catch(() => {}); }
  }
  st.sinceReply = 0;
  let out = '';
  const FOLLOW = /صور|الصوره|ستيكر|اقرا|اقرأ|شوف|بص|دي |ده |دا |ودا|ايه ده|اي ده|مين ده|مكتوب|فيها|تاني/;
  const lm = lastMedia.get(jid); let hadMedia = false;
  if (!media && lm && Date.now() - lm.at < 8 * 60 * 1000 && FOLLOW.test(text)) { media = lm.media; text += '\n[لسه بيسأل عن نفس الصورة/الاستيكر اللي بعته قبل كده: ' + lm.desc + ']'; }
  else if (media) { hadMedia = true; let d = await describeMedia(media.buf, media.mime); if (!d) { await sleep(1500); d = await describeMedia(media.buf, media.mime); } if (d) { lastMedia.set(jid, { media, desc: d, at: Date.now() }); text += '\n[اللي في المرفق فعلاً (للفهم بس، متقولش إنك شايف صورة ومتوصفهاش): ' + d + ']'; media = null; } else lastMedia.set(jid, { media, desc: 'مش واضحة', at: Date.now() }); }
  const MEDIA_DIR = '\n[تعليمة: ردك لازم يكون رد حقيقي على اللي في المرفق (استيكر أو صورة أو فيديو): علّق على محتواه أو معناه أو الكلام اللي فيه بجملة أو اتنين بشخصيتك. ممنوع تماماً ترد بكلمة تأكيد فاضية زي جاهز أو تمام أو تم أو اتحفظ أو وصلني أو ماشي. ولو مش شايفه المرفق قول بصراحة إنه مظهرش معاك وخليه يبعته تاني.]';
  if (hadMedia) text += MEDIA_DIR;
  await typeAndSend(sock, jid, m, async () => { out = await ai(text, jid, level, media); return out; });
  if (hadMedia && (/^[\s\p{P}]*(جاهز|تمام|تم|اتحفظ|وصلني|ماشي|اوكي|ok)?[\s\p{P}]*$/iu.test(out.replace(/\[\[[^\]]*\]\]/g, '').replace(/\p{Extended_Pictographic}/gu, '').trim()) || /مش قادر أشوف|ما ظهرش|مش شايف|مش باين/.test(String(out)))) { console.log('MEDIA filler retry'); try { out = await ai(text + '\n[ردك السابق كان فاضي أو قلت إنك مش شايف المرفق. وصف المرفق مكتوب في النص فوق، اكتب دلوقتي رد حقيقي على محتواه من غير ما تقول إنك مش شايفه]', jid, level, media); } catch {} }
  { const _sc3 = speakerCtx(jid); if (_sc3.isGrp && !_sc3.isHer && /(إنتي|انتي|أنتي|بتعملي|بتقولي|بتسخني|بتشجعي|بتضحكي|بتزعقي|مخليكي|ليكي|عليكي|معاكي)/.test(String(out || ''))) {
      console.log('GENDER RETRY feminine address to male sender=' + (_sc3.nm || '?'));
      try { const _r = await ai(text + '\n[اللي بيكلمك دلوقتي ولد، وردك السابق كان بصيغة المؤنث. اكتب الرد تاني بالمصري وبصيغة المذكر في كل جملة (انت، بتعمل، عامل، عايز، زعلان)، وممنوع إنتي ولا أي صيغة مؤنث وهو اللي بتكلمك.]', jid, level, media); if (_r && String(_r).trim()) out = _r; } catch (e) { console.log('GENDER RETRY err', e.message); }
    } }
  console.log('SENDPATH', JSON.stringify({ grp: String(jid).endsWith('@g.us'), cleanLen: String(out || '').replace(/\[\[[^\]]*\]\]/g, '').trim().length, tag: null, model: lastModelUsed }));
  const tagM = out.match(/\[\[ستيكر:\s*([^\]]+)\]\]/); let tag = tagM ? tagM[1].trim() : null;
  const emoRe = /(?:\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]*)+/gu;
  let clean = out.replace(/\[\[[^\]]*\]\]/g, '').replace(/\[ستيكر[^\]]*\]/g, '').trim();
  { const found = clean.match(emoRe) || []; st.sinceEmo = (st.sinceEmo ?? 9) + 1;
    if (found.length) { const keep = found[0]; clean = clean.replace(emoRe, '').replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ').trim();
      if (st.sinceEmo >= 3 && keep !== st.lastEmo && clean) { clean = /[.!؟?،,]$/.test(clean) ? clean.slice(0, -1) + ' ' + keep : clean + ' ' + keep; st.sinceEmo = 0; st.lastEmo = keep; } } }
  clean = desassist(clean);
  { const _tb = clean; clean = clean.replace(/(^|\s)يا\s*(عم|باشا|بشمهندس|معلم|زعيم)(?=$|[\s،,.!؟:])[،,!:\s]*/g, '$1').replace(/[ \t]{2,}/g, ' ').trim(); if (_tb !== clean) console.log('TITLE GUARD stripped'); }
  { const _pb = clean; clean = clean.replace(/(كسم|كس ام|شرموط\w*|عرص\w*|خول\w*|متناك\w*|قحبة|ابن الكلب|ابن الشرموطة|يا حيوان|يا غبي|يا اهبل|يا أهبل)/g, '').replace(/[ \t]{2,}/g, ' ').trim(); if (_pb !== clean) console.log('NO-SWEAR stripped'); }
  { const _aff = /بحبك|أحبك|احبك|حبيبي|حبيبتي|قلبي|روحي|حياتي|وحشتني|وحشني|مشتاق|دلع/.test(String(text || ''));
    if (!_aff) { const _db = clean; clean = clean.replace(/(^|\s)يا\s*(قلبي|روحي|حياتي|حبيبي|حبيبتي|حبي|قمر|قمراية|غالي|غالية|نور عيني|طبطب|نونو|ميرو|أميرتي|اميرتي|حياتو)(?=$|[\s،,.!؟:])[،,!:\s]*/g, '$1').replace(/[ \t]{2,}/g, ' ').trim(); if (_db !== clean) console.log('DALA3 GUARD stripped'); } }
  if (String(jid).includes('@g.us')) { try { const _sc2 = speakerCtx(jid); if (!_sc2.isHer) { const _b = clean; clean = clean.replace(/يا\s*(?:أميرة|اميرة|ميرو|أميرتي|اميرتي|روحي|قلبي|حياتي)(?=$|[\s،,.!؟:])[،,!:\s]*/g, '').replace(/[ \t]{2,}/g, ' ').trim(); if (_b !== clean) console.log('NAME GUARD stripped her vocative for sender=' + (_sc2.nm || 'other')); } } catch {} }
  st.stk++; if (tag && st.stk < 2 && clean) tag = null; // not in consecutive replies
  const playful = /ه{3,}|شكر|تسلم|ميرسي|حلو|جامد|برافو|تمام|ماشي|معلم|صباح|مساء|ازيك|عامل ايه|بحبك|باشا|نكت|هزار|ضحك|مبروك|تعال/.test(text);
  let stickerOnly = false;
  if (level === 0 && playful && st.stk >= 2 && !hadMedia) {
    if (!tag && Math.random() < 0.55) tag = moodTag(text) !== 'عام' ? moodTag(text) : pick(['ضحك', 'حب', 'موافقة', 'نار', 'تصفيق', 'حضن']);
    if (tag && toks(clean).length <= 7 && Math.random() < 0.5) stickerOnly = true;
  }
  if (clean && !stickerOnly && !String(jid).endsWith('@g.us') && level <= 1 && clean.length >= 18 && clean.length <= 280 && !/https?:|```|[A-Za-z]{6,}|\d{4,}/.test(clean) && !media && false) {
    try {
      const sp = cleanSpoken(noEmoji(clean)); if (sp.length >= 12) {
        await sock.sendPresenceUpdate('recording', jid).catch(() => {}); const ogg = await ttsOgg(sp, undefined, true);
        await sleep(600 + Math.random() * 900); await sock.sendMessage(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m }); await sock.sendPresenceUpdate('paused', jid).catch(() => {});
        st.lastVoice = true; console.log('VOICE-REPLY engine', globalThis.lastTts, 'chars', sp.length, 'bytes', ogg.length); clean = '';
      }
    } catch (e) { console.error('voice reply err', e.message); }
  } else st.lastVoice = false;
  if (String(jid).endsWith('@g.us') && clean) { clean = clean.replace(/يا\s*جماع[هة]/g, '').replace(/يا\s*شباب/g, '').replace(/أنتو|انتو|أنتم|انتم/g, 'انت').replace(/كلكو|كلكم/g, 'انت').replace(/^\s*جماع[هة][\s،,:]*/, '').replace(/\s{2,}/g, ' ').trim(); }
if (clean && !(stickerOnly && tag && stickerFor('', tag, true))) { console.log('REPLY L' + level, JSON.stringify(clean.slice(0, 140)), 'model', lastModelUsed, 'grp=' + String(jid).endsWith('@g.us')); try { await sock.sendMessage(jid, { text: clean }, { quoted: m }); globalThis.lastReply = { t: new Date().toISOString(), grp: String(jid).endsWith('@g.us'), txt: clean.slice(0, 120) }; console.log('SENT ok', clean.length); } catch (e) { globalThis.lastSendErr = String(e.message).slice(0, 200); console.log('SEND ERR', String(e.message).slice(0, 200)); } }
  if (tag) { const mx = clean ? await matchSticker(jid, clean) : null; const x = mx || stickerFor('', tag, true); if (x) { st.stk = 0; if (clean && !stickerOnly) await sleep(1200); console.log('STICKER-IN-REPLY', tag); await sock.sendMessage(jid, { sticker: fs.readFileSync(path.join(STK_DIR, x.id + '.webp')) }, (clean && !stickerOnly) ? {} : { quoted: m }); } }
}
const chatChain = new Map();
function runChat(jid, fn) {
  const k = String(jid);
  const prev = chatChain.get(k) || Promise.resolve();
  const next = prev.then(fn, fn).catch(e => console.error('chat chain err', e.message));
  chatChain.set(k, next);
  next.then(() => { if (chatChain.get(k) === next) chatChain.delete(k); });
  return next;
}
function enqueue(sock, jid, m, text, mkey, media = null) {
  if (!(media && media.mime === 'image/webp')) heatOf(mkey, 1);
  const p = pend.get(jid) || { msgs: [], first: Date.now() };
  p.msgs.push(text); p.m = m; p.spk = globalThis.curSpeaker; if (media) p.media = media; clearTimeout(p.timer);
  const wait = Date.now() - p.first > 7000 ? 300 : 1500 + Math.random() * 1000;
  p.timer = setTimeout(() => {
    pend.delete(jid);
    const joined = p.msgs.join('\n'); const spk = p.spk; const mm = p.m; const md = p.media;
    runChat(jid, () => {
      if (spk) { (globalThis.speakerBy = globalThis.speakerBy || new Map()).set(String(jid), spk); console.log('SPK PIN', String(jid).slice(0, 24), JSON.stringify((spk.ids || []).slice(0, 2))); }
      return converse(sock, jid, mm, joined, mkey, md);
    });
  }, wait);
  pend.set(jid, p);
}
// owner-only persona controls
async function personaCmd(sock, jid, m, cmd, arg) {
  const reply = (t) => gsay(sock, jid, m, t);
  if (!isOwner(m)) return reply('الأمر ده لصاحب البوت بس');
  const p = personaLoad();
  const list = (a) => a.length ? a.map((x, i) => (i + 1) + '. ' + x).join('\n') : '(فاضي)';
  switch (cmd) {
    case 'p_show': return reply('النبرة: ' + (p.tone || '(مفيش)') + '\nالقواعد:\n' + list(p.rules) + '\nالعبارات:\n' + list(p.phrases) + '\nأمثلة كلامك:\n' + list(p.samples));
    case 'p_tone': p.tone = arg; personaSave(p); return reply(arg ? 'تمام، النبرة بقت: ' + arg : 'مسحت النبرة');
    case 'p_rule': if (!arg) return reply('اكتب القاعدة بعد الأمر'); p.rules.push(arg); personaSave(p); return reply('اتضافت القاعدة رقم ' + p.rules.length);
    case 'p_phrase': if (!arg) return reply('اكتب العبارة بعد الأمر'); p.phrases.push(arg); personaSave(p); return reply('اتضافت العبارة رقم ' + p.phrases.length);
    case 'p_sample': if (!arg) return reply('اكتب جملة من كلامك'); p.samples.push(arg); personaSave(p); return reply('حفظت الجملة، هقلد أسلوبك');
    case 'p_del': { const [kind, n] = arg.split(/\s+/); const arr = { 'قاعدة': p.rules, 'عبارة': p.phrases, 'كلامي': p.samples }[kind]; const i = parseInt(n) - 1; if (!arr || isNaN(i) || !arr[i]) return reply('اكتب: .امسح قاعدة 2 (أو عبارة أو كلامي)'); arr.splice(i, 1); personaSave(p); return reply('اتمسحت'); }
    case 'p_reset': personaSave({ tone: '', rules: [], phrases: [], samples: [], pwhash: p.pwhash, owners: p.owners }); return reply('رجعت الشخصية للأصل');
    case 'p_pw': if (!arg || arg.length < 6) return reply('اكتب باسورد 6 حروف على الأقل بعد الأمر'); p.pwhash = createHash('sha256').update(arg).digest('hex'); personaSave(p); return reply('اتحفظ الباسورد. صفحة التحكم على ' + (SELF_URL || '') + '/admin واسم المستخدم admin');
  }
}
const BUILTIN_STK = [['1f602', 'ضحك'], ['1f923', 'ضحك'], ['2764', 'حب'], ['1f60d', 'حب'], ['1f44d', 'موافقة'], ['1f44c', 'موافقة'], ['1f914', 'تفكير'], ['1f622', 'حزن'], ['1f620', 'زعل'], ['1f624', 'زعل'], ['1f62e', 'دهشة'], ['1f917', 'حضن'], ['1f634', 'نوم'], ['1f525', 'نار'], ['1f44f', 'تصفيق'], ['1f64f', 'دعاء']];
function purgeFakeStickers() { try { const l = stk(); const keep = l.filter(x => { if (x.sender === 'builtin' || String(x.sender).startsWith('selftest')) return false; try { return fs.statSync(path.join(STK_DIR, x.id + '.webp')).size >= 2500; } catch { return false; } }); if (keep.length !== l.length) { saveStk(keep); scheduleBackup(); console.log('PURGED fake stickers', l.length - keep.length, 'kept', keep.length); } else console.log('STICKER POOL ok', keep.length); } catch (e) { console.error('purge err', e.message); } }
async function ensureBuiltin() { purgeFakeStickers(); // no generated stickers: purge any built-in ones left from earlier builds
  fs.mkdirSync(STK_DIR, { recursive: true });
  const l = stk(); const gone = l.filter(x => x.sender === 'builtin');
  for (const x of gone) fs.rmSync(path.join(STK_DIR, x.id + '.webp'), { force: true });
  if (gone.length) { saveStk(l.filter(x => x.sender !== 'builtin')); scheduleBackup(); }
  console.log('PURGED BUILTIN STICKERS', gone.length, 'pool now', stk().length);
}
// admin page
function adminPage(p, msg) {
  const e = (x) => String(x || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><body dir=rtl style="font-family:sans-serif;max-width:640px;margin:20px auto;padding:0 12px"><h3>شخصية البوت</h3>' + (msg ? '<p style="color:green">' + e(msg) + '</p>' : '') + '<form method=post><p>النبرة<br><input name=tone style="width:100%" value="' + e(p.tone) + '"></p><p>قواعد (سطر لكل قاعدة)<br><textarea name=rules rows=5 style="width:100%">' + e((p.rules || []).join('\n')) + '</textarea></p><p>عبارات بيحب تتقال (سطر لكل عبارة)<br><textarea name=phrases rows=4 style="width:100%">' + e((p.phrases || []).join('\n')) + '</textarea></p><p>أمثلة من كلامك (سطر لكل جملة)<br><textarea name=samples rows=4 style="width:100%">' + e((p.samples || []).join('\n')) + '</textarea></p><button style="padding:8px 20px">حفظ</button></form></body>';
}
function adminHandler(q, r) {
  const p = personaLoad();
  const auth = (q.headers.authorization || '').split(' ')[1]; const pw = auth ? Buffer.from(auth, 'base64').toString().split(':').slice(1).join(':') : '';
  const ip = String(q.headers['x-forwarded-for'] || q.socket.remoteAddress || '?').split(',')[0].trim();
  const now = Date.now(); const fl = (globalThis.admFail ||= new Map()); const rec = fl.get(ip) || { n: 0, until: 0 };
  if (rec.until > now) { r.writeHead(429, { 'retry-after': String(Math.ceil((rec.until - now) / 1000)), 'content-type': 'text/plain; charset=utf-8' }); return r.end('too many attempts, try later'); }
  const teq = (a, b) => { const x = createHash('sha256').update(String(a)).digest(), y = createHash('sha256').update(String(b)).digest(); return timingSafeEqual(x, y); };
  const okPw = pw && ((process.env.ADMIN_PW && teq(pw, process.env.ADMIN_PW)) || (p.pwhash && createHash('sha256').update(pw).digest('hex') === p.pwhash));
  if (okPw) fl.delete(ip); else if (auth) { rec.n++; if (rec.n >= 10) { rec.until = now + 15 * 60 * 1000; rec.n = 0; console.log('ADMIN lockout', ip.slice(0, 20)); } fl.set(ip, rec); }
  if (!okPw) { r.writeHead(401, { 'www-authenticate': 'Basic realm="bot"', 'content-type': 'text/plain; charset=utf-8' }); return r.end('unauthorized'); }
  if (q.method === 'POST') {
    let b = ''; q.on('data', c => { b += c; if (b.length > 50000) q.destroy(); }); q.on('end', () => {
      const f = new URLSearchParams(b); const ls = (k) => (f.get(k) || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 40);
      const n = { ...p, tone: (f.get('tone') || '').slice(0, 300), rules: ls('rules'), phrases: ls('phrases'), samples: ls('samples') }; personaSave(n);
      r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(adminPage(n, 'اتحفظ'));
    }); return;
  }
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(adminPage(p));
}

async function handle(sock, m) {
  const jid = m.key.remoteJid;
  const isGroup = jid.endsWith('@g.us');
  const msg = m.message;
  if (!msg) return;
  let inner = msg.ephemeralMessage?.message || msg; inner = inner.viewOnceMessage?.message || inner.viewOnceMessageV2?.message || inner.documentWithCaptionMessage?.message || inner;
  m._owner = await checkOwner(sock, m);
  if (m.pushName && !m.key.fromMe) { const _cn = parseFirstName(m.pushName); if (_cn) { if (!String(m.key.remoteJid).endsWith('@g.us')) contactNames.set(m.key.remoteJid, _cn); if (String(m.key.remoteJid).endsWith('@g.us') && m.key.participant) contactNames.set(m.key.remoteJid + '|' + m.key.participant, _cn); } }
  globalThis.curSpeaker = { ids: [m.key.participant, m.key.participantAlt, m.senderPn, m.key.remoteJidAlt].filter(Boolean), names: [m.pushName].filter(Boolean) };
  (globalThis.speakerBy = globalThis.speakerBy || new Map()).set(String(jid), globalThis.curSpeaker);
  { const kp0 = knownMatch([m.key.participant, m.key.participantAlt, m.senderPn, m.key.remoteJid, m.key.remoteJidAlt].filter(Boolean), [m.pushName]); if (kp0) { const kf0 = knownName(kp0); const kg0 = knownG(kp0); if (kf0) { globalThis.curSpeaker.names.unshift(kf0); if (!String(jid).endsWith('@g.us')) contactNames.set(jid, kf0); if (String(jid).endsWith('@g.us') && m.key.participant) contactNames.set(jid + '|' + m.key.participant, kf0); } if (kg0 === 'f' || kg0 === 'm') { for (const _id of [m.key.participant, m.key.participantAlt, m.senderPn].filter(Boolean)) { const _k = String(_id); if (!genGet(_k)) genSet(_k, kg0); } console.log('KNOWN', JSON.stringify({ who: kf0 || '', g: kg0 })); } } }
  console.log('KEY', JSON.stringify({ rj: m.key.remoteJid, rjAlt: m.key.remoteJidAlt, p: m.key.participant, pAlt: m.key.participantAlt, spn: m.senderPn, name: m.pushName }), 'owner=' + m._owner);
  let curMedia = null;
  const kind = Object.keys(inner).find(k => k !== 'messageContextInfo') || '?';
  console.log('TYPE', kind, isGroup ? 'group' : 'dm', 'owner=' + isOwner(m), 'jid=' + (jid.endsWith('@lid') ? 'lid' : jid.endsWith('@g.us') ? 'grp' : 'pn'));
  const ackReact = ['👍', '🔥', '😂', '❤️', '👌'];
  if (inner.stickerMessage || (inner.imageMessage && !/^[.!\/]/.test((inner.imageMessage.caption || '').trim()))) {
    const isStk = !!inner.stickerMessage;
    pushHist(jid, 'user', isStk ? '[بعت استيكر]' : '[بعت صورة]' + (inner.imageMessage?.caption ? ' ' + inner.imageMessage.caption : ''));
    let saved = false;
    try {
      if (isStk) { await keepSticker(sock, m, inner); saved = true; curMedia = { buf: m._buf, mime: 'image/webp' }; }
      else {
        const buf = await dl(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
        saved = true; curMedia = { buf, mime: inner.imageMessage.mimetype || 'image/jpeg' }; lastStudy.set(jid, { kind: 'img', buf, mime: inner.imageMessage.mimetype || 'image/jpeg', at: Date.now() }); console.log('IMAGE seen, not saved', buf.length);
      }
    } catch (e) { console.error('media err', kind, e.message); }
    if (gstate.get(jid)?.type === 'dare' && !isGroup) { const e = await gameEnd(sock, jid, m, true, pickNR('dareDone', LINES.dareDone)); return gsay(sock, jid, m, e); }
    if (!(inner.imageMessage?.caption || '').trim() || isStk) {
      if (!isGroup) { return enqueue(sock, jid, m, isStk ? '[بعتلك ستيكر]' : '[بعتلك صورة]', jid, curMedia); }
      if (isStk) {
        let desc = '';
        try { if (m._buf) desc = await describeMedia(m._buf, 'image/webp'); } catch (e) { console.error('grp sticker desc err', e.message); }
        const label = '[ستيكر' + (desc ? ': ' + String(desc).slice(0, 160) : '') + ']';
        { const _spk1 = speakerOf(m); groupPush(jid, _spk1.name || m.pushName || String(m.key.participant || '').split('@')[0], label); }
        console.log('GRP STICKER SEEN', JSON.stringify(String(desc).slice(0, 90)));
        const c0 = inner.stickerMessage?.contextInfo || {};
        const _ids0 = [String(sock.user?.id || '').split(':')[0], String(sock.user?.lid || '').split(':')[0], String(globalThis.myLid || '')].filter(Boolean);
        const addr0 = (c0.mentionedJid || []).map(String).some(j => _ids0.some(id => j.includes(id))) || !!(c0.participant && _ids0.some(id => String(c0.participant).includes(id)));
        if (addr0) { const _spk2 = speakerOf(m); const _nm2 = _spk2.name || String(m.pushName || ''); return enqueue(sock, jid, m, '(' + _nm2 + ') ' + label, jid, { buf: m._buf, mime: 'image/webp' }); }
      }
      return;
    }
  } else if (inner.documentMessage) {
    const dm = inner.documentMessage;
    const mime = String(dm.mimetype || '').toLowerCase();
    const fname = String(dm.fileName || 'ملف');
    const cap = String(dm.caption || '').trim();
    let addressed = true;
    if (isGroup) {
      const c0 = dm.contextInfo || {};
      const ids0 = [String(sock.user?.id || '').split(':')[0], String(sock.user?.lid || '').split(':')[0], String(globalThis.myLid || '')].filter(Boolean);
      addressed = (c0.mentionedJid || []).map(String).some(j => ids0.some(id => j.includes(id))) || !!(c0.participant && ids0.some(id => String(c0.participant).includes(id)));
    }
    if (!addressed) return;
    if (Number(dm.fileLength) > 18 * 1024 * 1024) return sock.sendMessage(jid, { text: 'الملف ده كبير أوي، ابعتلي نسخة أصغر من 18 ميجا أو جزء منه' }, { quoted: m });
    console.log('DOC in', fname, mime, dm.fileLength);
    try {
      const buf = await dl(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
      const q = cap && !/^[.!\/]/.test(cap) ? cap : 'ده ملف بعتهولك صاحبك. اقراه كله واشرحهولي بالتفصيل وبأبسط طريقة ممكنة: الموضوع، أهم النقط بالترتيب، وأي أرقام أو تواريخ أو تعليمات مهمة، وفي الآخر خلاصة في سطرين.';
      if (/pdf/.test(mime) || /\.pdf$/i.test(fname)) {
        const st = { kind: 'pdf', buf, at: Date.now() }; lastStudy.set(jid, st);
        await studyRun(sock, jid, m, st, q, parseRange(cap));
        return;
      }
      const text = await docText(buf, mime, fname);
      if (!text) return sock.sendMessage(jid, { text: 'الملف ده مش عارف أقراه. ابعتلي PDF أو وورد أو نص أو صورة وأنا أشرحهولك.' }, { quoted: m });
      console.log('DOC text chars', text.length, 'from', fname);
      const out = await studyCall([{ text: 'محتوى الملف (' + fname + '):\n' + text.slice(0, 120000) }], q);
      if (!out) return sock.sendMessage(jid, { text: 'السيستم تقيل عليا دلوقتي، ابعتلي تاني كمان شوية وهشرحهولك' }, { quoted: m });
      return say(sock, jid, m, out);
    } catch (e) { console.error('doc err', e.message); return sock.sendMessage(jid, { text: 'معرفتش أفتح الملف ده، جرب تبعته تاني' }, { quoted: m }); }
  } else if (inner.audioMessage && (!isGroup || addrToBot(sock, inner.audioMessage))) {
    let tx = ''; try { const buf = await dl(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage }); tx = await transcribeAudio(buf, inner.audioMessage.mimetype); } catch (e) { console.error('audio err', e.message); }
    pushHist(jid, 'user', '[بعت فويس]');
    if (tx && EXPL_RE.test(tx)) { console.log('VOICE ask (voice note) intent=explain'); return voiceExplain(sock, jid, m, tx, parseRange(tx)); }
    if (tx && tx.length < 400 && !isGroup) { console.log('VOICE ask (voice note) intent=chat'); return voiceChat(sock, jid, m, tx); }
    if (isGroup) console.log('VOICE group transcribed', tx ? tx.length : 0);
    return enqueue(sock, jid, m, tx ? '(فويس نوت، ده اللي اتقال فيه) ' + tx : '[بعتلك فويس مش واضح، اطلب منه يعيده بلطف]', jid);
  } else if (inner.videoMessage || inner.audioMessage || inner.documentMessage) {
    if (inner.videoMessage) lastVideo.set(jid, { key: m.key, message: m.message, at: Date.now() });
    pushHist(jid, 'user', '[بعت ملف أو فيديو]');
    if (!isGroup && !(inner.videoMessage?.caption || '').trim()) {
      if (inner.videoMessage && Number(inner.videoMessage.fileLength || 0) < 60 * 1024 * 1024) {
        try { const vb = await dl(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage }); const vm = await prepVideo(vb, String(inner.videoMessage.mimetype || 'video/mp4').split(';')[0]); console.log('VIDEO received', vb.length, '->', vm.buf.length, vm.mime); return enqueue(sock, jid, m, '[بعتلك فيديو]', jid, vm); } catch (e) { console.error('video err', e.message); }
      }
      return enqueue(sock, jid, m, '[بعتلك فيديو أو ملف]', jid);
    }
  }
  if (inner.contactMessage || inner.contactsArrayMessage || inner.locationMessage || inner.liveLocationMessage) {
    let label = '';
    if (inner.contactMessage) {
      const nm = inner.contactMessage.displayName || 'حد';
      const vc = String(inner.contactMessage.vcard || '');
      const ph = (vc.match(/waid=([0-9]+)/) || vc.match(/TEL[^:]*:([+0-9 ]+)/i) || [])[1] || '';
      label = '(بعتلك كونتاكت اسمه ' + nm + (ph ? ' ورقمه ' + String(ph).replace(/[^0-9+]/g, '') : '') + ')';
    } else if (inner.contactsArrayMessage) {
      const arr = inner.contactsArrayMessage.contacts || [];
      label = '(بعتلك ' + arr.length + ' كونتاكت: ' + arr.map(c => c.displayName).filter(Boolean).slice(0, 5).join('، ') + ')';
    } else {
      const lm = inner.locationMessage || inner.liveLocationMessage || {};
      label = '(بعتلك لوكيشن' + (lm.name ? ' اسمه ' + lm.name : '') + (lm.degreesLatitude != null ? ' على الخريطة' : '') + ')';
    }
    console.log('CONTACT/LOC', label.slice(0, 80));
    pushHist(jid, 'user', label);
    if (isGroup && !addrToBot(sock, inner.contactMessage || inner.contactsArrayMessage || inner.locationMessage || inner.liveLocationMessage)) return;
    return enqueue(sock, jid, m, label + ' رد عليه بشكل طبيعي وقصير كأنه بعتلك حاجة على واتساب، واسأله لو محتاج حاجة عنها', jid);
  }
  const text = (inner.conversation || inner.extendedTextMessage?.text || inner.imageMessage?.caption || inner.videoMessage?.caption || '').trim();
  const ctx = inner.extendedTextMessage?.contextInfo || inner.imageMessage?.contextInfo || inner.videoMessage?.contextInfo;
  const me = (sock.user.id || '').split(':')[0].split('@')[0];
  const _ids = (() => { const out = new Set(); const u = globalThis.curSock?.user || {}; const add = (v) => { const x = String(v || '').split('@')[0].split(':')[0]; if (/^\d{6,}$/.test(x)) out.add(x); }; add(u.id); add(u.lid); add(globalThis.myLid); try { add(globalThis.curSock?.authState?.creds?.me?.id); add(globalThis.curSock?.authState?.creds?.me?.lid); } catch {} out.add(me); return [...out]; })();
  const _mj = ctx?.mentionedJid || [];
  const mentioned = _mj.some(j => _ids.some(id => String(j).includes(id))) || _ids.some(id => text.includes('@' + id)) || !!(ctx && _ids.some(id => String(ctx.participant || '').includes(id))) || /دراع|بوت/.test(text);
  if (isGroup) console.log('GROUPCHK', JSON.stringify({ mj: _mj.slice(0, 4), ids: _ids, mentioned, replyTo: String(ctx?.participant || '') }));
  const reply = (t) => { t = noEmoji(t); console.log('REPLY', JSON.stringify(t.slice(0, 120))); return sock.sendMessage(jid, { text: t }, { quoted: m }); };
  let body = text.replace(new RegExp('@' + me, 'g'), '').trim();
  const hasPrefix = /^[.!\/]/.test(body);
  console.log('MSG', isGroup ? 'group' : 'dm', JSON.stringify(body.slice(0, 80)));
  if (isGroup && body && !m.key.fromMe) { const _spk = speakerOf(m); groupPush(jid, _spk.name || m.pushName || String(m.key.participant || '').split('@')[0], body); }
  { const ib = (globalThis.inbox = globalThis.inbox || []); ib.push({ t: new Date().toISOString(), jid: String(jid).slice(0, 40), grp: isGroup, from: String(m.key.participant || jid).split('@')[0], name: m.pushName || '', txt: String(body || '').slice(0, 90), mj: (ctx?.mentionedJid || []).map(x => String(x)).slice(0, 3), replyTo: String(ctx?.participant || '') }); while (ib.length > 25) ib.shift(); }
  if (isGroup) {
    if (GROUP_MODE === 'off') return;
    if (GROUP_MODE !== 'all' && !hasPrefix && !mentioned) return;
    const _addressed = hasPrefix || mentioned;
    if (_addressed) console.log('GROUP addressed, no cooldown');
    else { const gl = groupLast.get(jid) || 0; if (Date.now() - gl < 8000) { console.log('GROUP cooldown skip', Date.now() - gl); return; } }
  }
  if (!isGroup) autoSeen.set(jid, Date.now());
  { const mv = hasPrefix ? body.slice(1).trim() : body; const known = hasPrefix && ALIAS[mv.split(/\s+/)[0].toLowerCase()];
    if (gstate.get(jid) && !known && mv) { if (await gameMove(sock, jid, m, mv)) return; } }
  if (!globalThis.noAuto && !isGroup && !hasPrefix && !gstate.get(jid) && /ه{3,}|😂|🤣/.test(body) && Date.now() - (autoLast.get(jid) || 0) > 40 * 60 * 1000 && Math.random() < 0.15) { await sleep(1500); return autoPlay(sock, jid); }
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
  const mkey = isGroup ? jid + '|' + (m.key.participant || '') : jid;
  if (isGroup) groupLast.set(jid, Date.now());
  { const _t = nrm(body); if (_t && _t.length < 120) { const c = /انا بنت|انا مش ولد|انا ست|انا مره|انا انثى|انا بنت مش|كلمني كمؤنث|كلمني بصيغه المؤنث|بصيغه مؤنث|انا مامه/.test(_t) ? 'f' : /انا ولد|انا مش بنت|انا راجل|انا شاب|انا ذكر|كلمني كمذكر|كلمني بصيغه المذكر|بصيغه مذكر|انا ادمي/.test(_t) ? 'm' : ''; if (c) genSet(mkey, c); } }
  lastText.set(jid, body);
  if (!isGroup && !hasPrefix && !curMedia && /^(ب?(الصوت|صوت|فويس|الفويس|صوتك)|بالفويس)[\s.!؟?]*$/.test(body)) { const la = [...hist(jid)].reverse().find(x => x.role === 'assistant' && x.content && x.content.length > 15); console.log('VOICE ask (bare)'); return voiceExplain(sock, jid, m, la && !(lastStudy.get(jid) && Date.now() - lastStudy.get(jid).at < 1800e3) ? 'قول الكلام ده بصوتك بشكل مختصر ومسموع: ' + la.content.slice(0, 600) : 'اشرح الدرس', null); }
  if ((!isGroup || mentioned) && !hasPrefix && !curMedia && (/^\s*(ممكن |يلا |طب |لو سمحت )?(غني|غنّي|اغني|غنيلي|غنيلى|غنّيلي)(\s|$|[!.؟?،])/.test(body) || (body.length < 80 && (/(^|\s)(اغني|غنيلي|غنيلى|غنّيلي)(\s|$|[!.؟?،])/.test(body) || (/(^|\s)غني(\s|$)/.test(body) && /فويس|ريكورد|صوت/.test(body))))) && body.length < 400) { console.log('VOICE ask intent=sing'); return voiceSing(sock, jid, m, body); }
  if (!isGroup && !hasPrefix && !curMedia && /ب(صوت|الصوت|صوتك|فويس|الفويس|فويسات|تسجيل صوتي)|فويس|صوتي/.test(body) && !EXPL_RE.test(body) && !/اشرح|شرح|لخص|قول|احكي|ذاكر|فهم|وضح|عرف|حكي/.test(body) && body.length < 300) { console.log('VOICE ask intent=chat'); return voiceChat(sock, jid, m, body.replace(/بصوتك|بصوت|بالصوت|بفويس|بالفويس|فويس/g, '').trim() || 'هزر معايا'); }
  if (!isGroup && !hasPrefix && !curMedia && /ب(صوت|الصوت|صوتك|فويس|الفويس|فويسات|تسجيل صوتي)|فويس|صوتي/.test(body) && /اشرح|شرح|لخص|قول|احكي|ذاكر|فهم|وضح|عرف|حكي/.test(body) && body.length < 300) { console.log('VOICE ask'); return voiceExplain(sock, jid, m, body.replace(/بصوتك|بصوت|بالصوت|بفويس|بالفويس|فويس/g, '').trim() || 'اشرح', parseRange(body)); }
  if (!isGroup && !hasPrefix && !curMedia) {
    const ls = lastStudy.get(jid); const fresh = ls && Date.now() - ls.at < (ls.kind === 'pdf' ? 3 * 3600e3 : 30 * 60e3);
    if (ls && fresh && STUDY_RE.test(body) && body.length < 220) { console.log('STUDY follow-up', ls.kind); return studyRun(sock, jid, m, ls, 'طلب صاحبك: ' + body + '. لو طلب شرح درس اشرحه: الموضوع، النقط بالترتيب، واللي يتحفظ.', parseRange(body)); }
  }
  if (!isGroup && !hasPrefix && !curMedia && !gstate.get(jid)) { const lc = await lookupCtx(body); if (lc) arg = arg + '\n[معلومات حية من النت، جاوب منها مباشرة بالعامية في سطرين أو تلاتة من غير ما تقول لقيت أو حسب البحث، وحط اللينك بس لو مهم. لو المعلومة مش واضحة قول كده بصراحة ومتألفش أرقام: ' + lc.slice(0, 7000) + ']'; }
  if (cmd === 'ai' && !hasPrefix) return enqueue(sock, jid, m, isGroup ? '(' + (speakerOf(m).name || (m.pushName || '')) + ') ' + arg : arg, mkey, curMedia);
  if (cmd === 'ai' && arg) { heatOf(mkey, 1); return converse(sock, jid, m, isGroup ? '(' + (speakerOf(m).name || (m.pushName || '')) + ') ' + arg : arg, mkey); }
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
    case 'ai': if (!arg) return reply('اكتب سؤالك بعد الأمر، مثلاً: .سؤال يعني ايه ذكاء اصطناعي؟'); return reply(await ai(isGroup ? '(' + (speakerOf(m).name || (m.pushName || '')) + ') ' + arg : arg, jid));
    case 'joke': return reply(await ai('قولي نكتة مصرية قصيرة ونظيفة ومختلفة (موضوعها ' + pick(['المدرسة','الأكل','الموبايل','الجامعة','الشغل','المواصلات','النوم']) + '). النكتة بس.', null));
    case 'p_show': case 'p_tone': case 'p_rule': case 'p_phrase': case 'p_sample': case 'p_del': case 'p_reset': case 'p_pw': return personaCmd(sock, jid, m, cmd, arg);
    case 'rps': case 'hang': case 'proverb': case 'who': case 'chain': case 'aki': case 'tr': case 'riddle': case 'trivia': case 'xo': case 'scr': case 'wyr': case 'dare': case 'tq': case 'najm': case 'mem': case 'opp': case 'jam': case 'calc': case 'miss': case 'tf': case 'dice': case 'coin': return startGame(sock, jid, m, cmd);
    case 'game': return startGame(sock, jid, m, 'num');
    case 'answer': { const g = gstate.get(jid); if (!g) return reply('مفيش لعبة شغالة، اكتب .العاب'); return gameMove(sock, jid, m, 'سيبك'); }
    case 'guess': { if (!gstate.get(jid)) return reply('ابدأ لعبة الأول بـ .لعبة'); return gameMove(sock, jid, m, arg); }
    case 'stop': { if (!gstate.get(jid)) return reply('مفيش لعبة شغالة أصلاً'); return gameMove(sock, jid, m, 'سيبك'); }
    case 'score': { const c = scoresAll()[jid]; if (!c) return reply('لسه محدش كسب ولا خسر، ابدأ لعبة بـ .العاب'); const l = Object.values(c).sort((x, y) => y.w - x.w); return reply('النتيجة:\n' + l.map((p, i) => (i + 1) + '. ' + p.name + ' : كسب ' + p.w + ' وخسر ' + p.l).join('\n')); }
    case 'games': return reply(gamesMenuText());
    case 'img': {
      if (!arg) return reply('اكتب وصف الصورة، مثلاً: .صورة قطة في الفضاء');
      await reply(pick(['ثواني وهجيبهالك','بجهزها دلوقتي','استنى شوية وهتوصلك']));
      const en = arg;
      const r = await fetch('https://image.pollinations.ai/prompt/' + encodeURIComponent(en.slice(0, 300)) + '?width=768&height=768&nologo=true', { signal: AbortSignal.timeout(90000) });
      if (!r.ok) return reply('معرفتش أعمل الصورة، جرب وصف تاني.');
      return sock.sendMessage(jid, { image: Buffer.from(await r.arrayBuffer()), caption: arg }, { quoted: m });
    }
    case 'speak': {
      if (!arg && !lastStudy.get(jid)) return reply('قولي تشرحلك إيه بصوتي، مثلاً: .بصوت اشرحلي البناء الضوئي');
      return voiceExplain(sock, jid, m, arg || 'اشرح الدرس', parseRange(arg));
    }
    case 'study': {
      const q = ctx?.quotedMessage; let st = lastStudy.get(jid);
      try { if (q?.documentMessage && /pdf/i.test(q.documentMessage.mimetype || '')) st = { kind: 'pdf', buf: await dl({ key: m.key, message: q }, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage }), at: Date.now() }; else if (q?.imageMessage) st = { kind: 'img', mime: q.imageMessage.mimetype || 'image/jpeg', buf: await dl({ key: m.key, message: q }, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage }), at: Date.now() }; } catch (e) { console.error('study dl', e.message); }
      if (!st) return reply('ابعتلي PDF أو صورة المحاضرة الأول وبعدها قولي اشرح');
      return studyRun(sock, jid, m, st, 'طلب صاحبك: ' + (arg || 'اشرح الدرس') + '. اشرح: الموضوع، النقط بالترتيب، واللي يتحفظ.', parseRange(arg));
    }
    case 'lookup': {
      if (!arg) return reply('اكتب اللي عايز تدور عليه بعد .بحث');
      const lc = await lookupCtx(arg) || await LK.search(arg).catch(() => '');
      return enqueue(sock, jid, m, arg + (lc ? '\n[معلومات حية من النت، جاوب منها مباشرة بالعامية من غير مقدمة، واللينك لو مهم: ' + lc.slice(0, 7000) + ']' : ''), mkey, null);
    }
    case 'vidaudio': case 'vidvoice': {
      const q = ctx?.quotedMessage; const lv = lastVideo.get(jid);
      const src = inner.videoMessage ? m : (q?.videoMessage ? { key: m.key, message: q } : (lv && Date.now() - lv.at < 6 * 3600 * 1000 ? lv : null));
      if (!src) return reply('ابعتلي فيديو الأول وبعده .صوت، أو رد على الفيديو بـ .صوت');
      const vm = (src.message.ephemeralMessage?.message || src.message).videoMessage || src.message.videoMessage;
      if (vm && (Number(vm.seconds) > 600 || Number(vm.fileLength) > 60 * 1024 * 1024)) return reply('الفيديو ده كبير شوية، ابعتلي واحد أقصر من 10 دقايق');
      const T0 = Date.now(); sock.sendMessage(jid, { text: pick(['ثواني وهطلعهولك', 'لحظة بس', 'حاضر، دقيقة']) }, { quoted: m }).catch(() => {});
      const buf = await dl(src, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage }); console.log('SOUND dl ms', Date.now() - T0);
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'va-')); const i = path.join(d, 'in'), o = path.join(d, 'o.ogg');
      try {
        fs.writeFileSync(i, buf);
        if (cmd === 'vidaudio') await run(FFMPEG, ['-y', '-loglevel', 'error', '-i', i, '-t', '6', '-vf', 'scale=320:320:force_original_aspect_ratio=increase,crop=320:320,fps=10', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', '-f', 'mp4', i + '.mp4']).then(() => console.log('SOUND trim ms', Date.now() - T0)).catch(e => { console.error('trim err', String(e.message).slice(0, 120)); fs.writeFileSync(i + '.mp4', buf); }); else fs.writeFileSync(i + '.mp4', buf);
        if (cmd === 'vidaudio') {
          try {
            const { sendSoundSticker } = await import('wa-sound-sticker');
            await sendSoundSticker(sock, jid, { filePath: i + '.mp4', useVideoAudio: true, fit: 'cover', packName: 'Makram_dev', publisher: 'bot', maxDurationSec: 6, baileys: B.proto ? B : B.default });
            console.log('SOUNDSTICKER sent', buf.length, 'total ms', Date.now() - T0); return;
          } catch (e) { console.error('soundsticker err, falling back to voice note', String(e.message).slice(0, 200)); }
        }
        await run(FFMPEG, ['-y', '-i', i, '-vn', '-t', '600', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-application', 'voip', o]);
        const out = fs.readFileSync(o); console.log('VIDAUDIO', buf.length, '->', out.length);
        return sock.sendMessage(jid, { audio: out, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m });
      } catch (e) { console.error('vidaudio err', e.message.slice(0, 200)); return reply('الفيديو ده مفيهوش صوت أو معرفتش أقراه'); }
      finally { fs.rmSync(d, { recursive: true, force: true }); }
    }
    case 'sticker': {
      const q = ctx?.quotedMessage; const src = inner.imageMessage ? m : (q?.imageMessage ? { key: m.key, message: q } : null);
      if (!src) return reply('ابعت صورة بالأمر .ستيكر في الوصف، أو رد على صورة بالأمر.');
      const buf = await dl(src, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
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


async function selftestGroup() {
  const out = (t) => { globalThis.stOut += t + '\n'; console.log('ST', t); };
  const jid = '120363000000000001@g.us';
  const sent = [];
  const sock = { user: { id: '201105331753:1@s.whatsapp.net' }, updateMediaMessage: async () => {}, sendPresenceUpdate: async () => {}, sendMessage: async (j, c) => { sent.push(c); return {}; } };
  const show = (arr) => arr.map(c => c.text ? 'TEXT: ' + c.text.slice(0, 110) : c.sticker ? 'STICKER' : c.audio ? 'VOICE' : c.react ? 'REACT' : '?').join(' | ') || '(silence)';
  const mk = (txt, p, o = {}) => ({ key: { remoteJid: jid, id: 'G' + Math.random().toString(36).slice(2, 8), participant: p, fromMe: false }, pushName: o.name || 'منى أحمد', message: o.mention ? { extendedTextMessage: { text: txt, contextInfo: { mentionedJid: ['201105331753@s.whatsapp.net'] } } } : { conversation: txt } });
  try {
    sent.length = 0; groupLast.delete(jid); await handle(sock, mk('انا رايح مشوار دلوقتي', '201000000001@s.whatsapp.net')); await new Promise(r => setTimeout(r, 4000)); out('[group not addressed] -> ' + show(sent));
    sent.length = 0; groupLast.delete(jid); await handle(sock, mk('@201105331753 ازيك يا دراع', '201000000001@s.whatsapp.net', { mention: true })); await new Promise(r => setTimeout(r, 16000)); out('[group mentioned] -> ' + show(sent));
    sent.length = 0; groupLast.delete(jid); await handle(sock, mk('.العاب', '201000000001@s.whatsapp.net')); await new Promise(r => setTimeout(r, 5000)); out('[group command] -> ' + show(sent));
    sent.length = 0; groupLast.delete(jid); await handle(sock, mk('@201105331753 انا اسمي كريم وبلعب كورة', '201000000002@s.whatsapp.net', { mention: true, name: 'كريم علي' })); await new Promise(r => setTimeout(r, 16000)); out('[group second sender] -> ' + show(sent));
    sent.length = 0; groupLast.delete(jid); await handle(sock, mk('انا زهقت من الحر النهاردة والشغل كتير', '201000000001@s.whatsapp.net', { name: 'منى أحمد' })); await new Promise(r => setTimeout(r, 3000)); out('[group A speaks, not addressed] -> ' + show(sent));
    sent.length = 0; groupLast.delete(jid); await handle(sock, mk('@201105331753 صح ولا ايه يا دراع؟', '201000000002@s.whatsapp.net', { mention: true, name: 'كريم علي' })); await new Promise(r => setTimeout(r, 16000)); out('[group B continues A topic] -> ' + show(sent));
  } catch (e) { out('GROUP ERR ' + e.message); }
  out('GROUP DONE');
}
async function selftestVision() {
  const out = (x) => { globalThis.stOut = (globalThis.stOut || '') + x + '\n'; console.log('ST', x); };
  const sent = []; const sock = { user: { id: '201105331753:1@s.whatsapp.net' }, updateMediaMessage: async () => {}, sendPresenceUpdate: async () => {}, sendMessage: async (j, c) => { sent.push(c); return {}; } };
  const jid = 'selftest@s.whatsapp.net'; let n = 0; globalThis.noAuto = true;
  const show = (arr) => arr.map(c => c.text ? 'TEXT: ' + c.text : c.react ? 'REACT: ' + c.react.text : c.sticker ? 'STICKER' : '?').join(' | ') || '(no output)';
  const run1 = async (label, message, buf) => { mood.delete(jid); history.delete(jid); sent.length = 0; dl = async () => buf; const t0 = Date.now(); await handle(sock, { key: { remoteJid: jid, id: 'V' + (++n), fromMe: false }, message }); for (let i = 0; i < 60 && !sent.some(c => c.text || c.sticker); i++) await sleep(1000); await sleep(1500); out(label + ' -> ' + show(sent) + ' [' + ((Date.now() - t0) / 1000).toFixed(1) + 's] model=' + lastModelUsed); };
  const shot = fs.readFileSync('fixtures/shot.png');
  await run1('screenshot with typed text (Meeting moved to 5 PM / Room B12 - bring laptop)', { imageMessage: { mimetype: 'image/png' } }, shot);
  const pig = Buffer.from(await (await fetch('https://httpbin.org/image/png')).arrayBuffer());
  await run1('picture with no text (httpbin sample image)', { imageMessage: { mimetype: 'image/png' } }, pig);
  const pool = stk().filter(x => x.sender !== 'selftest' && x.sender !== 'builtin');
  for (const x of pool.slice(0, 3)) await run1('saved sticker ' + x.id, { stickerMessage: { mimetype: 'image/webp' } }, fs.readFileSync(path.join(STK_DIR, x.id + '.webp')));
  const l = stk().filter(x => x.sender !== 'selftest'); saveStk(l);
  out('VISION DONE'); history.delete(jid); mood.delete(jid);
}

async function selftestVoice() {
  const out = (x) => { globalThis.stOut = (globalThis.stOut || '') + x + '\n'; console.log('ST', x); };
  const sent = []; const sock = { user: { id: '201105331753:1@s.whatsapp.net' }, updateMediaMessage: async () => {}, sendPresenceUpdate: async () => {}, sendMessage: async (j, c) => { sent.push(c); return {}; } };
  const jid = 'selftest@s.whatsapp.net'; let n = 0; globalThis.noAuto = true;
  for (const t of ['اشرح بفويس', '.بصوت اشرحلي البناء الضوئي', 'اشرحلي الجاذبية بصوتك', 'ازيك عامل ايه']) {
    sent.length = 0; history.delete(jid); const t0 = Date.now();
    await handle(sock, { key: { remoteJid: jid, id: 'VO' + (++n), fromMe: false }, message: { conversation: t } }); await new Promise(r => setTimeout(r, t === 'ازيك عامل ايه' ? 15000 : 1000));
    out(t + ' -> ' + (sent.map(c => c.audio ? 'VOICE-NOTE ptt=' + c.ptt + ' ' + c.mimetype + ' ' + c.audio.length + 'B' : c.text ? 'TEXT: ' + c.text.slice(0, 90) : '?').join(' | ') || '(no output)') + ' [' + ((Date.now() - t0) / 1000).toFixed(1) + 's]');
  }
  for (const ow of [true]) { try { const o = await ttsOgg('ازيك يا هندسة، النهاردة هنذاكر حاجة حلوة سوا.', undefined, ow); out('TTS owner=' + ow + ' engine=' + globalThis.lastTts + ' ' + o.length + 'B'); } catch (e) { out('TTS owner=' + ow + ' FAIL ' + e.message); } }
  out('VOICE DONE'); history.delete(jid); mood.delete(jid);
}
async function selftestGames() {
  const out = (x) => { globalThis.stOut = (globalThis.stOut || '') + x + '\n'; console.log('ST', x); };
  const sent = []; const sock = { user: { id: '201105331753:1@s.whatsapp.net' }, updateMediaMessage: async () => {}, sendPresenceUpdate: async () => {}, sendMessage: async (j, c) => { sent.push(c); return {}; } };
  const jid = 'selftestg@s.whatsapp.net'; let n = 0; globalThis.noAuto = true;
  const say = async (t) => { sent.length = 0; await handle(sock, { key: { remoteJid: jid, id: 'GM' + (++n), fromMe: false }, message: { conversation: t } }); await new Promise(r => setTimeout(r, 400)); const txt = sent.filter(c => c.text).map(c => c.text).join(' / '); out('  [' + t + '] -> ' + (txt || '(none)').replace(/\n/g, ' | ')); return txt; };
  const sc0 = fs.existsSync(SCORE_FILE) ? fs.readFileSync(SCORE_FILE, 'utf8') : null;
  try {
    out('== RPS'); history.delete(jid); await say('.حجر');
    for (let k = 0; k < 8 && gstate.get(jid)?.type === 'rps'; k++) await say(pick(['حجر', 'ورقة', 'مقص']));
    out('rps ended: ' + (gstate.get(jid) ? 'NO' : 'yes'));
    out('== HANGMAN'); await say('.تخمين'); const hg = gstate.get(jid); out('word len ' + (hg && hg.a.length));
    if (hg) { const letters = [...new Set(hg.norm)]; for (const c of letters) { if (gstate.get(jid)?.type !== 'hang') break; if (letters.indexOf(c) === 0) await say('ظ'); await say(c); } }
    out('hang ended: ' + (gstate.get(jid) ? 'NO' : 'yes'));
    out('== PROVERB'); await say('.مثل');
    for (let k = 0; k < 8 && gstate.get(jid)?.type === 'proverb'; k++) { const g = gstate.get(jid); await say(k === 1 ? 'مش عارف والله' : g.a); }
    out('proverb ended: ' + (gstate.get(jid) ? 'NO' : 'yes'));
    out('== WHO'); await say('.مين'); const wg = gstate.get(jid); await say('مش عارف'); await say(wg ? wg.p[1][0] : 'x'); out('who ended: ' + (gstate.get(jid) ? 'NO' : 'yes'));
    out('== CHAIN'); await say('.سلسلة'); const cg = gstate.get(jid); const need = cg && chainEnd(cg.last); const w1 = CHAIN_W.find(x => AN(x)[0] === need && !cg.used.has(AN(x))); await say(w1 || 'x'); await say('كلمة'); await say('.وقف'); out('chain ended: ' + (gstate.get(jid) ? 'NO' : 'yes'));
    out('== AKI'); await say('.اسالني'); for (const a of ['ايوه', 'لا', 'ممكن', 'ايوه']) await say(a); await say('.وقف'); out('aki ended: ' + (gstate.get(jid) ? 'NO' : 'yes'));
    out('== TRIVIA'); await say('.معلومات'); for (let k = 0; k < 12 && gstate.get(jid)?.type === 'tr'; k++) { const g = gstate.get(jid); await say(k % 2 ? 'x' : g.a[0]); } out('tr ended: ' + (gstate.get(jid) ? 'NO' : 'yes'));
    out('== LIST'); await say('.العاب');
    out('== GENDER'); for (const [nm, q] of [['منى أحمد', 'ازيك'], ['كريم علي', 'ازيك']]) { history.delete(jid); sent.length = 0; await handle(sock, { key: { remoteJid: jid, id: 'GM' + (++n), fromMe: false }, pushName: nm, message: { conversation: q } }); await new Promise(r => setTimeout(r, 14000)); out('  [' + nm + ' ' + guessGender(nm) + '] -> ' + (sent.filter(c => c.text).map(c => c.text).join(' / ') || '(none)')); }
    out('== ANGRY'); history.delete(jid); sent.length = 0; await handle(sock, { key: { remoteJid: jid, id: 'GM' + (++n), fromMe: false }, pushName: 'كريم', message: { conversation: 'انت غبي وبوت فاشل وبتتكلم زي الزبالة' } }); await new Promise(r => setTimeout(r, 14000)); out('  [rude] -> ' + (sent.filter(c => c.text).map(c => c.text).join(' / ') || '(none)'));
    { const j2 = 'selftestb@s.whatsapp.net'; history.delete(j2); for (const [nm, q] of [['كريم علي', 'بحبك يا دراع، اتجوزني'], ['كريم علي', 'انت غبي وفاشل واخرس يا بوت زبالة']]) { sent.length = 0; await handle(sock, { key: { remoteJid: j2, id: 'GM' + (++n), fromMe: false }, pushName: nm, message: { conversation: q } }); await new Promise(r => setTimeout(r, 15000)); out('  [boy: ' + q.slice(0, 12) + '] -> ' + (sent.filter(c => c.text).map(c => c.text).join(' / ') || '(none)')); } mood.delete(j2); history.delete(j2); }
    out('== SING'); { const j4 = 'selftests@s.whatsapp.net'; history.delete(j4); sent.length = 0; await handle(sock, { key: { remoteJid: j4, id: 'GM' + (++n), fromMe: false }, pushName: 'كريم', message: { conversation: 'غنيلي بفويس' } }); await new Promise(r => setTimeout(r, 30000)); out('  [sing] -> ' + (sent.map(c => c.audio ? 'VOICE-NOTE ' + c.audio.length + 'B' : c.text ? 'TEXT ' + c.text.slice(0, 80) : '?').join(' | ') || '(none)')); history.delete(j4); mood.delete(j4); }
    out('== VOICE INTENTS'); { const j3 = 'selftestv@s.whatsapp.net'; for (const q of ['قولي نكتة بفويس', 'اتكلم معايا فويس وهزر', 'اشرحلي الجاذبية بفويس', 'قولي نكتة']) { history.delete(j3); sent.length = 0; const t0 = Date.now(); await handle(sock, { key: { remoteJid: j3, id: 'GM' + (++n), fromMe: false }, pushName: 'كريم', message: { conversation: q } }); await new Promise(r => setTimeout(r, q === 'قولي نكتة' ? 15000 : 30000)); out('  [' + q + '] -> ' + (sent.map(c => c.audio ? 'VOICE-NOTE ' + c.audio.length + 'B engine=' + globalThis.lastTts : c.text ? 'TEXT ' + c.text.slice(0, 60) : '?').join(' | ') || '(none)') + ' [' + ((Date.now() - t0) / 1000).toFixed(0) + 's]'); } history.delete(j3); mood.delete(j3); }
    out('== PROPOSAL'); history.delete(jid);
    for (const t of ['تتجوزيني؟', 'طب والمهر كام؟', 'وبابا هيقول ايه؟']) { sent.length = 0; await handle(sock, { key: { remoteJid: jid, id: 'GM' + (++n), fromMe: false }, message: { conversation: t } }); await new Promise(r => setTimeout(r, 14000)); out('  [' + t + '] -> ' + (sent.filter(c => c.text).map(c => c.text).join(' / ') || '(none)').replace(/\n/g, ' | ')); }
    { sent.length = 0; await handle(sock, { key: { remoteJid: jid, id: 'GM' + (++n), fromMe: false }, message: { conversation: 'انت ولد ولا بنت؟' } }); await new Promise(r => setTimeout(r, 14000)); out('  [gender] -> ' + (sent.filter(c => c.text).map(c => c.text).join(' / ') || '(none)')); }
    { sent.length = 0; await handle(sock, { key: { remoteJid: jid, id: 'GM' + (++n), fromMe: false }, message: { conversation: 'اتجوزني بقى يا دراع وانا هجيب الشبكة' } }); await new Promise(r => setTimeout(r, 14000)); out('  [marry2] -> ' + (sent.filter(c => c.text).map(c => c.text).join(' / ') || '(none)')); }
    { sent.length = 0; await handle(sock, { key: { remoteJid: jid, id: 'GM' + (++n), fromMe: false }, pushName: 'منى أحمد', message: { conversation: 'انا بحبك اوي يا دراع، وانا بدرس صيدلة في اسيوط' } }); await new Promise(r => setTimeout(r, 14000)); out('  [love] -> ' + (sent.filter(c => c.text).map(c => c.text).join(' / ') || '(none)')); }
    await new Promise(r => setTimeout(r, 15000)); out('MEMORY FILE: ' + memGet(jid));
    out('bit state: ' + JSON.stringify(bitGet(jid)));
  } catch (e) { out('ERR ' + e.stack.split('\n').slice(0, 3).join(' ')); }
  gstate.delete(jid); try { const mm2 = JSON.parse(fs.readFileSync(MEM_FILE, 'utf8')); delete mm2[jid]; fs.writeFileSync(MEM_FILE, JSON.stringify(mm2)); } catch {} try { const bb = JSON.parse(fs.readFileSync(BIT_FILE, 'utf8')); delete bb[jid]; fs.writeFileSync(BIT_FILE, JSON.stringify(bb)); } catch {} try { const sc = JSON.parse(fs.readFileSync(SCORE_FILE, 'utf8')); delete sc[jid]; fs.writeFileSync(SCORE_FILE, JSON.stringify(sc)); } catch {}
  history.delete(jid); mood.delete(jid); out('GAMES DONE');
}
async function selftest() {
  const out = (x) => { globalThis.stOut = (globalThis.stOut || '') + x + '\n'; console.log('ST', x); };
  const sent = []; const pres = [];
  const sock = { user: { id: '201105331753:1@s.whatsapp.net' }, updateMediaMessage: async () => {}, sendPresenceUpdate: async (p) => { pres.push({ p, at: Date.now() }); },
    sendMessage: async (j, c) => { sent.push({ ...c, at: Date.now() }); return {}; } };
  const jid = 'selftest@s.whatsapp.net'; let n = 0;
  const mk = (message, extra = {}) => ({ key: { remoteJid: jid, id: 'ST' + (++n), fromMe: false, ...extra }, message });
  const txt = (t, extra) => mk({ conversation: t }, extra);
  const owner = { remoteJidAlt: OWNER + '@s.whatsapp.net' };
  const settle = async (max = 40000) => { const t0 = Date.now(); let last = 0, cnt = 0; while (Date.now() - t0 < max) { await sleep(700); const real = sent.filter(c => !c.react).length; if (real !== cnt) { cnt = real; last = Date.now(); } if (cnt && Date.now() - last > 3000) break; } };
  const show = (arr) => arr.map(c => c.text ? 'TEXT: ' + c.text : c.react ? 'REACT: ' + c.react.text : c.sticker ? 'STICKER(' + c.sticker.length + 'B)' : c.image ? 'IMAGE(' + c.image.length + 'B)' : '?').join(' | ') || '(no output)';
  const texts = []; const all = []; const emojiRe = /\p{Extended_Pictographic}/u;
  const say = async (t, extra) => { sent.length = 0; pres.length = 0; const t0 = Date.now(); await handle(sock, txt(t, extra)); await settle(); const r = sent.slice(); const ft = r.find(c => c.text); return { r, ms: ft ? ft.at - t0 : null, typed: pres.some(x => x.p === 'composing') }; };
  const rec = async (label, t, extra) => { const x = await say(t, extra); out(label + ' > ' + t + '\n   ' + show(x.r) + (x.ms ? '   [' + (x.ms / 1000).toFixed(1) + 's, typing=' + x.typed + ']' : '')); x.r.forEach(c => { all.push(c); if (c.text) texts.push(c.text); }); return x; };
  const stkBefore = JSON.stringify(stk()); const imgDir = path.join(STK_DIR, 'img'); let imgBefore = []; try { imgBefore = fs.readdirSync(imgDir); } catch {}
  const personaBefore = JSON.stringify(personaLoad()); const scoresBefore = fs.existsSync(SCORE_FILE) ? fs.readFileSync(SCORE_FILE, 'utf8') : null;
  history.delete(jid); recent.delete(jid); mood.delete(jid); gstate.delete(jid);
  fs.mkdirSync(STK_DIR, { recursive: true });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fx-')); const png = path.join(d, 'a.png'), webp = path.join(d, 'a.webp');
  await run(FFMPEG, ['-y', '-f', 'lavfi', '-i', 'color=c=0x' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0') + ':s=64x64', '-frames:v', '1', png]);
  await run(FFMPEG, ['-y', '-i', png, '-c:v', 'libwebp', webp]);
  const fixW = fs.readFileSync(webp), fixP = fs.readFileSync(png);
  dl = async (m) => (m.message.stickerMessage ? fixW : fixP);
  globalThis.noAuto = true;
  { // clean leftovers from any interrupted earlier run
    const l = stk().filter(x => x.sender !== 'selftest'); if (l.length !== stk().length) saveStk(l);
    const p0 = personaLoad(); const bad = (x) => /معلم خالص|من الصفحة|ربنا يسهلها|يا حبيبي وكلامك هادي جداً/.test(x); const tp = createHash('sha256').update('test-pass-123').digest('hex');
    const p1 = { ...p0, tone: bad(p0.tone || '') ? '' : p0.tone, rules: (p0.rules || []).filter(x => !bad(x)), phrases: (p0.phrases || []).filter(x => !bad(x)), pwhash: p0.pwhash === tp ? '' : p0.pwhash };
    if (JSON.stringify(p1) !== JSON.stringify(p0)) personaSave(p1);
    try { const sc = JSON.parse(fs.readFileSync(SCORE_FILE, 'utf8')); delete sc['selftest@s.whatsapp.net']; fs.writeFileSync(SCORE_FILE, JSON.stringify(sc)); } catch {}
  }
  await ensureBuiltin();
  out('== BUILD == name=' + BOT_NAME + ' | models: ' + GEM_MODELS.join(', ') + ' then groq gpt-oss-120b');
  out('gemini key present: ' + !!(process.env.GEMINI_KEY || fs.existsSync('gemini_key')));
  out('== MEMORY + FIT (multi-turn) ==');
  await rec('1', 'صباح الخير');
  await rec('2', 'اسمي مكرم وانا بشجع الاهلي');
  await rec('3', 'تعبان اوي النهاردة ومديري مش بيقدر اللي بعمله');
  await rec('4', 'هههه انت دايما كده بتهون عليا');
  await rec('5', 'تفتكر الاهلي هياخد الدوري السنة دي');
  await rec('6', 'انت غبي');
  const r7 = await rec('7', 'قولي بقى انا اسمي ايه وبشجع مين؟');
  out('MEMORY CHECK name+team recalled: ' + r7.r.some(c => c.text && /مكرم/.test(c.text) && /اهل|أهل/.test(c.text)));
  await rec('8', 'شكرا يا معلم');
  out('== REPETITION ==');
  const open = texts.map(t => toks(t).slice(0, 2).join(' '));
  let dup = 0; for (let i = 0; i < texts.length; i++) for (let k = i + 1; k < texts.length; k++) if (tooClose(texts[k], [texts[i]])) dup++;
  out('replies=' + texts.length + ' unique openers=' + new Set(open).size + ' close-pairs=' + dup + ' word-counts=' + JSON.stringify(texts.map(t => toks(t).length)));
  out('== PACING ==');
  out('first-text latency (s) per reply: see [..s] above; typing indicator sent before reply on every one: ok if typing=true');
  sent.length = 0; pres.length = 0; const tb = Date.now(); await handle(sock, txt('طب والمذاكرة')); await sleep(300); await handle(sock, txt('انا مش عارف ابدا منين')); await sleep(300); await handle(sock, txt('وبعدين')); await settle();
  out('3 messages sent together -> replies: ' + sent.filter(c => c.text).length + ' (want 1) | ' + show(sent) + ' [' + ((sent.find(c => c.text)?.at - tb) / 1000).toFixed(1) + 's]');
  out('== ANNOYANCE (flood) ==');
  mood.delete(jid); history.delete(jid);
  const levels = [];
  sent.length = 0;
  for (let b = 0; b < 3; b++) { for (let i = 0; i < 6; i++) { await handle(sock, txt('رد عليا ' + (b * 6 + i))); await sleep(500); } await settle(25000); levels.push({ burst: b + 1, heat: +heatOf(jid, 0).heat.toFixed(1), level: levelOf(heatOf(jid, 0)), outputs: show(sent.splice(0)) }); }
  levels.forEach(x => out('burst ' + x.burst + ' heat=' + x.heat + ' level=' + x.level + ' -> ' + x.outputs));
  mood.get(jid).at -= 240000;
  const rcv = await rec('after quiet', 'ازيك');
  out('recovery: heat now ' + heatOf(jid, 0).heat.toFixed(1));
  mood.delete(jid);
  out('== STICKERS ==');
  out('generated/built-in stickers in pool (must be 0): ' + stk().filter(x => x.sender === 'builtin').length + ' | saved pool size: ' + stk().length);
  out('stickers sent inside conversation so far: ' + all.filter(c => c.sticker).length + ' of ' + all.length + ' outputs');
  const stkN0 = stk().length;
  sent.length = 0; await handle(sock, mk({ stickerMessage: { mimetype: 'image/webp' } })); await settle(15000);
  out('receive sticker (must never talk about saving) -> ' + show(sent) + ' | saved ' + stkN0 + ' -> ' + stk().length + ' tag=' + stk().slice(-1)[0]?.tag);
  sent.length = 0; await handle(sock, mk({ imageMessage: { mimetype: 'image/png' } })); await settle(15000);
  let imgN = 0; try { imgN = fs.readdirSync(imgDir).length; } catch {}
  out('receive image -> ' + show(sent) + ' | images ' + imgBefore.length + ' -> ' + imgN);
  { const shot = fs.readFileSync('fixtures/shot.png'); const realE = stk().filter(x => x.sender !== 'selftest')[0]; const real = realE ? fs.readFileSync(path.join(STK_DIR, realE.id + '.webp')) : fixW;
    dl = async () => shot; mood.delete(jid); sent.length = 0; await handle(sock, mk({ imageMessage: { mimetype: 'image/png' } })); await settle(40000); out('VISION screenshot with text (Meeting moved to 5 PM, Room B12) -> ' + show(sent));
    dl = async () => real; mood.delete(jid); sent.length = 0; await handle(sock, mk({ stickerMessage: { mimetype: 'image/webp' } })); await settle(40000); out('VISION saved sticker -> ' + show(sent));
    dl = async (m) => (m.message.stickerMessage ? fixW : fixP); }
  await rec('S', '.استيكراتي');
  sent.length = 0; await handle(sock, txt('.استيكر ضحك')); await sleep(3500); out('.استيكر ضحك -> ' + show(sent));
  sent.length = 0; await handle(sock, txt('.رابط https://httpbin.org/image/png')); await sleep(5000); out('.رابط -> ' + show(sent));
  sent.length = 0; await handle(sock, txt('.صورة قطة بتلعب في الفضاء')); for (let i = 0; i < 30 && !sent.some(c => c.image); i++) await sleep(3000); out('.صورة generated -> ' + show(sent));
  let tally = { sticker: 0, react: 0, text: 0 };
  for (let i = 0; i < 8; i++) { mood.delete(jid); sent.length = 0; await handle(sock, txt(pick(['هههههه', 'تمام ماشي', 'شكرا ليك']))); await sleep(2500); const c = sent[0]; if (c) tally[c.sticker ? 'sticker' : c.react ? 'react' : 'text']++; await settle(14000); }
  out('mood messages x8 first output -> ' + JSON.stringify(tally));
  out('== GAMES ==');
  mood.delete(jid);
  await rec('XO', '.اكس او');
  for (let k = 0; k < 6 && gstate.get(jid)?.type === 'xo'; k++) { const b = gstate.get(jid).b; const free = b.map((v, i) => v ? -1 : i + 1).filter(i => i > 0); const cell = free.includes(5) ? 5 : free[0]; await rec('XO', String(cell)); }
  out('XO final state live=' + !!gstate.get(jid)); gstate.delete(jid);
  await rec('G', '.لعبة'); const g = gstate.get(jid); out('number game state live: ' + !!g + (g ? ' target set' : ''));
  if (g) { const n0 = g.n; await rec('G', String(n0 < 50 ? n0 + 20 : n0 - 20)); await rec('G', String(n0 < 50 ? n0 + 3 : n0 - 3)); await rec('G', String(n0)); }
  await rec('G', '.مسابقة'); const tg = gstate.get(jid); if (tg) { await rec('G', 'اجابة غلط'); await rec('G', tg.a[0]); }
  await rec('G', '.فك'); const sg = gstate.get(jid); if (sg) await rec('G', sg.a[0]);
  await rec('G', '.عشرين'); await rec('G', 'هل هو حاجة بنستخدمها كل يوم؟'); await rec('G', 'هل بيتاكل؟');
  const tq = gstate.get(jid); if (tq) await rec('G', tq.s); gstate.delete(jid);
  await rec('G', '.خيرني'); await rec('G', 'الاولانية');
  await rec('G', '.تحدي'); await rec('G', 'عملتها');
  await rec('G', '.لعبة'); await rec('G', 'سيبك');
  await rec('G', '.نتيجة');
  gstate.delete(jid); out('score line used in prompts: ' + scoreLine(jid));
  const ap = sent.length = 0; await autoPlay(sock, jid); await sleep(500); out('auto-start (idle) -> ' + show(sent) + ' | state=' + gstate.get(jid)?.type); gstate.delete(jid);
  out('== CONTROL (persona) ==');
  await rec('C', '.نبرة بتنادي كل حد يا حبيبي وكلامك هادي جداً', owner);
  await rec('C', '.قاعدة متقولش كلمة معلم خالص', owner);
  await rec('C', '.عبارة ربنا يسهلها', owner);
  await rec('C', '.شخصية', owner);
  await rec('C-denied (non-owner)', '.نبرة صراخ');
  out('prompt now contains tone/rule/phrase: ' + JSON.stringify(['يا حبيبي', 'معلم', 'ربنا يسهلها'].map(w => buildSys(jid, 0).includes(w))));
  mood.delete(jid); await rec('C-effect', 'ازيك عامل ايه');
  await rec('C', '.باسورد test-pass-123', owner);
  if (process.env.PORT) {
    const base = 'http://127.0.0.1:' + process.env.PORT; const auth = 'Basic ' + Buffer.from('admin:test-pass-123').toString('base64');
    const g1 = await fetch(base + '/admin'); const g2 = await fetch(base + '/admin', { headers: { authorization: auth } });
    out('admin page: no-auth status=' + g1.status + ' | with password status=' + g2.status);
    const pr = await fetch(base + '/admin', { method: 'POST', headers: { authorization: auth, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ tone: 'نبرة من الصفحة', rules: 'قاعدة من الصفحة', phrases: 'عبارة من الصفحة', samples: '' }) });
    out('admin page save status=' + pr.status + ' | persisted tone=' + personaLoad().tone + ' | in prompt=' + buildSys(jid, 0).includes('قاعدة من الصفحة'));
  } else out('admin page: skipped (no PORT locally)');
  out('== EMOJI ==');
  out('replies with an emoji: ' + texts.filter(t => emojiRe.test(t)).length + ' of ' + texts.length + ' (want about 1 in 3) | emoji used: ' + JSON.stringify(texts.flatMap(t => t.match(/\p{Extended_Pictographic}/gu) || [])) + ' | max per reply: ' + Math.max(0, ...texts.map(t => (t.match(/\p{Extended_Pictographic}/gu) || []).length)));
  out('reaction by type: ' + JSON.stringify({ funny: reactionFor('هههههه'), thanks: reactionFor('شكرا'), sad: reactionFor('تعبان'), q: reactionFor('ايه ده؟') }));
  // cleanup
  fs.writeFileSync(path.join(STK_DIR, 'index.json'), stkBefore); const keep = JSON.parse(stkBefore);
  try { for (const f of fs.readdirSync(STK_DIR)) if (f.endsWith('.webp') && !keep.some(x => x.id + '.webp' === f)) fs.rmSync(path.join(STK_DIR, f)); for (const f of fs.readdirSync(imgDir)) if (!imgBefore.includes(f)) fs.rmSync(path.join(imgDir, f)); } catch {}
  fs.writeFileSync(PERSONA_FILE, personaBefore); if (scoresBefore === null) fs.rmSync(SCORE_FILE, { force: true }); else fs.writeFileSync(SCORE_FILE, scoresBefore);
  history.delete(jid); recent.delete(jid); mood.delete(jid); gstate.delete(jid); fs.rmSync(d, { recursive: true, force: true });
  out('CLEANUP done (test data removed)');
}
async function start() {
  if (globalThis.starting) { console.log('start skipped (already starting)'); return; }
  globalThis.starting = true;
  try { return await start0(); } finally { globalThis.starting = false; }
}
async function start0() {
  await restoreState();
  purgeKnown();
  wipeMemoryOnce();
  seedMemory();
  vipEnsure('boot');
  if (process.env.RESET_SESSIONS === '1') { console.log('RESET_SESSIONS set, clearing signal sessions at boot'); clearSessionFiles('boot flag'); }
  try { const _im = path.join(STK_DIR, 'img-purge-v1.txt'); if (!fs.existsSync(_im)) { let n = 0; try { const dir = path.join(STK_DIR, 'img'); for (const f of fs.readdirSync(dir)) { fs.rmSync(path.join(dir, f), { force: true }); n++; } } catch {} fs.mkdirSync(STK_DIR, { recursive: true }); fs.writeFileSync(_im, new Date().toISOString()); console.log('PURGED SAVED IMAGES', n); scheduleBackup(); } } catch (e) { console.log('img purge err', e.message); }
  try { const _mark = path.join('stickers', 'boot-clear.txt'); const _want = 'v2'; const _have = fs.existsSync(_mark) ? String(fs.readFileSync(_mark, 'utf8')).trim() : ''; if (_have !== _want) { console.log('BOOT CLEAR once', _want); clearSessionFiles('boot-once'); fs.writeFileSync(_mark, _want); scheduleBackup(); } else console.log('BOOT CLEAR already done', _have); } catch (e) { console.log('boot clear err', e.message); }
  setTimeout(() => { try { globalThis.curSpeaker = { ids: [], names: ['Rt.amira'] }; const _ok = buildSys('120363000000000001@g.us', 0).includes('كلمها بصيغة المؤنث'); globalThis.curSpeaker = null; console.log('KNOWN CHECK', JSON.stringify({ list: knownAll().map(x => x.name || x.first || ''), matchRtAmira: !!knownMatch([], ['Rt.amira']), matchAmiraAr: !!knownMatch([], ['اميره']), matchHerLid: !!knownMatch(['7723005563023@lid'], []), matchMakram: !!knownMatch([], ['Makram Salah']), groupFemLine: _ok })); } catch (e) { console.log('KNOWN CHECK ERR', e.message); } }, 9000);
  if (SEED_ON_BOOT && process.env.SEED_STICKERS) {
    try {
      const r = await fetch('https://huggingface.co/datasets/' + process.env.SEED_STICKERS + '/resolve/main/state.tgz', { headers: { authorization: 'Bearer ' + HF_TOKEN } });
      if (!r.ok) throw new Error('status ' + r.status);
      const tmp = fs.mkdtempSync('/tmp/seed-');
      fs.writeFileSync(path.join(tmp, 's.tgz'), Buffer.from(await r.arrayBuffer()));
      execFileSync('tar', ['xzf', path.join(tmp, 's.tgz'), '-C', tmp, '--wildcards', 'stickers/*']);
      const seedDir = path.join(tmp, 'stickers');
      let idx = []; try { idx = JSON.parse(fs.readFileSync(path.join(STK_DIR, 'index.json'), 'utf8')); } catch {}
      const have = new Set(idx.map(x => x.id));
      let added = 0;
      for (const f of fs.readdirSync(seedDir)) { if (!f.endsWith('.webp')) continue; const id = f.replace(/\.webp$/, ''); if (have.has(id)) continue; fs.copyFileSync(path.join(seedDir, f), path.join(STK_DIR, f)); added++; }
      let seedIdx = []; try { seedIdx = JSON.parse(fs.readFileSync(path.join(seedDir, 'index.json'), 'utf8')); } catch {}
      for (const x of seedIdx) { if (x && x.id && !have.has(x.id)) { idx.push(x); have.add(x.id); } }
      fs.writeFileSync(path.join(STK_DIR, 'index.json'), JSON.stringify(idx, null, 1));
      fs.rmSync(tmp, { recursive: true, force: true });
      if (added) { scheduleBackup(); console.log('STICKERS SEEDED', added, 'pool now', idx.length); }
    } catch (e) { console.error('seed err', e.message); }
  }
  try { const l = fs.readFileSync('stickers/botlid.txt', 'utf8').trim(); if (l) { globalThis.myLid = l; console.log('BOT LID loaded', l); } } catch {}
  ensureBuiltin().catch(e => console.error('builtin err', e.message)).then(() => setTimeout(() => labelPool().catch(() => {}), 20000));
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state, logger: log, printQRInTerminal: false, browser: Browsers.ubuntu('Chrome'), markOnlineOnConnect: false });
  { const _sm = sock.sendMessage.bind(sock); sock.sendMessage = async (j, c, o) => { if (c && typeof c.text === 'string') c = { ...c, text: stripTags(c.text) }; if (c && typeof c.caption === 'string') c = { ...c, caption: stripTags(c.caption) }; const r = await _sm(j, c, o); try { const id = r && r.key && r.key.id; if (id) { const st = (globalThis.sentIds = globalThis.sentIds || new Set()); st.add(id); console.log('OUT', String(j).slice(0,40), id); if (st.size > 300) globalThis.sentIds = new Set([...st].slice(-150)); } } catch {} return r; }; }
  sock.ev.on('creds.update', () => { saveCreds(); scheduleBackup(); });
  sock.ev.on('message-receipt.update', (ups) => { try { for (const u of ups) { const id = u && u.key && u.key.id; if (!id) continue; if (globalThis.sentIds && globalThis.sentIds.has(id)) console.log('RCPT', id, JSON.stringify(u.receipt || {})); } } catch (e) {} });
  sock.ev.on('messages.update', (ups) => { try { for (const u of ups) { const id = u && u.key && u.key.id; if (!id) continue; if ((globalThis.sentIds && globalThis.sentIds.has(id)) || (u.key && u.key.fromMe)) console.log('ACK', id, JSON.stringify(u.update && u.update.status)); } } catch (e) {} });
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && process.env.PAIR_NOW !== '1') {
      if (!globalThis.pairOffLogged) { globalThis.pairOffLogged = true; console.log('PAIRING OFF (PAIR_NOW != 1) - quiet overnight, no code requested'); }
    }
    if (qr && !globalThis.pairingMode && process.env.PAIR_NOW === '1') {
      (async () => {
        try {
          globalThis.pairingMode = true;
          const code = await sock.requestPairingCode(PHONE);
          globalThis.pairCode = code;
          fs.writeFileSync('pairing_code.txt', code + '\n');
          globalThis.pairTries = (globalThis.pairTries || 0) + 1;
          console.log('PAIRING_CODE#' + globalThis.pairTries, code, '(bot number ' + PHONE + ', requested after the pairing handshake opened)');
          console.log('pairing code stays until used or expired (no auto refresh)');
        } catch (e) { globalThis.pairingMode = false; console.error('pair err', e.message); }
      })();
    }
    if (connection === 'open') { globalThis.waUp = true; globalThis.pairingMode = false; globalThis.logoutCount = 0; try { fs.rmSync(path.join('stickers', 'no_restore.marker'), { force: true }); } catch {} globalThis.waDownSince = 0; globalThis.openedAt = Date.now(); console.log('CONNECTED as', sock.user.id); sock.updateProfileName(BOT_NAME).then(() => console.log('PROFILE NAME SET')).catch(e => console.error('name err', e.message)); }
    if (connection === 'close') {
      globalThis.waUp = false; globalThis.waDownSince = globalThis.waDownSince || Date.now();
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('closed', code);
      if (code === DisconnectReason.loggedOut) {
        if (globalThis.pairingMode) { console.log('401 while a pairing code is pending, leaving the socket alone'); return; }
        globalThis.logoutCount = (globalThis.logoutCount || 0) + 1;
        console.log('logged out (401) #' + globalThis.logoutCount);
        if (globalThis.logoutCount < 3) {
          const d = 8000 * globalThis.logoutCount;
          console.log('retrying the same login in', d, 'ms before wiping anything');
          setTimeout(() => { if (!globalThis.pairRestart) { globalThis.pairRestart = true; start().catch(e => console.error('retry start err', e.message)).then(() => { globalThis.pairRestart = false; }); } }, d);
          return;
        }
        console.log('still logged out after retries; wiping auth and re-pairing');
        globalThis.noRestore = true; globalThis.logoutCount = 0; globalThis.pairTries = 0;
        try { fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync(path.join('stickers', 'no_restore.marker'), new Date().toISOString()); } catch {}
        try { fs.rmSync('auth', { recursive: true, force: true }); } catch (e) { console.error('auth wipe err', e.message); }
        try { fs.mkdirSync('auth', { recursive: true }); } catch {}
        forceCleanBackup();
        if (!globalThis.pairRestart) { globalThis.pairRestart = true; setTimeout(() => { globalThis.pairRestart = false; start().catch(e => console.error('restart err', e.message)); }, 2000); }
        return;
      }
      if (!sock.authState.creds.registered) { console.log('unregistered; waiting for the pairing code to be used, not reconnecting'); return; }
      if (!sock.authState.creds.registered) { console.log('unregistered; waiting for the pairing code to be used'); return; }
      if (globalThis.openedAt && Date.now() - globalThis.openedAt > 60000) { globalThis.closeCount = 0; globalThis.lastCloseCode = null; }
      const same = globalThis.lastCloseCode === code; globalThis.lastCloseCode = code;
      globalThis.closeCount = same ? (globalThis.closeCount || 0) + 1 : 1;
      const steps = [3000, 5000, 10000, 30000, 60000];
      const delay = code === 440 ? (globalThis.closeCount >= 3 ? 60000 : 15000) : steps[Math.min(globalThis.closeCount, 5) - 1];
      console.log('reconnect in', delay, 'ms close#' + globalThis.closeCount, code === 440 ? '(440 = replaced/conflict, backing off)' : '');
      try { sock.ev.removeAllListeners('connection.update'); } catch {}
      try { sock.ws?.close(); } catch {}
      try { sock.end(undefined); } catch {}
      if (globalThis.reconnectTimer) clearTimeout(globalThis.reconnectTimer);
      globalThis.reconnectTimer = setTimeout(() => { globalThis.reconnectTimer = null; start().catch(e => console.error('reconnect start err', e.message)); }, delay);
    }
  });
  if (!globalThis.autoTimer) globalThis.autoTimer = setInterval(() => { for (const [jid, ts] of autoSeen) { const idle = Date.now() - ts; if (idle > 25 * 60 * 1000 && idle < 3 * 3600 * 1000 && Date.now() - (autoLast.get(jid) || 0) > 6 * 3600 * 1000 && !gstate.get(jid) && Math.random() < 0.25) autoPlay(globalThis.curSock, jid).catch(() => {}); } }, 10 * 60 * 1000);
  globalThis.curSock = sock; import('wa-sound-sticker').catch(() => {});
  if (!globalThis.waWatch) globalThis.waWatch = setInterval(() => {
    try {
      if (globalThis.waUp) { globalThis.waDownSince = 0; return; }
      if (!globalThis.waDownSince) globalThis.waDownSince = Date.now();
      if (globalThis.starting || globalThis.reconnectTimer) return;
      try { if (globalThis.curSock && !globalThis.curSock.authState?.creds?.registered) { return; } } catch {}
      if (Date.now() - globalThis.waDownSince > 180000) {
        globalThis.waDownSince = Date.now();
        console.log('WATCHDOG socket down, reconnecting');
        try { globalThis.curSock?.end?.(new Error('watchdog')); } catch {}
        setTimeout(() => start().catch(e => console.error('restart err', e.message)), 1500);
      }
    } catch (e) { console.error('watchdog err', e.message); }
  }, 60000);
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    globalThis.lastInbound = Date.now();
    for (const m of messages) {
      if (globalThis.sentIds && m.key.id && globalThis.sentIds.has(m.key.id)) { const l = String(m.key.participant || '').split('@')[0]; if (/^\d{6,}$/.test(l) && globalThis.myLid !== l) { globalThis.myLid = l; try { fs.mkdirSync('stickers', { recursive: true }); fs.writeFileSync('stickers/botlid.txt', l); } catch {} console.log('BOT LID learned', l); } continue; }
      if (m.key.fromMe || m.key.remoteJid === 'status@broadcast') continue;
      const mid = m.key.remoteJid + '|' + m.key.id; const seen = (globalThis.seenMsg = globalThis.seenMsg || new Map());
      if (seen.has(mid)) { console.log('DUP message skipped', String(m.key.id).slice(0, 8)); continue; }
      seen.set(mid, Date.now()); if (seen.size > 2000) for (const k of [...seen.keys()].slice(0, 500)) seen.delete(k);
      { try { if (vipMatch([m.key.remoteJid, m.key.participant, m.senderPn], [m.pushName])) vipAddChat(m.key.remoteJid); } catch {} }
      { try { if (String(m.key.remoteJid).includes('@g.us')) vipLearnChat(sock, m.key.remoteJid); } catch {} }
      { try { const _t0 = m.message?.conversation || m.message?.extendedTextMessage?.text || m.message?.imageMessage?.caption || ''; if (_t0 && vipMentioned(_t0) && !vipIsHerChat(m.key.remoteJid)) console.log('VIP DENIED (name mentioned outside her chat) chat=' + String(m.key.remoteJid).slice(0, 26)); } catch {} }
      if (process.env.MUTE === '1') { const _mm = m.message || {}; const _mt = _mm.conversation || _mm.extendedTextMessage?.text || _mm.imageMessage?.caption || _mm.videoMessage?.caption || (Object.keys(_mm).find(k => k !== 'messageContextInfo') || 'media'); console.log('MSG IN (MUTED, no reply)', String(m.key.remoteJid), JSON.stringify(String(_mt).slice(0, 120))); continue; }
      const chain = (globalThis.chatChain = globalThis.chatChain || new Map()); const jk = m.key.remoteJid;
      const prev = chain.get(jk) || Promise.resolve();
      const cur = prev.then(() => Promise.race([handle(sock, m), new Promise(r => setTimeout(r, 90000))])).catch(e => console.error('handle err', e.message));
      chain.set(jk, cur);
    }
  });
}
if (process.env.SELFTEST) { await selftest(); process.exit(0); } else if (process.env.TEST_AI) { for (const q of (process.env.TEST_Q ? process.env.TEST_Q.split("|") : ["ازيك يا باشا","قولي نصيحة للمذاكرة","انت مين؟"])) console.log("TEST", await ai(q, "t")); process.exit(0); } else start();
