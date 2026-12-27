export interface Env {
  BACKEND_ORIGIN?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
]);

export async function onRequest(context: PagesContext): Promise<Response> {
  const origin = context.env.BACKEND_ORIGIN?.trim().replace(/\/+$/, '');
  if (!origin) {
    return new Response(
      JSON.stringify({
        type: '/problems/proxy-misconfigured',
        title: 'Bad Gateway',
        status: 502,
        detail: 'BACKEND_ORIGIN is not configured on this deployment.',
      }),
      { status: 502, headers: { 'content-type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const incomingUrl = new URL(context.request.url);
  const targetUrl = `${origin}${incomingUrl.pathname}${incomingUrl.search}`;

  const forwardHeaders = new Headers();
  context.request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      forwardHeaders.set(key, value);
    }
  });
  forwardHeaders.set('x-forwarded-host', incomingUrl.host);
  forwardHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

  const method = context.request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  const upstream = await fetch(targetUrl, {
    method,
    headers: forwardHeaders,
    body: hasBody ? context.request.body : undefined,
    redirect: 'manual',
  });

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete('content-encoding');
  responseHeaders.delete('content-length');

  // Stream body directly so SSE (/api/v1/stream) passes through unbuffered.
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
