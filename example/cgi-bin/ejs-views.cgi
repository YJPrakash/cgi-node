#!/usr/bin/env node
// Renders html/views/about.ejs from a CGI script.
// The views root defaults to $DOCUMENT_ROOT/views (override: CGI_NODE_VIEWS or { root }).
const CgiHttpContext = require('cgi-node');
const { request, response } = new CgiHttpContext();

request.readPost(function main() {
  response.render('about', { title: 'About', body: request.body.body || 'Welcome to EJS', request });
  response.end();
});
