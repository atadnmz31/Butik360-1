import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiRequest } from '../server/handler.ts';

interface VercelNodeRequest extends IncomingMessage {
  body?: unknown;
}

async function readJsonBody(req: VercelNodeRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : undefined;
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return undefined;
  return JSON.parse(raw);
}

export default async function handler(
  req: VercelNodeRequest,
  res: ServerResponse
): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    headers[k] = Array.isArray(v) ? v[0] : v;
  }

  let body: unknown = undefined;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    try {
      body = await readJsonBody(req);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ error: 'Geçersiz JSON gövdesi.' }));
      return;
    }
  }

  const parsedUrl = new URL(req.url || '/api', 'http://localhost');
  const rewrittenPath = parsedUrl.searchParams.get('__butik360_path');
  const forwardParams = new URLSearchParams(parsedUrl.search);
  forwardParams.delete('__butik360_path');
  const qs = forwardParams.toString();
  const basePath = rewrittenPath
    ? `/api/${rewrittenPath.replace(/^\/+/, '')}`
    : parsedUrl.pathname;
  const pathname = qs ? `${basePath}?${qs}` : basePath;

  const forwardedProto = headers['x-forwarded-proto'];
  const isHttps =
    forwardedProto === 'https' ||
    Boolean(headers['x-vercel-id']) ||
    process.env.VERCEL === '1';

  const clientIp =
    headers['x-real-ip'] ||
    headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'vercel';

  try {
    const result = await handleApiRequest({
      method,
      pathname,
      headers,
      body,
      clientIp,
      isHttps,
    });

    res.statusCode = result.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    res.end(JSON.stringify(result.body));
  } catch {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'Sunucu hatası oluştu.' }));
  }
}
