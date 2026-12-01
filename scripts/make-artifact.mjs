// Turns dist-single/index.html into the content-only page format used for the
// hosted claude.ai demo (the host adds its own <html>/<head>/<body> skeleton).
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('dist-single/index.html', 'utf8');
const head = src.slice(src.indexOf('<head>') + 6, src.indexOf('</head>'));
const body = src.slice(src.indexOf('<body>') + 6, src.lastIndexOf('</body>'));
const pick = (re) => [...head.matchAll(re)].map((m) => m[0]);
const title = pick(/<title>[\s\S]*?<\/title>/g);
const metas = pick(/<meta name="(theme-color|claude:viewport-fit-sides)"[^>]*>/g);
const links = pick(/<link [^>]*>/g);
const styles = pick(/<style[^>]*>[\s\S]*?<\/style>/g);
const scripts = pick(/<script[^>]*>[\s\S]*?<\/script>/g).map((s) => s.replace(' crossorigin', ''));
const out = [...title, ...metas, ...links, ...styles, body.trim(), ...scripts].join('\n');
writeFileSync('dist-single/artifact.html', out);
console.log('dist-single/artifact.html', (out.length / 1024).toFixed(0) + ' KB');
