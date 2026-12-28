/**
 * Everything on tx360.thermoxsolutions.in that is not simply a file.
 *
 * A file is answered before this runs. What is left is a folder named
 * without its page, the Android app, and an address that does not exist.
 */
const APK = 'https://github.com/thermoxsolutions/billops360-web/releases/latest/download/TX360.apk';
const PAGES = { '/': '/index.html', '/app': '/app.html', '/demo/': '/demo/index.html' };

const go = (to, status) => new Response(null, { status, headers: { Location: to } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Not here', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    if (PAGES[path]) return env.ASSETS.fetch(new Request(new URL(PAGES[path], url), request));
    if (path === '/demo') return go('/demo/' + url.search, 301);

    /* An address copied from before, with the old folder in it. */
    if (path === '/billops360-web' || path.startsWith('/billops360-web/')) {
      return go((path.slice('/billops360-web'.length) || '/') + url.search, 301);
    }

    if (path === '/TX360.apk') {
      const file = await fetch(APK, { redirect: 'follow' });
      if (!file.ok) return new Response('The app cannot be fetched just now. Please try again.', { status: 502 });
      const headers = new Headers({
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="TX360.apk"',
        'Cache-Control': 'no-cache'
      });
      const size = file.headers.get('content-length');
      if (size) headers.set('Content-Length', size);
      return new Response(request.method === 'HEAD' ? null : file.body, { headers });
    }

    /* Somebody who mistyped an address wants the app; a missing script
       has to be reported missing, not answered with a page. */
    if ((request.headers.get('accept') || '').includes('text/html')) return go('/', 302);
    return new Response('Not found', { status: 404 });
  }
};
