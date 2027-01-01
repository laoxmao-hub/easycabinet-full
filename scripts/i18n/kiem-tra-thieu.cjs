/**
 * Liệt kê chuỗi tiếng Việt trong giao diện (src/) chưa có bản dịch tiếng Anh ở src/lib/i18n/enDict.ts.
 *   node scripts/i18n/kiem-tra-thieu.cjs            → in danh sách thiếu
 *   node scripts/i18n/kiem-tra-thieu.cjs thieu.tsv  → ghi ra file "loai<TAB>chuoi" để dịch rồi bổ sung vào enDict.ts
 * Chuỗi cố định → thêm vào DICT ("tiếng Việt": "English"); chuỗi có phần động (template `...${x}...`) → thêm vào TPL
 * dạng ["Đã thêm {} vào {}", "Added {} to {}"] ({} theo thứ tự, hoặc {1} {2} khi đổi thứ tự).
 */
const ts = require('typescript');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../../src');
const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const norm = s => s.replace(/\s+/g, ' ').trim();
const dictSrc = fs.readFileSync(path.join(root, 'lib/i18n/enDict.ts'), 'utf8');
const json = (name) => JSON.parse(dictSrc.split(`export const ${name}`)[1].replace(/^[^=]*=\s*/, '').replace(/;\s*(export[\s\S]*)?$/, '').replace(/,(\s*[}\]])\s*$/, '$1'));
const DICT = json('DICT'), TPL = json('TPL');
const coDict = new Set(Object.keys(DICT).map(k => norm(k).toLowerCase()));
const trans = fs.readFileSync(path.join(root, 'lib/translate.ts'), 'utf8');
for (const m of trans.matchAll(/'((?:[^'\\]|\\.)*)':\s*\{\s*vi:/g)) coDict.add(norm(m[1]).toLowerCase());
const coTpl = new Set(TPL.map(([k]) => k));
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (!['preview', 'i18n'].includes(f)) walk(p); } else if (/\.(tsx?|jsx?)$/.test(f) && !/translate\.ts$/.test(f)) files.push(p); } })(root);
const thieu = new Map();
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, /x$/.test(f) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = n => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isCallExpression(n) && /console\.(log|error|warn)/.test(n.expression.getText(sf))) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) {
      const t = norm(n.text); if (t && VI.test(t) && !coDict.has(t.toLowerCase()) && !/[{};]\s*$/.test(t)) thieu.set('e\t' + t, path.relative(root, f));
    }
    if (ts.isTemplateExpression(n)) {
      const k = [n.head.text, ...n.templateSpans.map(x => x.literal.text)].map(p => p.replace(/\s+/g, ' ')).join('{}').trim();
      if (VI.test(k) && !coTpl.has(k)) thieu.set('t\t' + k, path.relative(root, f));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
const ds = [...thieu.entries()].map(([k, f]) => `${k}\t${f}`);
if (process.argv[2]) { fs.writeFileSync(process.argv[2], ds.join('\n')); console.log(`Đã ghi ${ds.length} chuỗi thiếu vào ${process.argv[2]}`); }
else { ds.forEach(x => console.log(x)); console.log(`\n${ds.length} chuỗi chưa có bản dịch.`); }
