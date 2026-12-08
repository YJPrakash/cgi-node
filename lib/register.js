'use strict';

/*
 Installs a require() hook so .jsx / .tsx / .ts files can be loaded directly
 (Babel: preset-env for the running Node version, preset-react with the
 automatic JSX runtime, preset-typescript). Type-checking is not done here —
 run `tsc --noEmit` in your editor/CI for that.

 Usage in a CGI script:  require('cgi-node/register'); require('./page.tsx');
*/

const os = require('os');
const path = require('path');
const Module = require('module');

let installed = false;

function missing(name) {
  const err = new Error(
    `cgi-node: JSX/TSX support needs "${name}". Install it next to cgi-node:\n` +
      '  npm install react react-dom @babel/core @babel/register @babel/preset-env @babel/preset-react @babel/preset-typescript'
  );
  err.code = 'CGI_NODE_MISSING_PEER';
  return err;
}

function load(name) {
  try {
    return require(name);
  } catch (e) {
    if (e && e.code === 'MODULE_NOT_FOUND' && String(e.message).indexOf(name) !== -1) throw missing(name);
    throw e;
  }
}

function resolvePeer(name) {
  try {
    return require.resolve(name);
  } catch (e) {
    if (e && e.code === 'MODULE_NOT_FOUND' && String(e.message).indexOf(name) !== -1) throw missing(name);
    throw e;
  }
}

/**
 * Lets views/scripts that live outside this package (e.g. /var/www/html/views)
 * resolve `react`, `react-dom` and `cgi-node` from where cgi-node is installed.
 */
function addResolvePaths() {
  const ownModules = path.join(__dirname, '..', 'node_modules');
  const extra = [ownModules];
  // When installed as <prefix>/node_modules/cgi-node, also expose that node_modules dir.
  const parent = path.resolve(__dirname, '..', '..');
  if (path.basename(parent) === 'node_modules') extra.push(parent);

  const current = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
  const merged = current.concat(extra.filter((p) => current.indexOf(p) === -1));
  if (merged.length !== current.length) {
    process.env.NODE_PATH = merged.join(path.delimiter);
    Module._initPaths();
  }
}

function register(options) {
  if (installed) return;
  addResolvePaths();

  if (!process.env.BABEL_CACHE_PATH) {
    process.env.BABEL_CACHE_PATH = path.join(os.tmpdir(), 'cgi-node-babel-cache.json');
  }

  const babelRegister = load('@babel/register');
  // Resolve presets to absolute paths so they are found relative to cgi-node, not the view file.
  const presetEnv = resolvePeer('@babel/preset-env');
  const presetReact = resolvePeer('@babel/preset-react');
  const presetTs = resolvePeer('@babel/preset-typescript');
  resolvePeer('react');

  babelRegister(
    Object.assign(
      {
        babelrc: false,
        configFile: false,
        extensions: ['.jsx', '.tsx', '.ts'],
        ignore: [/node_modules/],
        cache: true,
        presets: [
          [presetEnv, { targets: { node: 'current' }, modules: 'commonjs' }],
          [presetReact, { runtime: 'automatic' }],
          // .ts -> TypeScript, .tsx -> TypeScript + JSX (decided per file extension).
          presetTs,
        ],
      },
      options || {}
    )
  );
  installed = true;
}

module.exports = register;
