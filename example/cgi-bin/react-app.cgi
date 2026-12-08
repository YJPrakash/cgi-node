#!/usr/bin/env node
// A whole CGI program written in TSX (or JSX): register the loader, then require it.
//   /cgi-bin/react-app.cgi          -> ../app/react-main.tsx
//   /cgi-bin/react-app.cgi?lang=jsx -> ../app/react-main.jsx
require('cgi-node/register');
const path = require('path');

const lang = /(?:^|&)lang=jsx(?:&|$)/.test(process.env.QUERY_STRING || '') ? 'jsx' : 'tsx';
require(path.join(__dirname, '..', 'app', `react-main.${lang}`));
