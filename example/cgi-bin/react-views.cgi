#!/usr/bin/env node
// Renders a React view (.jsx or .tsx) from a CGI script: /cgi-bin/react-views.cgi?view=hello&name=You
const CgiHttpContext = require('cgi-node');
const { request, response } = new CgiHttpContext();

request.readPost(function main() {
  const view = request.query.view === 'hello' ? 'hello' : 'dashboard';
  // render() resolves 'dashboard' -> dashboard.ejs | dashboard.jsx | dashboard.tsx
  response.render(view, { ...request.body, request });
  response.end(); // waits for async getProps() before exiting
});
