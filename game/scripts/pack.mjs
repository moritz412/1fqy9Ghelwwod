// Für das Hosting als Artefakt: Binärdateien als Base64-Text (.bin.txt) ablegen, .bin entfernen.
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
const dir = new URL('../dist/world/', import.meta.url);
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.bin')) continue;
  const p = new URL(f, dir);
  writeFileSync(new URL(f + '.txt', dir), readFileSync(p).toString('base64'));
  unlinkSync(p);
  console.log('gepackt:', f);
}
