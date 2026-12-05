import dns from 'node:dns/promises';
import net from 'node:net';
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36';
const T = (ms) => AbortSignal.timeout(ms);
const strip = (h) => h.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const priv = (ip) => /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || ip === '::1' || /^(fc|fd|fe80)/i.test(ip);
export async function safeUrl(u) {
  const x = new URL(u); if (!/^https?:$/.test(x.protocol)) throw new Error('scheme');
  if (net.isIP(x.hostname)) { if (priv(x.hostname)) throw new Error('private'); return x.href; }
  const a = await dns.lookup(x.hostname, { all: true }); if (!a.length || a.some(r => priv(r.address))) throw new Error('private'); return x.href;
}
export async function fetchPage(url, max = 6000) {
  const u = await safeUrl(url);
  const r = await fetch(u, { headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' }, redirect: 'follow', signal: T(15000) });
  if (!r.ok) throw new Error('http ' + r.status);
  const ct = r.headers.get('content-type') || ''; if (!/text|html|xml|json/.test(ct)) throw new Error('type ' + ct);
  const h = (await r.text()).slice(0, 600000); const title = (h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  return { url: r.url, title: strip(title), text: strip(h).slice(0, max) };
}
export async function ddg(q) {
  const r = await fetch('https://www.bing.com/search?q=' + encodeURIComponent(q), { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' }, signal: T(12000) });
  const h = await r.text(); if (!r.ok) throw new Error('bing ' + r.status);
  const out = [];
  for (const m of h.matchAll(/<li class="b_algo"[\s\S]*?<\/li>/g)) {
    const a = m[0].match(/<h2[^>]*><a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); const p = m[0].match(/<p[^>]*>([\s\S]*?)<\/p>/); if (!a) continue;
    let href = a[1].replace(/&amp;/g, '&'); const u = href.match(/[?&]u=a1([^&]+)/);
    if (u) { try { href = Buffer.from(decodeURIComponent(u[1]).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString(); } catch {} }
    out.push({ url: /bing\.com\/ck\//.test(href) ? '' : href, title: strip(a[2]), snip: p ? strip(p[1]) : '' }); if (out.length >= 5) break;
  }
  if (!out.length) throw new Error('bing empty'); return out;
}
export async function wiki(q) {
  for (const lang of ['ar', 'en']) {
    try {
      const s = await (await fetch('https://' + lang + '.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srsearch=' + encodeURIComponent(q), { headers: { 'user-agent': 'wabot/1.0' }, signal: T(10000) })).json();
      const t = s.query?.search?.[0]?.title; if (!t) continue;
      const e = await (await fetch('https://' + lang + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(t), { headers: { 'user-agent': 'wabot/1.0' }, signal: T(10000) })).json();
      if (e.extract) return { url: e.content_urls?.desktop?.page || '', title: e.title, text: e.extract };
    } catch {}
  }
  throw new Error('wiki none');
}
export async function news(q) {
  const u = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q || 'مصر') + '&hl=ar&gl=EG&ceid=EG:ar';
  const x = await (await fetch(u, { headers: { 'user-agent': UA }, signal: T(12000) })).text();
  const items = [...x.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>/g)].slice(0, 6).map(m => strip(m[1].replace(/<!\[CDATA\[|\]\]>/g, '')) + ' (' + m[2].slice(5, 16) + ')');
  if (!items.length) throw new Error('news none'); return items;
}
export async function weather(city) {
  const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=' + encodeURIComponent(city), { signal: T(10000) })).json();
  const p = g.results?.[0]; if (!p) throw new Error('city');
  const w = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + p.latitude + '&longitude=' + p.longitude + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2', { signal: T(10000) })).json();
  const c = w.current, d = w.daily; return p.name + ': دلوقتي ' + c.temperature_2m + '° (إحساس ' + c.apparent_temperature + '°) رطوبة ' + c.relative_humidity_2m + '% رياح ' + c.wind_speed_10m + ' كم/س. النهاردة ' + d.temperature_2m_min[0] + '-' + d.temperature_2m_max[0] + '° احتمال مطر ' + d.precipitation_probability_max[0] + '%، بكرة ' + d.temperature_2m_min[1] + '-' + d.temperature_2m_max[1] + '° مطر ' + d.precipitation_probability_max[1] + '%. (open-meteo.com)';
}
export async function rates(base = 'USD') {
  const j = await (await fetch('https://open.er-api.com/v6/latest/' + base, { signal: T(10000) })).json();
  if (j.result !== 'success') throw new Error('fx'); return j;
}
const CUR = { 'دولار': 'USD', 'الدولار': 'USD', 'usd': 'USD', 'يورو': 'EUR', 'اليورو': 'EUR', 'eur': 'EUR', 'جنيه': 'EGP', 'الجنيه': 'EGP', 'egp': 'EGP', 'ريال': 'SAR', 'الريال': 'SAR', 'سعودي': 'SAR', 'درهم': 'AED', 'الدرهم': 'AED', 'استرليني': 'GBP', 'الاسترليني': 'GBP', 'جنيه استرليني': 'GBP', 'دينار': 'KWD', 'الدينار': 'KWD' };
export async function fx(text) {
  const t = text.toLowerCase().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)); const hits = []; for (const k of Object.keys(CUR).sort((a, b) => b.length - a.length)) { let i = t.indexOf(k); while (i >= 0 && hits.some(h => i < h.e && i + k.length > h.i)) i = t.indexOf(k, i + 1); if (i >= 0) hits.push({ i, e: i + k.length, c: CUR[k] }); } const found = []; for (const h of hits.sort((a, b) => a.i - b.i)) if (!found.includes(h.c)) found.push(h.c);
  const amt = Number((t.match(/(\d+(?:\.\d+)?)/) || [])[1] || 1); const from = found[0] || 'USD'; const to = found[1] || (from === 'EGP' ? 'USD' : 'EGP');
  const j = await rates(from); const r = j.rates[to]; return amt + ' ' + from + ' = ' + (amt * r).toFixed(2) + ' ' + to + ' (سعر السوق العالمي مش سعر البنك، المصدر open.er-api.com)';
}
export async function search(q) {
  const out = []; try { const r = await ddg(q); for (const x of r.slice(0, 5)) out.push('- ' + x.title + ': ' + x.snip + (x.url ? ' (' + x.url + ')' : '')); const f = r.find(x => x.url); if (f) { try { const p = await fetchPage(f.url, 3000); out.push('نص صفحة ' + f.url + ': ' + p.text); } catch {} } } catch (e) { console.error('ddg fail', e.message); }
  try { const w = await wiki(q); out.push('ويكيبيديا (' + w.url + '): ' + w.text.slice(0, 900)); } catch {}
  if (!out.length) throw new Error('no results'); return out.join('\n');
}
