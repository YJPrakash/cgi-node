'use strict';

/*
 Apache "Action" handler. Apache runs `cgi-node` for a requested file and passes
 the file path in PATH_TRANSLATED. Dispatch is by extension:

   .ejs / .jsx / .tsx   render the view with locals = request.body (+ request)
   .node                run a native addon (N-API) in a child process and relay
                        its output (see runAddon)

 Example Apache config: docker/apache/cgi-node.conf
*/

const path = require('path');
const { execFileSync } = require('child_process');
const BUFF_MAX_LEN = require('buffer').constants.MAX_LENGTH;
const CgiHttpContext = require('./context');
const views = require('./views');

/*
 Native addons are run in a separate node process so an addon that reads
 process.env / stdin or calls exit() cannot interfere with this handler.
 The addon must export a function (default name `getResponse`, override with
 CGI_NODE_ADDON_EXPORT) that returns the CGI output: optional headers, a blank
 line, then the body.
*/
const ADDON_RUNNER =
  "const m = require(process.argv[1]);" +
  "const fn = m[process.env.CGI_NODE_ADDON_EXPORT || 'getResponse'];" +
  "if (typeof fn !== 'function') throw new Error('addon has no ' + (process.env.CGI_NODE_ADDON_EXPORT || 'getResponse') + '() export');" +
  "const out = fn();" +
  "if (out !== undefined && out !== null) process.stdout.write(Buffer.isBuffer(out) ? out : String(out));";

/** Splits CGI-style output into {headers, body}. Output without a header block is all body. */
function parseCgiOutput(buffer) {
  const text = buffer.toString('utf8');
  const match = /\r?\n\r?\n/.exec(text);
  if (match) {
    const head = text.slice(0, match.index);
    const lines = head.split(/\r?\n/);
    if (lines.every((l) => /^[A-Za-z0-9-]+\s*:/.test(l))) {
      const headers = {};
      lines.forEach((l) => {
        const i = l.indexOf(':');
        headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
      });
      return { headers, body: text.slice(match.index + match[0].length) };
    }
  }
  return { headers: {}, body: text };
}

function runAddon(ctx, file) {
  const { request, response } = ctx;
  const output = execFileSync(process.execPath, ['-e', ADDON_RUNNER, file], {
    input: request.rawBuffer,
    env: process.env,
    maxBuffer: BUFF_MAX_LEN,
  });
  const { headers, body } = parseCgiOutput(output);
  if (headers.status) {
    response.status(parseInt(headers.status, 10) || 200);
    delete headers.status;
  }
  response.set(headers);
  response.write(body);
}

function run(env, Context) {
  env = env || process.env;
  const ctx = new (Context || CgiHttpContext)({ env });
  const { request, response } = ctx;
  const file = env.PATH_TRANSLATED ? path.resolve(env.PATH_TRANSLATED) : '';
  const ext = path.extname(file);

  return ctx
    .ready()
    .then(() => {
      if (!file) {
        response.status(404).set('content-type', 'text/plain; charset=utf-8').write('Not Found');
        return null;
      }
      if (views.has(ext)) {
        return response.render(file, Object.assign({}, request.body, { request }));
      }
      if (ext === '.node') return runAddon(ctx, file);
      response.status(415).set('content-type', 'text/plain; charset=utf-8').write(`No handler for "${ext}" files`);
      return null;
    })
    .then(() => response.end());
}

module.exports = { run, runAddon, parseCgiOutput };
