'use strict';

/*
 End-to-end tests: run the example CGI scripts and the cgi-node handler the way
 Apache does (CGI environment variables + stdin) and check the raw CGI output.
   npm test
*/

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXAMPLE = path.join(ROOT, 'example');
const DOC_ROOT = path.join(EXAMPLE, 'html');
const HANDLER = path.join(ROOT, 'cgi-node.js');

// Make `require('cgi-node')` resolvable from the example scripts, like a global install.
const modDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgi-node-test-'));
fs.symlinkSync(ROOT, path.join(modDir, 'cgi-node'), 'dir');
const NODE_PATH = [modDir, path.join(ROOT, 'node_modules')].join(path.delimiter);

function cgi(script, opts) {
  opts = opts || {};
  const [pathPart, query = ''] = (opts.url || '/').split('?');
  const body = opts.body === undefined ? Buffer.alloc(0) : Buffer.from(opts.body);
  const env = Object.assign(
    {
      PATH: process.env.PATH,
      NODE_PATH,
      GATEWAY_INTERFACE: 'CGI/1.1',
      SERVER_PROTOCOL: 'HTTP/1.1',
      SERVER_NAME: 'localhost',
      REQUEST_SCHEME: 'http',
      HTTP_HOST: 'localhost',
      REMOTE_ADDR: '::1',
      DOCUMENT_ROOT: DOC_ROOT,
      REQUEST_METHOD: opts.method || 'GET',
      REQUEST_URI: opts.url || '/',
      SCRIPT_NAME: pathPart,
      QUERY_STRING: query,
      CONTENT_LENGTH: String(body.length),
      BABEL_CACHE_PATH: path.join(modDir, 'babel-cache.json'),
    },
    opts.contentType ? { CONTENT_TYPE: opts.contentType } : {},
    opts.env || {}
  );
  const res = spawnSync(process.execPath, [script], { env, input: body, cwd: path.dirname(script) });
  const out = res.stdout.toString('utf8');
  const sep = out.indexOf('\r\n\r\n');
  assert.ok(sep !== -1, `no header block in output of ${script}:\n${out}\n${res.stderr}`);
  const headers = {};
  out.slice(0, sep).split('\r\n').forEach((line) => {
    const i = line.indexOf(':');
    headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  });
  return { status: parseInt(headers.status || '200', 10), headers, body: out.slice(sep + 4), stderr: res.stderr.toString() };
}

function view(file, url, extra) {
  return cgi(HANDLER, Object.assign({ url, env: { PATH_TRANSLATED: path.join(DOC_ROOT, file), PATH_INFO: '/' + file } }, extra));
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('handler renders .ejs view with includes and query locals', () => {
  const r = view('views/about.ejs', '/views/about.ejs?title=T1&body=Hi+there');
  assert.strictEqual(r.status, 200, r.body + r.stderr);
  assert.match(r.headers['content-type'], /text\/html/);
  assert.match(r.body, /<title>T1<\/title>/);
  assert.match(r.body, /<h1>Hi there<\/h1>/);
  assert.match(r.body, /<nav>/, 'partial include rendered');
  assert.match(r.body, /Client IP: 127\.0\.0\.1/);
});

test('handler renders .jsx view', () => {
  const r = view('views/hello.jsx', '/views/hello.jsx?name=JSX');
  assert.strictEqual(r.status, 200, r.body + r.stderr);
  assert.match(r.body, /^<!DOCTYPE html><html lang="en">/);
  assert.match(r.body, /<h1>Hello, <!-- -->JSX<!-- -->!<\/h1>|<h1>Hello, JSX!<\/h1>/);
});

test('handler renders .tsx view with async getProps', () => {
  const r = view('views/dashboard.tsx', '/views/dashboard.tsx?user=TSX&items=a,b');
  assert.strictEqual(r.status, 200, r.body + r.stderr);
  assert.match(r.body, /Dashboard for <!-- -->TSX|Dashboard for TSX/);
  assert.match(r.body, /<li>a<\/li><li>b<\/li>/);
});

test('handler POST form fields reach the view', () => {
  const r = view('views/about.ejs', '/views/about.ejs', {
    method: 'POST',
    contentType: 'application/x-www-form-urlencoded',
    body: 'title=Posted&body=From+POST',
  });
  assert.match(r.body, /<title>Posted<\/title>/);
  assert.match(r.body, /Method: POST/);
});

test('handler returns 404 for a missing view', () => {
  const r = view('views/nope.ejs', '/views/nope.ejs');
  assert.strictEqual(r.status, 404);
});

test('handler returns 404 without PATH_TRANSLATED', () => {
  const r = cgi(HANDLER, { url: '/cgi-node-handler' });
  assert.strictEqual(r.status, 404);
});

test('hello.cgi GET returns JSON', () => {
  const r = cgi(path.join(EXAMPLE, 'cgi-bin/hello.cgi'), { url: '/cgi-bin/hello.cgi?a=1' });
  assert.match(r.headers['content-type'], /application\/json/);
  const json = JSON.parse(r.body);
  assert.deepStrictEqual(json.body, { a: '1' });
  assert.strictEqual(json.ip, '127.0.0.1');
});

test('hello.cgi POST JSON body', () => {
  const r = cgi(path.join(EXAMPLE, 'cgi-bin/hello.cgi'), {
    method: 'POST',
    url: '/cgi-bin/hello.cgi',
    contentType: 'application/json',
    body: JSON.stringify({ amount: '₹100', ok: true }),
  });
  assert.deepStrictEqual(JSON.parse(r.body).body, { amount: '₹100', ok: true });
});

test('hello.cgi multipart upload is binary-safe', () => {
  const boundary = '----cgiNodeBoundary42';
  const file = Buffer.from([0x00, 0xff, 0x0d, 0x0a, 0x2d, 0x2d, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="uname"\r\n\r\nJeya €\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="attachment"; filename="a.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    file,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const r = cgi(path.join(EXAMPLE, 'cgi-bin/hello.cgi'), {
    method: 'POST',
    url: '/cgi-bin/hello.cgi',
    contentType: `multipart/form-data; boundary=${boundary}`,
    body,
  });
  const json = JSON.parse(r.body);
  assert.strictEqual(json.body.uname, 'Jeya €');
  assert.deepStrictEqual(json.files, [{ name: 'attachment', filename: 'a.bin', type: 'application/octet-stream', size: file.length }]);
});

test('ejs-views.cgi renders via response.render()', () => {
  const r = cgi(path.join(EXAMPLE, 'cgi-bin/ejs-views.cgi'), { url: '/cgi-bin/ejs-views.cgi' });
  assert.match(r.body, /<h1>Welcome to EJS<\/h1>/);
});

test('react-views.cgi renders .tsx (async) and .jsx via response.render()', () => {
  let r = cgi(path.join(EXAMPLE, 'cgi-bin/react-views.cgi'), { url: '/cgi-bin/react-views.cgi?user=S' });
  assert.match(r.body, /<ul><li>ejs<\/li><li>jsx<\/li><li>tsx<\/li><\/ul>/, r.body + r.stderr);
  r = cgi(path.join(EXAMPLE, 'cgi-bin/react-views.cgi'), { url: '/cgi-bin/react-views.cgi?view=hello&name=Script' });
  assert.match(r.body, /Hello, (<!-- -->)?Script/);
});

test('react-app.cgi runs a TSX and a JSX program', () => {
  for (const q of ['', 'lang=jsx']) {
    const r = cgi(path.join(EXAMPLE, 'cgi-bin/react-app.cgi'), { url: '/cgi-bin/react-app.cgi?' + q });
    assert.strictEqual(r.status, 200, r.body + r.stderr);
    assert.match(r.body, /<div><h1>Hello, (<!-- -->)?/, r.body + r.stderr);
  }
});

test('errors hide stack traces unless CGI_NODE_DEBUG is set', () => {
  const bad = path.join(modDir, 'bad.ejs');
  fs.writeFileSync(bad, '<%= notDefined.x %>');
  let r = cgi(HANDLER, { env: { PATH_TRANSLATED: bad } });
  assert.strictEqual(r.status, 500);
  assert.doesNotMatch(r.body, /notDefined/);
  r = cgi(HANDLER, { env: { PATH_TRANSLATED: bad, CGI_NODE_DEBUG: '1' } });
  assert.match(r.body, /notDefined/);
});

test('parseCgiOutput splits addon output into headers and body', () => {
  const { parseCgiOutput } = require('../lib/handler');
  assert.deepStrictEqual(parseCgiOutput(Buffer.from('Content-Type: application/json\r\n\r\n{"a":1}')), {
    headers: { 'content-type': 'application/json' },
    body: '{"a":1}',
  });
  assert.deepStrictEqual(parseCgiOutput(Buffer.from('101\t\tOK')), { headers: {}, body: '101\t\tOK' });
});

let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`  ok  ${t.name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL ${t.name}\n${err.stack}`);
  }
}
fs.rmSync ? fs.rmSync(modDir, { recursive: true, force: true }) : null;
console.log(`\n${tests.length - failed}/${tests.length} passed (node ${process.version})`);
process.exitCode = failed ? 1 : 0;
