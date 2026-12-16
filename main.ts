import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Fastest log secret redactor for make.fun.
// The three masks run in the brief's order: keys, then emails on the
// key-masked text, then cards on the result. Every pattern names only
// ASCII characters, so the log is handled as latin1: each byte becomes
// one character and back, which keeps every non-ASCII byte identical
// without paying for a UTF-8 decode and encode of the whole file.

function isLocalChar(code) {
  // [A-Za-z0-9._%+-]
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 46 ||
    code === 95 ||
    code === 37 ||
    code === 43 ||
    code === 45
  );
}

function isDomainChar(code) {
  // [A-Za-z0-9.-]
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 46 ||
    code === 45
  );
}

function isLetter(code) {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

// Equivalent to replacing /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
// with '[EMAIL]', but anchored on '@' instead of trying the local part at
// every word character. For each '@', the local part is the run of local
// characters right before it (never reaching back past the previous
// match), and the greedy domain gives back characters until the rightmost
// dot that still has a domain character before it and two letters after
// it; the match then takes every letter that follows that dot.
function maskEmails(text) {
  const length = text.length;
  let parts = null;
  let copied = 0;
  let resume = 0;
  let searchFrom = 0;
  for (;;) {
    const at = text.indexOf('@', searchFrom);
    if (at < 0) break;
    let start = at;
    while (start > resume && isLocalChar(text.charCodeAt(start - 1))) start--;
    if (start === at) {
      searchFrom = at + 1;
      continue;
    }
    let domainEnd = at + 1;
    while (domainEnd < length && isDomainChar(text.charCodeAt(domainEnd))) {
      domainEnd++;
    }
    let dot = -1;
    for (let p = domainEnd - 1; p > at + 1; p--) {
      if (
        text.charCodeAt(p) === 46 &&
        p + 2 < length &&
        isLetter(text.charCodeAt(p + 1)) &&
        isLetter(text.charCodeAt(p + 2))
      ) {
        dot = p;
        break;
      }
    }
    if (dot < 0) {
      searchFrom = at + 1;
      continue;
    }
    let end = dot + 1;
    while (end < length && isLetter(text.charCodeAt(end))) end++;
    if (parts === null) parts = [];
    parts.push(text.slice(copied, start), '[EMAIL]');
    copied = end;
    resume = end;
    searchFrom = end;
  }
  if (parts === null) return text;
  parts.push(text.slice(copied));
  return parts.join('');
}

process.umask(0o022);
const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const inputName = readdirSync(inputDir).find((name) => name.endsWith('.in'));
let text = readFileSync(inputDir + '/' + inputName, 'latin1');
// Cheap trigger checks first: a key needs an underscore and a card needs
// a digit, and both checks stop at the first hit, so a log without them
// skips a whole pass for almost nothing.
if (text.indexOf('_') >= 0) {
  text = text.replace(/(?:sk|pk|mfk)_[-\w]{12,}/g, '[KEY]');
}
text = maskEmails(text);
if (/\d/.test(text)) {
  text = text.replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');
}
mkdirSync(outputDir, { recursive: true, mode: 0o755 });
writeFileSync(
  outputDir + '/' + inputName.slice(0, -3) + '.out',
  text,
  'latin1',
);
