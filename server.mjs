import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'docs');
const PORT = Number(process.env.PORT || 3456);

const cache = new Map();

function getCached(key, ttlMs, fetcher) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) return Promise.resolve(hit.data);
  return fetcher()
    .then((data) => {
      cache.set(key, { ts: Date.now(), data });
      return data;
    })
    .catch((err) => {
      if (hit) return hit.data;
      throw err;
    });
}

async function fetchJson(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'WorldSonar/1.0 (+https://github.com/world-sonar)' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function fetchText(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'WorldSonar/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

const REGION_COORDS = [
  { kw: /gaza|israel|palestine|غزة|فلسطين|إسرائيل|القدس/i, lat: 31.5, lon: 34.47, region: 'الشرق الأوسط' },
  { kw: /lebanon|beirut|لبنان|بيروت/i, lat: 33.89, lon: 35.5, region: 'الشرق الأوسط' },
  { kw: /syria|damascus|سوريا|دمشق/i, lat: 33.51, lon: 36.29, region: 'الشرق الأوسط' },
  { kw: /yemen|red sea|houthi|اليمن|البحر الأحمر|باب المندب/i, lat: 13.5, lon: 43.2, region: 'الملاحة والشرق الأوسط' },
  { kw: /suez|egypt|cairo|السويس|مصر|القاهرة/i, lat: 30.04, lon: 32.55, region: 'الشرق الأوسط' },
  { kw: /iran|tehran|hormuz|إيران|طهران|هرمز/i, lat: 26.56, lon: 56.25, region: 'الشرق الأوسط' },
  { kw: /ukraine|kyiv|أوكرانيا|كييف/i, lat: 50.45, lon: 30.52, region: 'أوروبا الشرقية' },
  { kw: /russia|moscow|روسيا|موسكو/i, lat: 55.75, lon: 37.62, region: 'أوروبا وآسيا' },
  { kw: /china|beijing|taiwan|الصين|بكين|تايوان/i, lat: 25.03, lon: 121.56, region: 'شرق آسيا' },
  { kw: /usa|washington|trump|america|أمريكا|واشنطن/i, lat: 38.9, lon: -77.03, region: 'أمريكا الشمالية' },
  { kw: /europe|eu|brussels|paris|london|أوروبا|باريس|لندن|بروكسل/i, lat: 50.85, lon: 4.35, region: 'أوروبا' },
  { kw: /sudan|khartoum|السودان|الخرطوم/i, lat: 15.5, lon: 32.56, region: 'أفريقيا' },
  { kw: /india|pakistan|الهند|باكستان/i, lat: 28.61, lon: 77.21, region: 'جنوب آسيا' },
  { kw: /japan|tokyo|korea|اليابان|طوكيو|كوريا/i, lat: 35.68, lon: 139.69, region: 'شرق آسيا' },
  { kw: /oil|energy|opec|نفط|طاقة|أوبك/i, lat: 24.71, lon: 46.67, region: 'الطاقة والأسواق' },
  { kw: /cyber|hack|ai|tech|سيبراني|ذكاء اصطناعي/i, lat: 37.39, lon: -122.08, region: 'التقنية والأمن السيبراني' },
];

function inferCoords(text) {
  for (const r of REGION_COORDS) {
    if (r.kw.test(text)) {
      return {
        lat: r.lat + (Math.random() - 0.5) * 1.4,
        lon: r.lon + (Math.random() - 0.5) * 1.4,
        region: r.region,
      };
    }
  }
  return { lat: 25 + (Math.random() - 0.5) * 35, lon: 15 + (Math.random() - 0.5) * 70, region: 'عالمي' };
}

function parseRssItems(xml, sourceName, lang = 'ar') {
  const items = [];
  const itemRegex = /<item[\s>]([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRegex.exec(xml)) !== null && items.length < 15) {
    const block = m[1];
    const getTag = (tag) => {
      const r = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i');
      const hit = r.exec(block);
      return hit ? hit[1].replace(/<[^>]+>/g, '').trim() : '';
    };
    const title = getTag('title');
    const link = getTag('link');
    const pubDate = getTag('pubDate') || new Date().toISOString();
    const desc = getTag('description').slice(0, 200);
    if (!title) continue;
    const geo = inferCoords(`${title} ${desc}`);
    items.push({
      id: `${sourceName}-${Buffer.from(title).toString('base64').slice(0, 12)}`,
      title,
      summary: desc,
      url: link,
      source: sourceName,
      lang,
      timestamp: new Date(pubDate).toISOString(),
      lat: Number(geo.lat.toFixed(3)),
      lon: Number(geo.lon.toFixed(3)),
      region: geo.region,
      layer: 'news',
      epistemic: 'observed',
    });
  }
  return items;
}

async function getNews() {
  return getCached('news', 180_000, async () => {
    const feeds = [
      { url: 'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9', name: 'الجزيرة', lang: 'ar' },
      { url: 'https://feeds.bbci.co.uk/arabic/rss.xml', name: 'BBC عربي', lang: 'ar' },
      { url: 'https://feeds.bbci.co.uk/news/world/rss.xml', name: 'BBC World', lang: 'en' },
    ];
    const results = await Promise.allSettled(
      feeds.map(async (f) => {
        const xml = await fetchText(f.url, 7000);
        return parseRssItems(xml, f.name, f.lang);
      })
    );
    let merged = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    merged.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    if (merged.length === 0) {
      merged = [
        {
          id: 'fallback-news-1',
          title: 'تعذر الوصول لمصادر RSS الخارجية — وضع العرض المحلي نشط',
          summary: 'تحقق من اتصال الشبكة لتحديث الأخبار العالمية مباشرة من المصادر المفتوحة.',
          url: '#',
          source: 'النظام المحلي',
          lang: 'ar',
          timestamp: new Date().toISOString(),
          lat: 30.04,
          lon: 31.23,
          region: 'عالمي',
          layer: 'news',
          epistemic: 'observed',
        },
      ];
    }
    return {
      updatedAt: new Date().toISOString(),
      provider: 'Al Jazeera / BBC RSS',
      count: merged.length,
      items: merged.slice(0, 36),
    };
  });
}

async function getQuakes() {
  return getCached('quakes', 180_000, async () => {
    const data = await fetchJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson');
    const items = (data.features || []).slice(0, 30).map((f) => ({
      id: f.id,
      title: `زلزال بقوة ${f.properties.mag?.toFixed(1) ?? '?'} — ${f.properties.place}`,
      mag: f.properties.mag,
      place: f.properties.place,
      depthKm: f.geometry?.coordinates?.[2] ?? 0,
      lon: f.geometry?.coordinates?.[0] ?? 0,
      lat: f.geometry?.coordinates?.[1] ?? 0,
      timestamp: new Date(f.properties.time).toISOString(),
      url: f.properties.url,
      source: 'USGS Earthquake Hazards',
      layer: 'climate',
      epistemic: 'observed',
    }));
    return { updatedAt: new Date().toISOString(), provider: 'USGS GeoJSON', count: items.length, items };
  });
}

async function getMarkets() {
  return getCached('markets', 120_000, async () => {
    const items = [];
    try {
      const cg = await fetchJson(
        'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,tether-gold&vs_currencies=usd&include_24hr_change=true'
      );
      if (cg.bitcoin) {
        items.push({
          symbol: 'BTC/USD',
          name: 'بيتكوين',
          price: cg.bitcoin.usd,
          change24h: Number((cg.bitcoin.usd_24h_change || 0).toFixed(2)),
          source: 'CoinGecko',
        });
      }
      if (cg.ethereum) {
        items.push({
          symbol: 'ETH/USD',
          name: 'إيثريوم',
          price: cg.ethereum.usd,
          change24h: Number((cg.ethereum.usd_24h_change || 0).toFixed(2)),
          source: 'CoinGecko',
        });
      }
      if (cg['tether-gold']) {
        items.push({
          symbol: 'XAU/USD',
          name: 'الذهب (مرجعي)',
          price: cg['tether-gold'].usd,
          change24h: Number((cg['tether-gold'].usd_24h_change || 0).toFixed(2)),
          source: 'CoinGecko',
        });
      }
    } catch {}
    try {
      const fx = await fetchJson('https://open.er-api.com/v6/latest/USD');
      if (fx?.rates) {
        items.push({ symbol: 'USD/EUR', name: 'الدولار / يورو', price: Number(fx.rates.EUR.toFixed(4)), change24h: null, source: 'ExchangeRate-API' });
        items.push({ symbol: 'USD/SAR', name: 'الدولار / ريال', price: Number(fx.rates.SAR.toFixed(3)), change24h: null, source: 'ExchangeRate-API' });
        items.push({ symbol: 'USD/EGP', name: 'الدولار / جنيه', price: Number(fx.rates.EGP.toFixed(2)), change24h: null, source: 'ExchangeRate-API' });
      }
    } catch {}

    const hubs = [
      { name: 'بورصة نيويورك', lat: 40.71, lon: -74.01, region: 'أمريكا الشمالية' },
      { name: 'بورصة لندن', lat: 51.51, lon: -0.09, region: 'أوروبا' },
      { name: 'بورصة طوكيو', lat: 35.68, lon: 139.77, region: 'آسيا' },
      { name: 'مركز دبي المالي', lat: 25.21, lon: 55.28, region: 'الشرق الأوسط' },
    ];
    return { updatedAt: new Date().toISOString(), provider: 'CoinGecko + ExchangeRate-API', items, hubs };
  });
}

async function getCyber() {
  return getCached('cyber', 600_000, async () => {
    const data = await fetchJson('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json');
    const vulns = (data.vulnerabilities || []).slice(-12).reverse().map((v) => ({
      id: v.cveID,
      title: `${v.cveID}: ${v.vendorProject} ${v.product}`,
      summary: v.shortDescription,
      timestamp: v.dateAdded,
      dueDate: v.dueDate,
      source: 'CISA KEV Catalog',
      layer: 'cyber',
      epistemic: 'observed',
    }));
    return {
      updatedAt: new Date().toISOString(),
      catalogVersion: data.catalogVersion,
      provider: 'CISA KEV',
      items: vulns,
    };
  });
}

async function getMaritimeAndAviation() {
  return getCached('maritime', 120_000, async () => {
    const chokepoints = [
      { id: 'cp-suez', name: 'قناة السويس', lat: 30.585, lon: 32.265, type: 'ممر بحري', status: 'مراقبة نشطة', source: 'نقاط المراقبة الملاحية' },
      { id: 'cp-hormuz', name: 'مضيق هرمز', lat: 26.566, lon: 56.25, type: 'ممر نفطي', status: 'حركة كثيفة', source: 'نقاط المراقبة الملاحية' },
      { id: 'cp-mandeb', name: 'باب المندب', lat: 12.583, lon: 43.333, type: 'ممر بحري', status: 'تنبيه ملاحي', source: 'نقاط المراقبة الملاحية' },
      { id: 'cp-malacca', name: 'مضيق ملقا', lat: 2.5, lon: 101.2, type: 'ممر تجاري', status: 'طبيعي', source: 'نقاط المراقبة الملاحية' },
      { id: 'cp-panama', name: 'قناة بنما', lat: 9.08, lon: -79.68, type: 'ممر بحري', status: 'طبيعي', source: 'نقاط المراقبة الملاحية' },
      { id: 'cp-gibraltar', name: 'مضيق جبل طارق', lat: 35.96, lon: -5.5, type: 'ممر بحري', status: 'طبيعي', source: 'نقاط المراقبة الملاحية' },
    ];
    let flights = [];
    try {
      const sky = await fetchJson('https://opensky-network.org/api/states/all?lamin=12&lomin=25&lamax=45&lomax=60', 6000);
      flights = (sky.states || [])
        .filter((s) => s[5] != null && s[6] != null)
        .slice(0, 25)
        .map((s) => ({
          id: s[0],
          callsign: (s[1] || 'N/A').trim(),
          country: s[2],
          lon: s[5],
          lat: s[6],
          altitudeM: Math.round(s[7] || 0),
          velocityMs: Math.round(s[9] || 0),
          source: 'OpenSky Network',
          epistemic: 'observed',
        }));
    } catch {
      flights = [];
    }
    return {
      updatedAt: new Date().toISOString(),
      provider: flights.length ? 'OpenSky Network + Chokepoints' : 'Chokepoints Registry',
      chokepoints,
      flights,
    };
  });
}

async function getWeatherHubs() {
  return getCached('weather', 600_000, async () => {
    const cities = [
      { name: 'القاهرة', lat: 30.04, lon: 31.23 },
      { name: 'الرياض', lat: 24.71, lon: 46.67 },
      { name: 'لندن', lat: 51.51, lon: -0.13 },
      { name: 'نيويورك', lat: 40.71, lon: -74.01 },
      { name: 'طوكيو', lat: 35.68, lon: 139.69 },
    ];
    const results = await Promise.allSettled(
      cities.map(async (c) => {
        const w = await fetchJson(
          `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,wind_speed_10m,weather_code`
        );
        return {
          ...c,
          tempC: w.current?.temperature_2m,
          windKmh: w.current?.wind_speed_10m,
          source: 'Open-Meteo',
          epistemic: 'observed',
        };
      })
    );
    return {
      updatedAt: new Date().toISOString(),
      provider: 'Open-Meteo',
      items: results.filter((r) => r.status === 'fulfilled').map((r) => r.value),
    };
  });
}

async function getBrief() {
  const [news, quakes, maritime, cyber] = await Promise.all([
    getNews().catch(() => ({ items: [] })),
    getQuakes().catch(() => ({ items: [] })),
    getMaritimeAndAviation().catch(() => ({ chokepoints: [], flights: [] })),
    getCyber().catch(() => ({ items: [] })),
  ]);

  const regionCounts = {};
  for (const n of news.items || []) {
    regionCounts[n.region] = (regionCounts[n.region] || 0) + 1;
  }
  const topRegions = Object.entries(regionCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const maxQuake = (quakes.items || []).reduce((m, q) => (!m || (q.mag || 0) > (m.mag || 0) ? q : m), null);

  return {
    generatedAt: new Date().toISOString(),
    epistemic: 'analytical_estimate',
    disclaimer:
      'تقدير تحليلي آلي: وجود أحداث متعددة في نفس النطاق الجغرافي على الخريطة لا يثبت علاقة سببية بينها. راجع المصدر الأصلي والتوقيت قبل البناء على أي استنتاج.',
    highlights: [
      {
        title: 'تركيز الإشارات الإخبارية',
        detail: topRegions.length
          ? `أعلى كثافة أخبار مرصودة حالياً في: ${topRegions.map(([r, c]) => `${r} (${c})`).join('، ')}.`
          : 'لا توجد إشارات كافية حالياً.',
        epistemic: 'analytical_estimate',
      },
      {
        title: 'الرصد الزلزالي الأعلى (24 ساعة)',
        detail: maxQuake
          ? `أقوى هزة مرصودة بقوة ${maxQuake.mag} في ${maxQuake.place} (المصدر: USGS).`
          : 'لم تُرصد هزات فوق 2.5 درجة.',
        epistemic: 'observed',
      },
      {
        title: 'الملاحة والطيران والأمن السيبراني',
        detail: `تتم مراقبة ${maritime.chokepoints?.length || 0} ممرات ملاحية، و${maritime.flights?.length || 0} رحلة جوية مرصودة، و${cyber.items?.length || 0} ثغرة حرجة حديثة في سجل CISA.`,
        epistemic: 'observed',
      },
    ],
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = http.createServer(async (req, res) => {
  const urlPath = new URL(req.url, `http://localhost:${PORT}`).pathname;

  if (urlPath.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      let payload;
      if (urlPath === '/api/news') payload = await getNews();
      else if (urlPath === '/api/quakes') payload = await getQuakes();
      else if (urlPath === '/api/markets') payload = await getMarkets();
      else if (urlPath === '/api/cyber') payload = await getCyber();
      else if (urlPath === '/api/maritime') payload = await getMaritimeAndAviation();
      else if (urlPath === '/api/weather') payload = await getWeatherHubs();
      else if (urlPath === '/api/brief') payload = await getBrief();
      else if (urlPath === '/api/all') {
        const [news, quakes, markets, cyber, maritime, weather, brief] = await Promise.all([
          getNews(),
          getQuakes(),
          getMarkets(),
          getCyber(),
          getMaritimeAndAviation(),
          getWeatherHubs(),
          getBrief(),
        ]);
        payload = { news, quakes, markets, cyber, maritime, weather, brief };
      } else {
        res.statusCode = 404;
        payload = { error: 'Not found' };
      }
      res.end(JSON.stringify(payload));
    } catch (err) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  let filePath = path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.statusCode = 404;
      return res.end('Not found');
    }
    const ext = path.extname(filePath);
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`World Sonar listening on http://localhost:${PORT}`);
});
