import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const publicDir = path.join(projectRoot, 'public');
const outputFile = path.join(projectRoot, 'src', 'assets', 'manifest.generated.ts');

function walkDir(dirPath, basePublicDir, results = []) {
  if (!fs.existsSync(dirPath)) return results;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, basePublicDir, results);
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      const relPosix = path.relative(basePublicDir, fullPath).split(path.sep).join('/');
      results.push({
        path: `/${relPosix}`,
        relativePath: relPosix,
        name: entry.name,
        ext: path.extname(entry.name).toLowerCase(),
        sizeBytes: stat.size,
      });
    }
  }
  return results;
}

const files = walkDir(publicDir, publicDir);

const header = `/**
 * FILE INI DIHASILKAN SECARA OTOMATIS oleh scripts/generate-manifest.mjs.
 * Jangan edit manual; jalankan "npm run gen:manifest" setelah menambah/menghapus file di public/.
 */

export interface PublicAssetEntry {
  path: string;
  relativePath: string;
  name: string;
  ext: string;
  sizeBytes: number;
}

export const GENERATED_AT = ${JSON.stringify(new Date().toISOString())};

export const PUBLIC_ASSET_MANIFEST: readonly PublicAssetEntry[] = ${JSON.stringify(files, null, 2)};
`;

fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(outputFile, header, 'utf8');
console.log(`Generated ${outputFile} with ${files.length} file(s) from public/.`);
