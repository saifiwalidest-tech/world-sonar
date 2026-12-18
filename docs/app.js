const state = {
  data: null,
  activeLayers: new Set(['news', 'maritime', 'climate', 'markets', 'cyber']),
  viewMode: '2d',
  sonarEnabled: true,
  search: '',
  sonarAngle: 0,
  globeRotLon: 30,
  globeRotLat: 20,
  draggingGlobe: false,
  lastPointer: null,
};

const COLORS = {
  news: '#38bdf8',
  maritime: '#19e6b5',
  climate: '#fb7185',
  markets: '#facc15',
  cyber: '#c084fc',
};

let map2d = null;
let layerGroups = {};

function init2DMap() {
  if (typeof L === 'undefined') return;
  map2d = L.map('map-2d', {
    center: [26, 32],
    zoom: 3,
    minZoom: 2,
    worldCopyJump: true,
    zoomControl: true,
  });

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 18,
  }).addTo(map2d);

  for (const key of ['news', 'maritime', 'climate', 'markets']) {
    layerGroups[key] = L.layerGroup().addTo(map2d);
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function updateClock() {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  document.getElementById('utc-clock').textContent = `${hh}:${mm}:${ss} UTC`;
}

function focusCoords(lat, lon) {
  if (state.viewMode === '2d' && map2d) {
    map2d.flyTo([lat, lon], 5, { duration: 0.9 });
  } else {
    state.globeRotLon = lon;
    state.globeRotLat = lat;
  }
}

function renderMapMarkers() {
  if (!map2d || !state.data) return;
  for (const key of Object.keys(layerGroups)) {
    layerGroups[key].clearLayers();
    if (!state.activeLayers.has(key)) continue;
  }

  if (state.activeLayers.has('news')) {
    for (const item of state.data.news?.items || []) {
      const m = L.circleMarker([item.lat, item.lon], {
        radius: 5,
        color: COLORS.news,
        fillColor: COLORS.news,
        fillOpacity: 0.75,
        weight: 1.5,
      }).bindPopup(
        `<div dir="rtl"><strong>${escapeHtml(item.title)}</strong><br/><small>${escapeHtml(item.source)} • ${fmtTime(item.timestamp)} • مرصود</small></div>`
      );
      layerGroups.news.addLayer(m);
    }
  }

  if (state.activeLayers.has('maritime')) {
    for (const cp of state.data.maritime?.chokepoints || []) {
      const m = L.circleMarker([cp.lat, cp.lon], {
        radius: 7,
        color: COLORS.maritime,
        fillColor: COLORS.maritime,
        fillOpacity: 0.4,
        weight: 2,
      }).bindPopup(
        `<div dir="rtl"><strong>${escapeHtml(cp.name)}</strong> (${escapeHtml(cp.type)})<br/>الحالة: ${escapeHtml(cp.status)}</div>`
      );
      layerGroups.maritime.addLayer(m);
    }
    for (const fl of state.data.maritime?.flights || []) {
      const m = L.circleMarker([fl.lat, fl.lon], {
        radius: 3.5,
        color: '#a7f3d0',
        fillColor: '#a7f3d0',
        fillOpacity: 0.8,
        weight: 1,
      }).bindPopup(
        `<div dir="rtl">رحلة: <strong>${escapeHtml(fl.callsign)}</strong> (${escapeHtml(fl.country)})<br/>الارتفاع: ${fl.altitudeM}م • OpenSky</div>`
      );
      layerGroups.maritime.addLayer(m);
    }
  }

  if (state.activeLayers.has('climate')) {
    for (const q of state.data.quakes?.items || []) {
      const r = Math.max(4, Math.min(14, (q.mag || 2.5) * 2));
      const m = L.circleMarker([q.lat, q.lon], {
        radius: r,
        color: COLORS.climate,
        fillColor: COLORS.climate,
        fillOpacity: 0.45,
        weight: 1.5,
      }).bindPopup(
        `<div dir="rtl"><strong>${escapeHtml(q.title)}</strong><br/>العمق: ${q.depthKm} كم • ${fmtTime(q.timestamp)} • USGS</div>`
      );
      layerGroups.climate.addLayer(m);
    }
  }

  if (state.activeLayers.has('markets')) {
    for (const hub of state.data.markets?.hubs || []) {
      const m = L.circleMarker([hub.lat, hub.lon], {
        radius: 6,
        color: COLORS.markets,
        fillColor: COLORS.markets,
        fillOpacity: 0.5,
        weight: 2,
      }).bindPopup(`<div dir="rtl"><strong>${escapeHtml(hub.name)}</strong><br/>${escapeHtml(hub.region)}</div>`);
      layerGroups.markets.addLayer(m);
    }
  }
}

function getAllVisiblePoints() {
  if (!state.data) return [];
  const pts = [];
  if (state.activeLayers.has('news')) {
    for (const n of state.data.news?.items || []) pts.push({ lat: n.lat, lon: n.lon, color: COLORS.news, label: n.title });
  }
  if (state.activeLayers.has('maritime')) {
    for (const c of state.data.maritime?.chokepoints || []) pts.push({ lat: c.lat, lon: c.lon, color: COLORS.maritime, label: c.name });
  }
  if (state.activeLayers.has('climate')) {
    for (const q of state.data.quakes?.items || []) pts.push({ lat: q.lat, lon: q.lon, color: COLORS.climate, label: q.title });
  }
  if (state.activeLayers.has('markets')) {
    for (const h of state.data.markets?.hubs || []) pts.push({ lat: h.lat, lon: h.lon, color: COLORS.markets, label: h.name });
  }
  return pts;
}

function drawSonarOverlay() {
  const canvas = document.getElementById('sonar-overlay');
  const stage = canvas.parentElement;
  if (canvas.width !== stage.clientWidth || canvas.height !== stage.clientHeight) {
    canvas.width = stage.clientWidth;
    canvas.height = stage.clientHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!state.sonarEnabled) return;

  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const maxR = Math.min(cx, cy) * 0.88;

  ctx.save();
  ctx.strokeStyle = 'rgba(25, 230, 181, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 4; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, (maxR / 4) * i, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crosshair
  ctx.beginPath();
  ctx.moveTo(cx - maxR, cy);
  ctx.lineTo(cx + maxR, cy);
  ctx.moveTo(cx, cy - maxR);
  ctx.lineTo(cx, cy + maxR);
  ctx.stroke();

  // Rotating sonar sweep wedge
  state.sonarAngle = (state.sonarAngle + 0.018) % (Math.PI * 2);
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
  grad.addColorStop(0, 'rgba(25, 230, 181, 0.02)');
  grad.addColorStop(1, 'rgba(25, 230, 181, 0.18)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, maxR, state.sonarAngle - 0.35, state.sonarAngle);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(25, 230, 181, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(state.sonarAngle) * maxR, cy + Math.sin(state.sonarAngle) * maxR);
  ctx.stroke();
  ctx.restore();
}

function drawGlobe3D() {
  const canvas = document.getElementById('globe-3d');
  if (canvas.classList.contains('hidden')) return;
  const stage = canvas.parentElement;
  if (canvas.width !== stage.clientWidth || canvas.height !== stage.clientHeight) {
    canvas.width = stage.clientWidth;
    canvas.height = stage.clientHeight;
  }
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const R = Math.min(w, h) * 0.39;

  if (!state.draggingGlobe) {
    state.globeRotLon = (state.globeRotLon + 0.12) % 360;
  }

  // Sphere backdrop
  const sphereGrad = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
  sphereGrad.addColorStop(0, '#102235');
  sphereGrad.addColorStop(1, '#050b12');
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(25, 230, 181, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const rad = Math.PI / 180;
  const lam0 = state.globeRotLon * rad;
  const phi1 = state.globeRotLat * rad;

  const project = (lat, lon) => {
    const phi = lat * rad;
    const lam = lon * rad;
    const cosc = Math.sin(phi1) * Math.sin(phi) + Math.cos(phi1) * Math.cos(phi) * Math.cos(lam - lam0);
    if (cosc < 0) return null;
    const x = cx + R * Math.cos(phi) * Math.sin(lam - lam0);
    const y = cy - R * (Math.cos(phi1) * Math.sin(phi) - Math.sin(phi1) * Math.cos(phi) * Math.cos(lam - lam0));
    return { x, y };
  };

  // Graticule
  ctx.strokeStyle = 'rgba(139, 155, 176, 0.14)';
  ctx.lineWidth = 1;
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.beginPath();
    let started = false;
    for (let lon = -180; lon <= 180; lon += 6) {
      const p = project(lat, lon);
      if (p) {
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      } else started = false;
    }
    ctx.stroke();
  }
  for (let lon = -180; lon < 180; lon += 30) {
    ctx.beginPath();
    let started = false;
    for (let lat = -90; lat <= 90; lat += 6) {
      const p = project(lat, lon);
      if (p) {
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      } else started = false;
    }
    ctx.stroke();
  }

  // Points
  for (const pt of getAllVisiblePoints()) {
    const p = project(pt.lat, pt.lon);
    if (!p) continue;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function renderPanels() {
  if (!state.data) return;
  const { news, quakes, markets, cyber, maritime, weather, brief } = state.data;

  // Counts
  document.getElementById('cnt-news').textContent = news?.items?.length || 0;
  document.getElementById('cnt-maritime').textContent = (maritime?.chokepoints?.length || 0) + (maritime?.flights?.length || 0);
  document.getElementById('cnt-climate').textContent = quakes?.items?.length || 0;
  document.getElementById('cnt-markets').textContent = markets?.items?.length || 0;
  document.getElementById('cnt-cyber').textContent = cyber?.items?.length || 0;

  // Brief
  document.getElementById('brief-disclaimer').textContent = brief?.disclaimer || '';
  const briefList = document.getElementById('brief-list');
  briefList.innerHTML = (brief?.highlights || [])
    .map(
      (h) => `
      <div class="brief-card">
        <div class="brief-card-head">
          <span>${escapeHtml(h.title)}</span>
          <span class="badge ${h.epistemic === 'observed' ? 'observed' : 'estimate'}">
            ${h.epistemic === 'observed' ? 'مرصود' : 'تقدير تحليلي'}
          </span>
        </div>
        <p>${escapeHtml(h.detail)}</p>
      </div>`
    )
    .join('');

  // Feed (News + Quakes + Chokepoints)
  const combined = [];
  if (state.activeLayers.has('news')) {
    for (const n of news?.items || []) {
      combined.push({ ...n, badgeColor: COLORS.news, typeLabel: 'خبر' });
    }
  }
  if (state.activeLayers.has('climate')) {
    for (const q of quakes?.items || []) {
      combined.push({ ...q, badgeColor: COLORS.climate, typeLabel: 'زلزال' });
    }
  }
  if (state.activeLayers.has('maritime')) {
    for (const cp of maritime?.chokepoints || []) {
      combined.push({
        title: `${cp.name} — ${cp.status}`,
        source: cp.source,
        timestamp: maritime.updatedAt,
        lat: cp.lat,
        lon: cp.lon,
        region: cp.type,
        badgeColor: COLORS.maritime,
        typeLabel: 'ملاحة',
      });
    }
  }

  const qStr = state.search.trim().toLowerCase();
  const filtered = combined.filter(
    (item) =>
      !qStr ||
      (item.title || '').toLowerCase().includes(qStr) ||
      (item.source || '').toLowerCase().includes(qStr) ||
      (item.region || '').toLowerCase().includes(qStr)
  );

  const feedList = document.getElementById('feed-list');
  feedList.innerHTML = filtered
    .slice(0, 40)
    .map(
      (item) => `
      <article class="feed-item" data-lat="${item.lat}" data-lon="${item.lon}">
        <div class="feed-item-top">
          <span style="color:${item.badgeColor};font-weight:600">${escapeHtml(item.typeLabel)} • ${escapeHtml(item.source)}</span>
          <span class="badge observed">مرصود</span>
        </div>
        <h4>${escapeHtml(item.title)}</h4>
        <div class="feed-item-meta">
          <span>${escapeHtml(item.region || '')} (${Number(item.lat).toFixed(1)}, ${Number(item.lon).toFixed(1)})</span>
          <span>${fmtTime(item.timestamp)} ${item.url && item.url !== '#' ? `• <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener">المصدر</a>` : ''}</span>
        </div>
      </article>`
    )
    .join('');

  feedList.querySelectorAll('.feed-item').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.tagName === 'A') return;
      focusCoords(Number(el.dataset.lat), Number(el.dataset.lon));
    });
  });

  // Markets
  document.getElementById('markets-grid').innerHTML = (markets?.items || [])
    .map((m) => {
      const ch = m.change24h;
      const cls = ch == null ? '' : ch >= 0 ? 'up' : 'down';
      const chTxt = ch == null ? '' : ` <span class="${cls}">(${ch >= 0 ? '+' : ''}${ch}%)</span>`;
      return `
        <div class="metric-card">
          <div class="sym">${escapeHtml(m.symbol)} — ${escapeHtml(m.name)}</div>
          <div class="val">${Number(m.price).toLocaleString('en-US')}${chTxt}</div>
        </div>`;
    })
    .join('');

  // Weather
  document.getElementById('weather-grid').innerHTML = (weather?.items || [])
    .map(
      (w) => `
      <div class="metric-card">
        <div class="sym">${escapeHtml(w.name)}</div>
        <div class="val">${w.tempC ?? '—'}°C <span style="font-size:0.72rem;color:var(--muted)">رياح ${w.windKmh ?? '—'} كم/س</span></div>
      </div>`
    )
    .join('');

  // Cyber
  document.getElementById('cyber-list').innerHTML = (cyber?.items || [])
    .slice(0, 6)
    .map(
      (c) => `
      <div class="cyber-item">
        <strong style="color:var(--cyber)">${escapeHtml(c.id)}</strong> — ${escapeHtml(c.title)}
      </div>`
    )
    .join('');

  // Sources & Freshness
  const sources = [
    { name: 'الأخبار (Al Jazeera / BBC)', ts: news?.updatedAt },
    { name: 'الزلازل (USGS GeoJSON)', ts: quakes?.updatedAt },
    { name: 'الملاحة والطيران (OpenSky)', ts: maritime?.updatedAt },
    { name: 'الأسواق (CoinGecko / FX)', ts: markets?.updatedAt },
    { name: 'الأمن السيبراني (CISA KEV)', ts: cyber?.updatedAt },
  ];
  document.getElementById('last-sync').textContent = fmtTime(new Date().toISOString());
  document.getElementById('sources-list').innerHTML = sources
    .map(
      (s) => `
      <div class="source-row">
        <span>${escapeHtml(s.name)}</span>
        <span class="meta-time">${fmtTime(s.ts)}</span>
      </div>`
    )
    .join('');
}

async function fetchStaticFallback() {
  const safeJson = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    return r.json();
  };

  const [quakesRes, cgRes, fxRes, rssRes] = await Promise.allSettled([
    safeJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson'),
    safeJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,tether-gold&vs_currencies=usd&include_24hr_change=true'),
    safeJson('https://open.er-api.com/v6/latest/USD'),
    safeJson('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffeeds.bbci.co.uk%2Farabic%2Frss.xml'),
  ]);

  const quakes = quakesRes.status === 'fulfilled'
    ? (quakesRes.value.features || []).slice(0, 25).map((f) => ({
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
      }))
    : [];

  const marketItems = [];
  if (cgRes.status === 'fulfilled') {
    const cg = cgRes.value;
    if (cg.bitcoin) marketItems.push({ symbol: 'BTC/USD', name: 'بيتكوين', price: cg.bitcoin.usd, change24h: Number((cg.bitcoin.usd_24h_change || 0).toFixed(2)) });
    if (cg.ethereum) marketItems.push({ symbol: 'ETH/USD', name: 'إيثريوم', price: cg.ethereum.usd, change24h: Number((cg.ethereum.usd_24h_change || 0).toFixed(2)) });
    if (cg['tether-gold']) marketItems.push({ symbol: 'XAU/USD', name: 'الذهب (مرجعي)', price: cg['tether-gold'].usd, change24h: Number((cg['tether-gold'].usd_24h_change || 0).toFixed(2)) });
  }
  if (fxRes.status === 'fulfilled' && fxRes.value?.rates) {
    const r = fxRes.value.rates;
    marketItems.push({ symbol: 'USD/EUR', name: 'الدولار / يورو', price: Number(r.EUR.toFixed(4)), change24h: null });
    marketItems.push({ symbol: 'USD/SAR', name: 'الدولار / ريال', price: Number(r.SAR.toFixed(3)), change24h: null });
    marketItems.push({ symbol: 'USD/EGP', name: 'الدولار / جنيه', price: Number(r.EGP.toFixed(2)), change24h: null });
  }

  const newsItems = rssRes.status === 'fulfilled'
    ? (rssRes.value.items || []).slice(0, 20).map((it, idx) => ({
        id: `rss-${idx}`,
        title: it.title,
        url: it.link,
        source: 'BBC عربي',
        timestamp: it.pubDate,
        lat: 28 + ((idx * 17) % 25) - 10,
        lon: 32 + ((idx * 29) % 50) - 20,
        region: 'عالمي',
      }))
    : [];

  const chokepoints = [
    { id: 'cp-suez', name: 'قناة السويس', lat: 30.585, lon: 32.265, type: 'ممر بحري', status: 'مراقبة نشطة', source: 'نقاط المراقبة الملاحية' },
    { id: 'cp-hormuz', name: 'مضيق هرمز', lat: 26.566, lon: 56.25, type: 'ممر نفطي', status: 'حركة كثيفة', source: 'نقاط المراقبة الملاحية' },
    { id: 'cp-mandeb', name: 'باب المندب', lat: 12.583, lon: 43.333, type: 'ممر بحري', status: 'تنبيه ملاحي', source: 'نقاط المراقبة الملاحية' },
    { id: 'cp-malacca', name: 'مضيق ملقا', lat: 2.5, lon: 101.2, type: 'ممر تجاري', status: 'طبيعي', source: 'نقاط المراقبة الملاحية' },
  ];

  const now = new Date().toISOString();
  return {
    news: { updatedAt: now, items: newsItems },
    quakes: { updatedAt: now, items: quakes },
    markets: {
      updatedAt: now,
      items: marketItems,
      hubs: [
        { name: 'بورصة نيويورك', lat: 40.71, lon: -74.01, region: 'أمريكا الشمالية' },
        { name: 'بورصة لندن', lat: 51.51, lon: -0.09, region: 'أوروبا' },
        { name: 'مركز دبي المالي', lat: 25.21, lon: 55.28, region: 'الشرق الأوسط' },
      ],
    },
    cyber: { updatedAt: now, items: [{ id: 'CISA-INFO', title: 'تعمل لوحة الأمن السيبراني الكاملة عبر خادم Node المحلي (server.mjs)' }] },
    maritime: { updatedAt: now, chokepoints, flights: [] },
    weather: { updatedAt: now, items: [] },
    brief: {
      generatedAt: now,
      disclaimer: 'تقدير تحليلي آلي: وجود أحداث متعددة في نفس النطاق الجغرافي على الخريطة لا يثبت علاقة سببية بينها.',
      highlights: [
        { title: 'الوضع السحابي المباشر', detail: `تم رصد ${newsItems.length} خبراً و${quakes.length} هزة أرضية مباشرة من المصادر المفتوحة.`, epistemic: 'observed' },
      ],
    },
  };
}

async function loadData() {
  const btn = document.getElementById('btn-refresh');
  btn.textContent = 'جارٍ التحديث...';
  try {
    const res = await fetch('./api/all');
    if (!res.ok) throw new Error('API unavailable');
    state.data = await res.json();
  } catch {
    try {
      state.data = await fetchStaticFallback();
    } catch (err) {
      console.error('Failed to load data:', err);
    }
  } finally {
    renderMapMarkers();
    renderPanels();
    btn.textContent = 'تحديث الآن';
  }
}

function bindEvents() {
  document.querySelectorAll('.layer-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const layer = btn.dataset.layer;
      if (state.activeLayers.has(layer)) {
        state.activeLayers.delete(layer);
        btn.classList.remove('active');
      } else {
        state.activeLayers.add(layer);
        btn.classList.add('active');
      }
      renderMapMarkers();
      renderPanels();
    });
  });

  document.getElementById('btn-2d').addEventListener('click', () => {
    state.viewMode = '2d';
    document.getElementById('btn-2d').classList.add('active');
    document.getElementById('btn-3d').classList.remove('active');
    document.getElementById('map-2d').classList.remove('hidden');
    document.getElementById('globe-3d').classList.add('hidden');
    if (map2d) map2d.invalidateSize();
  });

  document.getElementById('btn-3d').addEventListener('click', () => {
    state.viewMode = '3d';
    document.getElementById('btn-3d').classList.add('active');
    document.getElementById('btn-2d').classList.remove('active');
    document.getElementById('map-2d').classList.add('hidden');
    document.getElementById('globe-3d').classList.remove('hidden');
  });

  document.getElementById('btn-sonar').addEventListener('click', (e) => {
    state.sonarEnabled = !state.sonarEnabled;
    e.currentTarget.classList.toggle('active', state.sonarEnabled);
  });

  document.getElementById('btn-refresh').addEventListener('click', loadData);
  document.getElementById('search-input').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderPanels();
  });

  const globe = document.getElementById('globe-3d');
  globe.addEventListener('pointerdown', (e) => {
    state.draggingGlobe = true;
    state.lastPointer = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('pointerup', () => { state.draggingGlobe = false; });
  window.addEventListener('pointermove', (e) => {
    if (!state.draggingGlobe || !state.lastPointer) return;
    const dx = e.clientX - state.lastPointer.x;
    const dy = e.clientY - state.lastPointer.y;
    state.globeRotLon -= dx * 0.4;
    state.globeRotLat = Math.max(-75, Math.min(75, state.globeRotLat + dy * 0.4));
    state.lastPointer = { x: e.clientX, y: e.clientY };
  });
}

function animate() {
  drawSonarOverlay();
  drawGlobe3D();
  requestAnimationFrame(animate);
}

init2DMap();
bindEvents();
updateClock();
setInterval(updateClock, 1000);
loadData();
setInterval(loadData, 120_000);
requestAnimationFrame(animate);
