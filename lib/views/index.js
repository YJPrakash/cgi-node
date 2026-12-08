'use strict';

const fs = require('fs');
const path = require('path');

/*
 View engine registry. Picks the engine from the file extension:
   .ejs        -> EJS
   .jsx, .tsx  -> React (server-side render)
 Extra engines can be added with views.register({extensions: ['.x'], render(file, locals, options)}).
*/

const engines = {};
// Lookup order when a view name is given without an extension.
const lookupOrder = [];

function registerEngine(engine) {
  engine.extensions.forEach((ext) => {
    if (!engines[ext]) lookupOrder.push(ext);
    engines[ext] = engine;
  });
}

registerEngine(require('./ejs'));
registerEngine(require('./react'));

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch (e) {
    return false;
  }
}

/** Default views directory: $CGI_NODE_VIEWS, else $DOCUMENT_ROOT/views, else ./views. */
function defaultRoot(env) {
  env = env || process.env;
  if (env.CGI_NODE_VIEWS) return env.CGI_NODE_VIEWS;
  if (env.DOCUMENT_ROOT) return path.join(env.DOCUMENT_ROOT, 'views');
  return path.join(process.cwd(), 'views');
}

/**
 * Resolves `name` ('about', 'about.ejs', 'pages/home.tsx' or an absolute path)
 * to an existing view file. Throws if none found.
 */
function resolve(name, root) {
  const base = path.isAbsolute(name) ? name : path.join(root || defaultRoot(), name.replace(/^\/+/, ''));
  const ext = path.extname(base);
  if (engines[ext]) {
    if (isFile(base)) return base;
  } else {
    for (const candidate of lookupOrder) {
      if (isFile(base + candidate)) return base + candidate;
    }
  }
  const err = new Error(`cgi-node: view "${name}" not found (looked in ${path.dirname(base)})`);
  err.code = 'ENOENT';
  err.status = 404;
  throw err;
}

function engineFor(file) {
  const engine = engines[path.extname(file)];
  if (!engine) throw new Error(`cgi-node: no view engine for "${path.extname(file)}" files`);
  return engine;
}

/**
 * Renders a view to an HTML string. Returns a string when the engine is
 * synchronous, or a Promise<string> (e.g. React view with async getProps).
 */
function render(name, locals, options) {
  options = options || {};
  const root = options.root || options.views || defaultRoot();
  const file = resolve(name, root);
  return engineFor(file).render(file, locals || {}, Object.assign({ root, views: [root] }, options));
}

module.exports = {
  render,
  resolve,
  defaultRoot,
  register: registerEngine,
  has: (ext) => Boolean(engines[ext]),
  extensions: () => lookupOrder.slice(),
};
