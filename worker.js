// SpeakUp live-voice proxy.
//
// The browser talks to this Worker over a WebSocket; the Worker adds the
// Sophon API key on the way out, so the key never reaches the public page.
//
//   wss://speakup-live.<account>.workers.dev/realtime?model=sophon-realtime-flash
//
// Secret: SOPHON_KEY (Cloudflare dashboard > Worker > Settings > Variables).

const UPSTREAM = 'https://api.adventists.ai/sophon/v1/realtime';
const ALLOWED_ORIGINS = [
  'https://sweilem716-jpg.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];
const MODEL_RE = /^sophon-realtime-[a-z0-9-]{1,32}$/;

function corsHeaders(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (url.pathname === '/' || url.pathname === '') {
      return new Response('SpeakUp live proxy. Connect to /realtime over a WebSocket.\n', {
        status: 200,
        headers: { ...cors, 'content-type': 'text/plain; charset=utf-8' },
      });
    }

    if (url.pathname !== '/realtime') return new Response('not found\n', { status: 404, headers: cors });

    if (!ALLOWED_ORIGINS.includes(origin)) return new Response('origin not allowed\n', { status: 403, headers: cors });

    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return new Response('expected a WebSocket upgrade\n', { status: 426, headers: cors });
    }

    const model = url.searchParams.get('model') || 'sophon-realtime-flash';
    if (!MODEL_RE.test(model)) return new Response('bad model\n', { status: 400, headers: cors });

    if (!env.SOPHON_KEY) return new Response('proxy has no key configured\n', { status: 500, headers: cors });

    let upstreamResp;
    try {
      upstreamResp = await fetch(`${UPSTREAM}?model=${encodeURIComponent(model)}`, {
        headers: {
          Upgrade: 'websocket',
          Authorization: `Bearer ${env.SOPHON_KEY}`,
        },
      });
    } catch (e) {
      return new Response('upstream unreachable\n', { status: 502, headers: cors });
    }

    if (upstreamResp.status !== 101 || !upstreamResp.webSocket) {
      const why = upstreamResp.status === 402
        ? 'trial credit exhausted'
        : `upstream status ${upstreamResp.status}`;
      return new Response(`upstream refused: ${why}\n`, { status: 502, headers: cors });
    }

    const upstream = upstreamResp.webSocket;
    upstream.accept();

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    server.addEventListener('message', (ev) => {
      try { upstream.send(ev.data); } catch (e) { /* upstream gone */ }
    });
    server.addEventListener('close', (ev) => {
      try { upstream.close(ev.code, ev.reason); } catch (e) {}
    });
    server.addEventListener('error', () => {
      try { upstream.close(1011, 'client error'); } catch (e) {}
    });
    upstream.addEventListener('message', (ev) => {
      try { server.send(ev.data); } catch (e) { /* client gone */ }
    });
    upstream.addEventListener('close', (ev) => {
      try { server.close(ev.code, ev.reason); } catch (e) {}
    });
    upstream.addEventListener('error', () => {
      try { server.close(1011, 'upstream error'); } catch (e) {}
    });

    return new Response(null, { status: 101, webSocket: client });
  },
};
