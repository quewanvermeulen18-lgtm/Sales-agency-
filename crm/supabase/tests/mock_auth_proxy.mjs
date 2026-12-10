import http from 'node:http';
import crypto from 'node:crypto';
const SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';
const USERS = {
  'quewan@example.test': '00000000-0000-0000-0000-00000000000a',
  'founder@northstar.test': '00000000-0000-0000-0000-00000000000b',
  'founder@brightclick.test': '00000000-0000-0000-0000-00000000000c',
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub, email) {
  const h = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  const s = crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${s}`;
}
const user = (email) => ({ id: USERS[email], email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let body = ''; for await (const c of req) body += c;
  if (req.url.startsWith('/auth/v1/token')) {
    const { email, password } = JSON.parse(body || '{}');
    if (!USERS[email] || password !== 'password') { res.writeHead(400, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', code: 'invalid_credentials' })); }
    res.writeHead(200, { ...cors, 'content-type': 'application/json' });
    return res.end(JSON.stringify({ access_token: jwt(USERS[email], email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: user(email) }));
  }
  if (req.url.startsWith('/auth/v1/')) { res.writeHead(204, cors); return res.end(); }
  if (req.url.startsWith('/rest/v1/')) {
    const headers = { ...req.headers }; delete headers.host; delete headers['content-length'];
    const r = await fetch('http://localhost:3000' + req.url.slice('/rest/v1'.length), { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
    const h = { ...cors }; r.headers.forEach((v, k) => { if (!['content-encoding', 'transfer-encoding', 'content-length'].includes(k)) h[k] = v; });
    res.writeHead(r.status, h); return res.end(Buffer.from(await r.arrayBuffer()));
  }
  res.writeHead(404, cors); res.end();
}).listen(54321, () => console.log('mock on 54321'));
