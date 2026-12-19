import { timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { loadEnvFile } from 'node:process';
import { words } from '../src/words.ts';

function wordListHandler(password) {
  const expected = Buffer.from(password);
  const descriptions = words
    .map(({ term, definition }) => ({ term, definition }))
    .sort((first, second) => first.term.localeCompare(second.term, 'fr'));

  return async (request, response) => {
    if (request.url?.split('?')[0] !== '/api/admin/words') {
      response.writeHead(404).end();
      return;
    }

    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      response.writeHead(405).end();
      return;
    }
    if (expected.length === 0) {
      response.writeHead(503).end();
      return;
    }

    try {
      let body = '';
      request.setEncoding('utf8');
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 1024) {
          response.writeHead(413).end();
          return;
        }
      }
      const input = JSON.parse(body);
      const received = typeof input?.password === 'string' ? Buffer.from(input.password) : Buffer.alloc(0);
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
        response.writeHead(401).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(descriptions));
    } catch {
      response.writeHead(400).end();
    }
  };
}

const envFile = new URL('../.env.local', import.meta.url);
if (existsSync(envFile)) loadEnvFile(envFile);

// The Angular CLI dev server exposes the API through its same-origin proxy.
const adminServer = createServer(wordListHandler(process.env.QUIZ_ADMIN_PASSWORD ?? ''));
adminServer.listen(0, '127.0.0.1');
await once(adminServer, 'listening');
adminServer.unref();

export default {
  '/api/admin/words': { target: `http://127.0.0.1:${adminServer.address().port}` },
};
