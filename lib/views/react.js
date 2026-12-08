'use strict';

const register = require('../register');

/**
 * React view engine for .jsx and .tsx files (server-side render to static HTML).
 *
 * A view module exports:
 *   export default function Page(props) { ... }          // required
 *   export function getProps(locals) { return {...} }    // optional, may be async
 *   export const doctype = false;                         // optional, skip <!DOCTYPE html>
 *
 * Props passed to the component = locals merged with what getProps returns.
 */
module.exports = {
  name: 'react',
  extensions: ['.jsx', '.tsx'],
  render(file, locals) {
    register();
    const React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');

    const mod = require(file);
    const Component = mod && mod.__esModule ? mod.default : mod.default || mod;
    if (typeof Component !== 'function' && !(Component && Component.$$typeof)) {
      throw new TypeError(`cgi-node: ${file} must "export default" a React component`);
    }

    const toHtml = (props) => {
      const html = renderToStaticMarkup(React.createElement(Component, props));
      return mod.doctype === false ? html : '<!DOCTYPE html>' + html;
    };

    if (typeof mod.getProps === 'function') {
      const extra = mod.getProps(locals);
      if (extra && typeof extra.then === 'function') {
        return extra.then((p) => toHtml(Object.assign({}, locals, p)));
      }
      return toHtml(Object.assign({}, locals, extra));
    }
    return toHtml(locals);
  },
};
