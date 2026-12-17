import { handleApiRequest } from '../../server/handler.ts';

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const headers: Record<string, string | undefined> = {};
  req.headers.forEach((value, key) => {
    headers[key] = value;
  });

  let body: unknown = undefined;
  const method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    try {
      const text = await req.text();
      if (text) {
        body = JSON.parse(text);
      }
    } catch {
      return new Response(JSON.stringify({ error: 'Geçersiz JSON gövdesi.' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }
  }

  const clientIp =
    headers['x-nf-client-connection-ip'] ||
    headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    'netlify';

  const result = await handleApiRequest({
    method,
    pathname: `${url.pathname}${url.search}`,
    headers,
    body,
    clientIp,
    isHttps: url.protocol === 'https:' || headers['x-forwarded-proto'] === 'https',
  });

  const responseHeaders = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      responseHeaders.set(k, v);
    }
  }

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: responseHeaders,
  });
}
