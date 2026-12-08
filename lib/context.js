'use strict';

const CgiHttpRequest = require('./request');
const CgiHttpResponse = require('./response');

/**
 * One CGI request/response pair.
 *
 *   const CgiHttpContext = require('cgi-node');
 *   const { request, response } = new CgiHttpContext();
 *   request.readPost(() => response.json(request.body).end());
 */
class CgiHttpContext {
  constructor(options) {
    options = options || {};
    this.request = new CgiHttpRequest(options.env);
    this.response = new CgiHttpResponse(options.output);
    this.write = this.response.write;
  }

  /** Reads the body (if any) and resolves with the context. */
  ready() {
    return this.request.read().then(() => this);
  }
}

module.exports = CgiHttpContext;
