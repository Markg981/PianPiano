/**
 * Elenca tutti i testi da tradurre e controlla i file delle lingue.
 *
 *   npm run i18n            quanti testi mancano in ogni lingua
 *   npm run i18n -- en      i testi che mancano in inglese, uno per riga
 *
 * I testi vengono dal codice (ogni `tr('…')`, `rich('…')` o `mark('…')` scritto per esteso) e dal manifesto dei brani.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const SRC = join(process.cwd(), 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

/** Testi scritti nel codice, nell'ordine in cui si incontrano. */
export function codeMessages(): string[] {
  const found = new Set<string>();
  for (const file of walk(SRC).sort()) {
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && /^(tr|rich|mark)$/.test(node.expression.text)) {
        const first = node.arguments[0];
        if (first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) found.add(first.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return [...found];
}

/** Titoli, autori, fonti e descrizioni dei brani: stanno nei manifesti, non nel codice. */
export function manifestMessages(): string[] {
  const found = new Set<string>();
  const packs = join(SRC, 'content', 'packs');
  for (const pack of readdirSync(packs)) {
    const manifest = JSON.parse(readFileSync(join(packs, pack, 'manifest.json'), 'utf8')) as { name?: string; pieces: Array<Record<string, unknown>> };
    if (manifest.name) found.add(manifest.name);
    for (const piece of manifest.pieces) {
      for (const key of ['title', 'author', 'source', 'license', 'arrangement', 'description']) {
        const value = piece[key];
        if (typeof value === 'string' && value.trim()) found.add(value);
      }
    }
  }
  return [...found];
}

/** I testi scritti per esteso dentro `tr('…')` in un pezzo di codice. */
function literals(node: ts.Node): string[] {
  const found: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'tr') {
      const first = n.arguments[0];
      if (first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) found.push(first.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

/**
 * Pulsanti e link che hanno sia un testo che si vede sia un `aria-label`. Chi usa i comandi vocali
 * dice il testo che vede: in ogni lingua il nome letto dai lettori di schermo deve contenerlo
 * (WCAG 2.5.3), e una traduzione che cambia l'ordine delle parole può romperlo senza che si noti.
 */
export function labelledButtons(): Array<{ where: string; visible: string[]; label: string[] }> {
  const out: Array<{ where: string; visible: string[]; label: string[] }> = [];
  for (const file of walk(SRC).sort()) {
    if (!file.endsWith('.tsx')) continue;
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node): void => {
      if (ts.isJsxElement(node) && /^(button|a|summary)$/.test(node.openingElement.tagName.getText())) {
        const attr = node.openingElement.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === 'aria-label');
        if (attr && ts.isJsxAttribute(attr) && attr.initializer) {
          const label = literals(attr.initializer);
          const visible = node.children
            .filter((c) => ts.isJsxExpression(c) || (ts.isJsxElement(c) && !/visually-hidden|aria-hidden/.test(c.openingElement.getText())))
            .flatMap(literals);
          if (label.length > 0 && visible.length > 0) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
            out.push({ where: `${file.slice(SRC.length + 1)}:${line + 1}`, visible, label });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return out;
}

export function allMessages(): string[] {
  return [...new Set([...codeMessages(), ...manifestMessages()])];
}

export function readLocale(id: string): Record<string, string> {
  return JSON.parse(readFileSync(join(SRC, 'i18n', 'locales', `${id}.json`), 'utf8')) as Record<string, string>;
}

export function localeIds(): string[] {
  return readdirSync(join(SRC, 'i18n', 'locales'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''))
    .sort();
}

const placeholders = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join(',');

/** Che cosa non va in una lingua: testi mancanti, testi che non servono più, segnaposto diversi. */
export function checkLocale(messages: readonly string[], catalog: Record<string, string>): { missing: string[]; obsolete: string[]; broken: string[] } {
  const known = new Set(messages);
  return {
    missing: messages.filter((m) => catalog[m] === undefined),
    obsolete: Object.keys(catalog).filter((k) => !known.has(k)),
    broken: messages.filter((m) => catalog[m] !== undefined && placeholders(catalog[m]) !== placeholders(m)),
  };
}

// Avviato come comando con vite-node (e non importato dai test): gli argomenti sono quelli dopo il comando.
if (/vite-node/.test(process.argv[1] ?? '')) {
  const messages = allMessages();
  const only = process.argv.slice(2).find((a) => a !== '--');
  if (only === '--list') {
    console.log(JSON.stringify(messages, null, 0));
  } else if (only) {
    for (const m of checkLocale(messages, readLocale(only)).missing) console.log(m);
  } else {
    console.log(`${messages.length} testi da tradurre`);
    for (const id of localeIds()) {
      const r = checkLocale(messages, readLocale(id));
      console.log(`${id}: mancano ${r.missing.length}, superflui ${r.obsolete.length}, segnaposto diversi ${r.broken.length}`);
    }
  }
}
