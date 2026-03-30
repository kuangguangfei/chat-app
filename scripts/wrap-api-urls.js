const fs = require('fs');
const path = require('path');

const p = path.join(__dirname, '..', 'public', 'js', 'app.js');
let s = fs.readFileSync(p, 'utf8');

const reBt = /url:\s*`(\/api\/[^`]+)`\s*,/g;
const reSq = /url:\s*'(\/api\/[^']*)'\s*,/g;

const n1 = (s.match(reBt) || []).length;
const n2 = (s.match(reSq) || []).length;
console.log('before: template', n1, 'single-quoted', n2);

s = s.replace(reBt, 'url: apiUrl(`$1`),');
s = s.replace(reSq, "url: apiUrl('$1'),");

fs.writeFileSync(p, s);

const left = (s.match(/url:\s*[`']\/api\//g) || []).length;
console.log('unwrapped url: lines left:', left);
