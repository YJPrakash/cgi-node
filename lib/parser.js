'use strict';

/*
 Helpers that turn the raw CGI inputs (environment variables and the request
 body read from stdin) into plain objects.
*/

/**
 * Splits CGI environment variables into server variables and HTTP headers.
 * Names are lower-cased and '_' becomes '-'. Variables prefixed with HTTP_
 * are request headers (prefix removed); everything else is a server variable.
 */
function splitEnvironment(env) {
  const server = {};
  const headers = {};
  for (const rawName of Object.keys(env)) {
    const name = rawName.toLowerCase().split('_').join('-');
    if (name.indexOf('http-') === 0) headers[name.substring(5)] = env[rawName];
    else server[name] = env[rawName];
  }
  // CONTENT_TYPE / CONTENT_LENGTH are request headers that CGI passes without the HTTP_ prefix.
  if (server['content-type'] !== undefined) headers['content-type'] = server['content-type'];
  if (server['content-length'] !== undefined) headers['content-length'] = server['content-length'];
  return { server, headers };
}

/** Parses a header value such as `form-data; name="a"; filename="b.txt"` into its parameters. */
function headerParams(value) {
  const params = {};
  const re = /;\s*([^=;\s]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]*))/g;
  let match;
  while ((match = re.exec(value)) !== null) {
    params[match[1].toLowerCase()] = match[2] !== undefined ? match[2].replace(/\\(.)/g, '$1') : match[3].trim();
  }
  return params;
}

/**
 * Binary-safe multipart/form-data parser.
 * Returns { fields: {name: value}, files: [{name, filename, type, size, buffer, data, base64, base64url}], parts }.
 */
function parseMultipart(body, contentType) {
  const result = { fields: {}, files: [], parts: [] };
  const params = headerParams(contentType || '');
  if (!params.boundary || !body || body.length === 0) return result;

  const delimiter = Buffer.from('--' + params.boundary);
  const CRLFCRLF = Buffer.from('\r\n\r\n');
  let pos = body.indexOf(delimiter);

  while (pos !== -1) {
    let start = pos + delimiter.length;
    // `--boundary--` marks the end of the body.
    if (body[start] === 0x2d && body[start + 1] === 0x2d) break;
    if (body[start] === 0x0d && body[start + 1] === 0x0a) start += 2;

    const next = body.indexOf(delimiter, start);
    if (next === -1) break;

    // Every part is followed by CRLF before the next delimiter.
    let end = next;
    if (body[end - 2] === 0x0d && body[end - 1] === 0x0a) end -= 2;
    const part = body.slice(start, end);

    const headerEnd = part.indexOf(CRLFCRLF);
    if (headerEnd !== -1) {
      const headers = {};
      part.slice(0, headerEnd).toString('utf8').split('\r\n').forEach((line) => {
        const idx = line.indexOf(':');
        if (idx > 0) headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
      });
      const data = part.slice(headerEnd + 4);
      const disposition = headerParams(headers['content-disposition'] || '');
      result.parts.push({ headers, data });

      if (disposition.name !== undefined) {
        if (disposition.filename !== undefined) {
          result.files.push({
            name: disposition.name,
            filename: disposition.filename,
            type: headers['content-type'] || 'application/octet-stream',
            size: data.length,
            buffer: data,
            data: data.toString('utf8'),
            base64: data.toString('base64'),
            base64url: data.toString('base64url'),
          });
        } else {
          result.fields[disposition.name] = data.toString('utf8');
        }
      }
    }
    pos = next;
  }
  return result;
}

module.exports = { splitEnvironment, headerParams, parseMultipart };
