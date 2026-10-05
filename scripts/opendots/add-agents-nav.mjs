// Adds an "Agents" tab to Conduit's navbar, once.
//   node add-agents-nav.mjs <path to src/components/layout/AppNavbar.tsx>
//
// The production server's navbar has uncommitted changes of its own, so this
// edits whatever copy is there instead of shipping git's version. It inserts
// one nav item after Automations and one lucide-react import, and only when
// both anchors are found; otherwise it changes nothing and says why. Exit code
// is 0 either way: a missing tab must not block a deploy.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('usage: node add-agents-nav.mjs <AppNavbar.tsx>');
  process.exit(2);
}
const source = readFileSync(file, 'utf8');
if (/href:\s*'\/agents'/.test(source)) {
  console.log('  navbar: Agents tab already present.');
  process.exit(0);
}

const eol = source.includes('\r\n') ? '\r\n' : '\n';
const item = /^([ \t]*)\{ label: 'Automations', href: '\/automations', icon: (\w+) \},?[ \t]*$/m;
const lucide = /import \{([^}]*)\} from 'lucide-react'/;
const itemMatch = item.exec(source);
const lucideMatch = lucide.exec(source);
if (!itemMatch || !lucideMatch) {
  console.log(
    `  navbar: left unchanged (${itemMatch ? 'no lucide-react import' : 'no Automations nav item'} found); open /agents directly.`,
  );
  process.exit(0);
}

let next = source.replace(
  item,
  (line, indent) => `${line.replace(/\}[ \t]*$/, '},')}${eol}${indent}{ label: 'Agents', href: '/agents', icon: Bot },`,
);
const names = lucideMatch[1].split(',').map((name) => name.trim().split(/\s+as\s+/).pop());
if (!names.includes('Bot')) {
  next = next.replace(lucide, (whole, list) => {
    const multiline = list.includes('\n');
    const indent = multiline ? (/\n([ \t]*)\S/.exec(list)?.[1] ?? '  ') : ' ';
    const trimmed = list.replace(/[\s,]*$/, '');
    return `import {${trimmed},${multiline ? `${eol}${indent}Bot,${eol}` : ' Bot '}} from 'lucide-react'`;
  });
}
writeFileSync(file, next);
console.log('  navbar: added the Agents tab.');
