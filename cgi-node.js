#!/usr/bin/env node
'use strict';

/*
The MIT License (MIT)
Copyright (c) 2020 Jeyaprakash

cgi-node — run Node.js as Apache CGI scripts.

 1. As a library inside a CGI script:
      const CgiHttpContext = require('cgi-node');
      const { request, response } = new CgiHttpContext();

 2. As an Apache "Action" handler that renders .ejs / .jsx / .tsx views (and
    runs .node addons) directly: see lib/handler.js and docker/apache/cgi-node.conf.
*/

const CgiHttpContext = require('./lib/context');
const CgiHttpRequest = require('./lib/request');
const CgiHttpResponse = require('./lib/response');
const views = require('./lib/views');
const register = require('./lib/register');

let activeContext = null;

/** Last-resort error output. Stack traces are only sent to the client when CGI_NODE_DEBUG is set. */
function reportError(error) {
  const debug = Boolean(process.env.CGI_NODE_DEBUG);
  process.stderr.write('cgi-node: ' + ((error && error.stack) || error) + '\n');
  const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = debug
    ? `<div style="color:red"><b>EXCEPTION</b>: ${escape(error && error.message)}<pre>${escape(error && error.stack)}</pre></div>`
    : '<h1>500 Internal Server Error</h1>';
  const response = activeContext && activeContext.response;
  if (response && response.headerSent) {
    response.output.write(html);
  } else if (response) {
    response.status(500).set('content-type', 'text/html; charset=utf-8').write(html);
  } else {
    process.stdout.write('Status: 500 Internal Server Error\r\nContent-Type: text/html; charset=utf-8\r\n\r\n' + html);
  }
  process.exitCode = 1;
}

/** Track the context that should receive uncaught errors (the last one created). */
class TrackedContext extends CgiHttpContext {
  constructor(options) {
    super(options);
    activeContext = this;
  }
}

process.on('uncaughtException', reportError);
process.on('unhandledRejection', reportError);

module.exports = TrackedContext;
module.exports.CgiHttpContext = TrackedContext;
module.exports.CgiHttpRequest = CgiHttpRequest;
module.exports.CgiHttpResponse = CgiHttpResponse;
module.exports.views = views;
module.exports.register = register;

if (require.main === module) {
  require('./lib/handler')
    .run(process.env, TrackedContext)
    .catch(reportError);
}
