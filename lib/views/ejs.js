'use strict';

const ejs = require('ejs');

/**
 * EJS view engine. `options` are passed to ejs (root, views, delimiter, ...).
 * Includes resolve relative to the file, or to options.root / options.views.
 */
module.exports = {
  name: 'ejs',
  extensions: ['.ejs'],
  render(file, locals, options) {
    const opts = Object.assign({}, options || {}, { filename: file, async: false });
    const template = require('fs').readFileSync(file, 'utf8');
    return ejs.render(template, locals || {}, opts);
  },
};
