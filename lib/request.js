'use strict';

const URL = require('url');
const querystring = require('querystring');
const { splitEnvironment, parseMultipart } = require('./parser');

/**
 * The HTTP request, built from the CGI environment (process.env) and stdin.
 *
 *  request.method, url, path, pathname, query, headers, server, ip
 *  request.body      query-string + parsed POST fields (urlencoded, JSON or multipart)
 *  request.files     uploaded files (multipart only)
 *  request.rawBody   POST body as a utf8 string; request.rawBuffer as a Buffer
 */
class CgiHttpRequest {
  constructor(env) {
    this.env = env || process.env;
    const { server, headers } = splitEnvironment(this.env);
    this.server = server;
    this.headers = headers;

    this.method = (server['request-method'] || 'GET').toUpperCase();
    this.httpVersion = server['server-protocol'];

    const scheme = server['request-scheme'] || (server.https === 'on' ? 'https' : 'http');
    const host = headers.host || server['server-name'] || 'localhost';
    let requestUri = server['request-uri'];
    if (!requestUri) {
      requestUri = (server['script-name'] || '') + (server['path-info'] || '');
      if (server['query-string']) requestUri += '?' + server['query-string'];
    }
    this.url = URL.parse(scheme + '://' + host + (requestUri || '/'), true);
    this.query = Object.assign({}, this.url.query);
    this.hostname = this.url.hostname;
    this.host = this.url.host;
    this.protocol = this.url.protocol;
    this.path = this.url.path;
    this.pathname = this.url.pathname;

    this.ip = normalizeIp(server['remote-addr'] || '');
    // Only trust X-Forwarded-For when explicitly told the server sits behind a proxy.
    this.ips = [];
    if (this.env.CGI_NODE_TRUST_PROXY && headers['x-forwarded-for']) {
      this.ips = headers['x-forwarded-for'].split(',').map((ip) => normalizeIp(ip.trim())).filter(Boolean);
      if (this.ips.length) this.ip = this.ips[0];
    }

    const contentType = (headers['content-type'] || '').toLowerCase();
    this.isMultiPart = contentType.indexOf('multipart/form-data') !== -1;

    this.body = Object.assign({}, this.query);
    this.files = [];
    this.parts = [];
    this.rawBuffer = Buffer.alloc(0);
    this.rawBody = '';
    this._read = null;
  }

  /** Header lookup, case-insensitive ('Content-Type' or 'content-type'). */
  get(name) {
    return this.headers[String(name).toLowerCase().split('_').join('-')];
  }

  /**
   * Reads and parses the request body (POST/PUT/PATCH/DELETE) from stdin.
   * Returns a Promise; resolves immediately for GET/HEAD. Safe to call more than once.
   */
  read(input) {
    if (this._read) return this._read;
    const hasBody = ['GET', 'HEAD', 'OPTIONS'].indexOf(this.method) === -1;
    if (!hasBody) {
      this._read = Promise.resolve(this);
      return this._read;
    }
    const stream = input || process.stdin;
    this._read = new Promise((resolve, reject) => {
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      stream.on('error', reject);
      stream.on('end', () => {
        this.rawBuffer = Buffer.concat(chunks);
        this.rawBody = this.rawBuffer.toString('utf8');
        try {
          this.parsePost();
          resolve(this);
        } catch (err) {
          reject(err);
        }
      });
    });
    return this._read;
  }

  /** Callback form of read(), kept for existing scripts: request.readPost(main). */
  readPost(onFinished) {
    this.read().then(() => onFinished && onFinished(), (err) => process.emit('uncaughtException', err));
  }

  /** Parses rawBuffer into body/files according to the content type. */
  parsePost() {
    const contentType = (this.headers['content-type'] || '').toLowerCase();
    let fields = {};
    if (this.isMultiPart) {
      const parsed = parseMultipart(this.rawBuffer, this.headers['content-type']);
      fields = parsed.fields;
      this.files = parsed.files;
      this.parts = parsed.parts;
    } else if (contentType.indexOf('application/json') !== -1) {
      fields = this.rawBody.trim() ? JSON.parse(this.rawBody) : {};
    } else if (this.rawBody) {
      fields = querystring.parse(this.rawBody);
    }
    // Query-string values win over posted fields (same precedence as cgi-node 1.x).
    this.body = Object.assign({}, fields, this.query);
    return this;
  }
}

function normalizeIp(ip) {
  if (!ip) return ip;
  if (ip === '::1') return '127.0.0.1';
  if (ip.indexOf('::ffff:') === 0) return ip.substring(7);
  return ip.split(',')[0].trim();
}

module.exports = CgiHttpRequest;
