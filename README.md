# cgi-node

Run Node.js as Apache CGI scripts — with **EJS**, **React JSX** and **React TSX** views.

Two ways to use it:

1. **Library** in a CGI script: `request` / `response` objects parsed from the CGI environment.
2. **Apache handler**: Apache hands `.ejs`, `.jsx`, `.tsx` (and optionally `.node` addon)
   files to `cgi-node`, which renders them directly — no per-page script needed.

Works on Node.js 14.18+ (tested on 14.21 in Docker and on current Node).

## Install

```bash
npm install cgi-node                       # EJS only
npm install react react-dom @babel/core @babel/register \
  @babel/preset-env @babel/preset-react @babel/preset-typescript   # + JSX / TSX
```

React and Babel are optional peer dependencies — only needed for `.jsx` / `.tsx`.

## 1. CGI script

```js
#!/usr/bin/env node
const CgiHttpContext = require('cgi-node');
const { request, response } = new CgiHttpContext();

request.readPost(() => {          // or: await request.read()
  response.json({ body: request.body, files: request.files, ip: request.ip });
  response.end();
});
```

### request

| | |
|---|---|
| `method`, `url`, `path`, `pathname`, `query`, `headers`, `server`, `ip` | from the CGI environment |
| `body` | posted fields (urlencoded, JSON or multipart) + query string (query wins) |
| `files` | multipart uploads: `{ name, filename, type, size, buffer, data, base64, base64url }` |
| `rawBody` / `rawBuffer` | the request body as string / Buffer |
| `read()` → Promise, `readPost(cb)` | read stdin and parse the body (no-op for GET) |
| `get(name)` | header lookup |

`ip` is `REMOTE_ADDR`. `X-Forwarded-For` is only used when `CGI_NODE_TRUST_PROXY` is set.

### response

`status(code)`, `set(name, value)` / `set({...})`, `get(name)`, `write(str|Buffer)`,
`send(x)`, `json(obj)`, `redirect(url, code?)`, `render(view, locals?, options?)`, `end(chunk?)`.
Headers go out on the first write; `status()` becomes a CGI `Status:` header.
`end()` waits for a pending async render, then exits the process.

### Views — `response.render()`

```js
response.render('about', { title: 'About' });      // about.ejs | about.jsx | about.tsx
response.render('pages/home.tsx', locals);
response.render('/abs/path/view.ejs', locals, { root: '/abs/path' });
```

Views root: `options.root` → `$CGI_NODE_VIEWS` → `$DOCUMENT_ROOT/views`.
Without an extension it tries `.ejs`, `.jsx`, `.tsx` in that order.

**EJS** — normal EJS; `include()` works relative to the file or the views root.

**JSX / TSX** — export a React component; it is rendered with `renderToStaticMarkup`
and prefixed with `<!DOCTYPE html>` (opt out with `export const doctype = false`).
The automatic JSX runtime is used, so `import React` is not needed.

```tsx
// views/dashboard.tsx
import type { ViewProps } from 'cgi-node';

type Props = ViewProps<{ user?: string; items: string[] }>;

// optional, may be async — result is merged into the props
export async function getProps(locals: Record<string, any>) {
  return { items: ['ejs', 'jsx', 'tsx'] };
}

export default function Dashboard({ user = 'guest', items }: Props) {
  return <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>;
}
```

TypeScript is transpiled by Babel (no type-check at request time); use `tsc --noEmit`
in your editor/CI — see `example/tsconfig.json`. Transpiled output is cached in
`$BABEL_CACHE_PATH` (default: `$TMPDIR/cgi-node-babel-cache.json`).

### Whole CGI programs in JSX / TSX

```js
#!/usr/bin/env node
require('cgi-node/register');      // enables require() of .jsx / .tsx / .ts
require('../app/react-main.tsx');
```

## 2. Apache handler

```apache
# a2enmod cgid actions
ScriptAlias /cgi-node-handler /usr/local/bin/cgi-node
<Directory /usr/local/bin>
    <Files "cgi-node">
        Options +ExecCGI
        Require all granted
    </Files>
</Directory>
Action cgi-node-view /cgi-node-handler
<Directory /var/www/html/views>
    AddHandler cgi-node-view .ejs .jsx .tsx
</Directory>
SetEnv NODE_PATH /usr/local/lib/node_modules
```

Now `GET /views/about.ejs?title=Hi` renders `about.ejs` with locals
`{ ...request.body, request }` (React views get the same as props).
Full config: [`docker/apache/cgi-node.conf`](docker/apache/cgi-node.conf).

**`.node` addons** (C++ N-API): with `AddHandler cgi-node-view .node`, cgi-node runs the
addon's `getResponse()` (rename with `CGI_NODE_ADDON_EXPORT`) in a child process, passing
the request body on stdin, and relays its output (`Header: value` lines, blank line, body).

## Environment variables

| Variable | |
|---|---|
| `CGI_NODE_VIEWS` | views directory |
| `CGI_NODE_DEBUG` | non-empty → stack traces in error pages (otherwise only logged to stderr / Apache error log) |
| `CGI_NODE_TRUST_PROXY` | non-empty → use `X-Forwarded-For` for `request.ip` |
| `CGI_NODE_ADDON_EXPORT` | addon function name (default `getResponse`) |
| `BABEL_CACHE_PATH` | Babel transpile cache file |
| `NODE_PATH` | so CGI scripts outside the package can `require('cgi-node')` |

## Docker (Ubuntu 20.04 + Node 14 + Apache)

```bash
docker compose up --build -d          # http://localhost:8080  (CGI_NODE_PORT to change)
```

The `Dockerfile` has these targets:

- `base` — Ubuntu 20.04, Apache 2.4 (`cgid`, `actions`), Node 14.21.3 (official tarball,
  checksum-verified), `build-essential` + `python3` for node-gyp addons, and `cgi-node` +
  React/Babel installed globally. Use it as the base for your own site:

  ```dockerfile
  FROM cgi-node-base:node14-ubuntu20.04
  COPY html/    /var/www/html/
  COPY cgi-bin/ /var/www/cgi-bin/
  ```

  ```bash
  docker build --target base -t cgi-node-base:node14-ubuntu20.04 .
  ```

- `example` — `base` + the `example/` site (what `docker compose` runs; the example
  folders are bind-mounted so edits are live).

Build args: `NODE_VERSION` (default `14.21.3`; e.g. `14.19.0`), `UBUNTU_VERSION` (`20.04`),
`RUN_TESTS` (`1` — the test suite runs on Node 14 during the build).

## Example site

| URL | |
|---|---|
| `/` | form posting urlencoded / multipart to `hello.cgi` |
| `/views/about.ejs`, `/views/hello.jsx`, `/views/dashboard.tsx` | handler-rendered views |
| `/cgi-bin/hello.cgi` | JSON echo |
| `/cgi-bin/ejs-views.cgi`, `/cgi-bin/react-views.cgi` | `response.render()` |
| `/cgi-bin/react-app.cgi[?lang=jsx]` | whole program in TSX / JSX |

## Tests

```bash
npm install && npm test       # runs the example scripts and handler as Apache would
npm run docker:test           # same, on Node 14 inside the Docker build
```

## Upgrading from 1.x

- Prism-specific code (session/data handler routing, OTP e-mail, Prince/pdftk PDF) removed;
  dependencies are now just `ejs` (+ optional React/Babel).
- Default content type is `text/html; charset=utf-8` (was iso-8859-1).
- `NODE_TLS_REJECT_UNAUTHORIZED=0` is no longer set globally; `log.txt` is no longer written.
- `REMOTE_ADDR` is no longer overwritten from `X-Forwarded-For` (see `CGI_NODE_TRUST_PROXY`).
- Multipart parsing is binary-safe; `files[].buffer` holds the exact bytes.
- Errors show a generic 500 page unless `CGI_NODE_DEBUG` is set.

## License

MIT © Jeyaprakash
