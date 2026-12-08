'use strict';

const views = require('./views');

const STATUS_TEXT = {
  200: 'OK', 201: 'Created', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found',
  303: 'See Other', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  405: 'Method Not Allowed', 409: 'Conflict', 413: 'Payload Too Large', 415: 'Unsupported Media Type', 422: 'Unprocessable Entity',
  500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable',
};

/**
 * The CGI response. Headers are written to stdout before the first body write,
 * followed by a blank line, as the CGI spec requires.
 *
 *  response.status(404).set('Content-Type', 'text/plain').write('...')
 *  response.json({...}) / response.send(...) / response.redirect(url)
 *  response.render('about', locals)  -> .ejs, .jsx or .tsx view
 *  response.end()
 */
class CgiHttpResponse {
  constructor(output) {
    this.output = output || process.stdout;
    this.headerSent = false;
    this.statusCode = 200;
    this.headers = { 'content-type': 'text/html; charset=utf-8' };
    this._pending = null;

    // Methods are used detached in scripts (`const write = response.write`), so bind them.
    ['status', 'set', 'get', 'sendHeaders', 'write', 'send', 'json', 'redirect', 'render', 'end'].forEach((m) => {
      this[m] = this[m].bind(this);
    });
  }

  status(code) {
    this.statusCode = Number(code);
    return this;
  }

  /** set(name, value) or set({name: value, ...}). Names are stored lower-case. */
  set(name, value) {
    const obj = typeof name === 'object' && name !== null ? name : { [name]: value };
    Object.keys(obj).forEach((key) => {
      this.headers[key.toLowerCase()] = obj[key];
    });
    return this;
  }

  get(name) {
    return this.headers[String(name).toLowerCase()];
  }

  sendHeaders() {
    if (this.headerSent) return this;
    this.headerSent = true;
    let head = '';
    if (this.statusCode !== 200) {
      head += `Status: ${this.statusCode} ${STATUS_TEXT[this.statusCode] || ''}`.trim() + '\r\n';
    }
    Object.keys(this.headers).forEach((name) => {
      const value = this.headers[name];
      (Array.isArray(value) ? value : [value]).forEach((v) => {
        head += `${name}: ${v}\r\n`;
      });
    });
    this.output.write(head + '\r\n');
    return this;
  }

  write(chunk) {
    this.sendHeaders();
    if (chunk === undefined || chunk === null) return this;
    this.output.write(Buffer.isBuffer(chunk) ? chunk : String(chunk));
    return this;
  }

  /** Writes a string/Buffer, or JSON for objects. */
  send(body) {
    if (body !== null && typeof body === 'object' && !Buffer.isBuffer(body)) return this.json(body);
    return this.write(body);
  }

  json(obj) {
    if (!this.headerSent) this.set('content-type', 'application/json; charset=utf-8');
    return this.write(JSON.stringify(obj === undefined ? {} : obj));
  }

  redirect(url, code) {
    this.status(code || 302).set('location', url);
    return this.write('');
  }

  /**
   * Renders a view and writes it. `view` may be a name relative to the views
   * root ('about', 'pages/home.tsx') or an absolute path.
   * options: { root } plus any engine options (passed to ejs).
   * Returns a Promise that resolves once the HTML is written. For synchronous
   * views the HTML is written before render() returns.
   */
  render(view, locals, options) {
    const fail = (err) => {
      this.status(err.status || 500);
      if (!this.headerSent) this.set('content-type', 'text/plain; charset=utf-8');
      this.write(process.env.CGI_NODE_DEBUG ? String(err.stack || err) : (err.status === 404 ? 'Not Found' : 'View render error'));
      if (!process.env.CGI_NODE_DEBUG) process.stderr.write(String(err.stack || err) + '\n');
    };
    const done = (html) => {
      if (!this.headerSent && !/html/.test(this.get('content-type') || '')) this.set('content-type', 'text/html; charset=utf-8');
      this.write(html);
    };

    let result;
    try {
      result = views.render(view, locals, options);
    } catch (err) {
      fail(err);
      return Promise.resolve(this);
    }
    if (result && typeof result.then === 'function') {
      this._pending = result.then(done, fail).then(() => this);
      return this._pending;
    }
    done(result);
    return Promise.resolve(this);
  }

  /** Sends headers if needed, waits for any pending render, then exits the process. */
  end(chunk) {
    const finish = () => {
      if (chunk !== undefined) this.write(chunk);
      this.sendHeaders();
      if (this.output === process.stdout) this.output.write('', () => process.exit());
    };
    if (this._pending) this._pending.then(finish);
    else finish();
  }
}

module.exports = CgiHttpResponse;
