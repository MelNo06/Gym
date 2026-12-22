// Offline support. Bump VERSION (and APP_VERSION in js/store.js) with every change,
// otherwise installed copies keep serving the old files.
const VERSION = '1.7.0';
const CACHE = 'gym-' + VERSION;
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/util.js', 'js/fit.js', 'js/colors.js', 'js/store.js', 'js/library.js', 'js/stats.js', 'js/charts.js', 'js/ui.js', 'js/swipe.js', 'js/demo.js',
  'js/views/common.js', 'js/views/editor.js', 'js/views/picker.js', 'js/views/exercise.js',
  'js/views/history.js', 'js/views/workout.js', 'js/views/progress.js', 'js/views/me.js',
  'fonts/barlow-condensed-500.woff2', 'fonts/barlow-condensed-600.woff2', 'fonts/barlow-condensed-700.woff2',
  'icons/nm-180.png', 'icons/nm-192.png', 'icons/nm-512.png',
  'splash/nm-hevc.mp4', 'splash/nm.webp',
];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE)
    .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('gym-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const range = e.request.headers.get('range');
  e.respondWith(caches.match(e.request, { ignoreSearch: true })
    .then(hit => (!hit ? fetch(e.request) : range ? partOf(hit, range) : hit)));
});

/** Safari asks for films in pieces and refuses a full answer, so cut the piece out of the cached file. */
async function partOf(res, range) {
  const buf = await res.arrayBuffer(), m = /bytes=(\d*)-(\d*)/.exec(range) || [], size = buf.byteLength;
  const from = m[1] ? +m[1] : m[2] ? Math.max(0, size - m[2]) : 0, to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (from >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(from, to + 1), { status: 206, headers: {
    'Content-Type': res.headers.get('Content-Type') || 'video/mp4', 'Content-Length': String(to - from + 1),
    'Content-Range': `bytes ${from}-${to}/${size}`, 'Accept-Ranges': 'bytes' } });
}
