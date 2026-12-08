#!/usr/bin/env node
// Plain CGI script: echoes the parsed request as JSON (GET query, urlencoded/JSON/multipart POST).
const CgiHttpContext = require('cgi-node');
const { request, response } = new CgiHttpContext();

request.readPost(function main() {
  response.json({
    success: 'OK',
    method: request.method,
    ip: request.ip,
    body: request.body,
    files: request.files.map(({ name, filename, type, size }) => ({ name, filename, type, size })),
  });
  response.end();
});
