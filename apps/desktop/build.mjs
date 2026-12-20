// รวมโค้ด main/preload (รวมเครื่องตัดต่อจาก packages/pipeline) เป็นไฟล์เดียวต่อชิ้น แล้วคัดลอกหน้าจอที่ build แล้ว
import { build } from 'esbuild';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
rmSync(dist, { recursive: true, force: true });

const common = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], sourcemap: false, logLevel: 'warning' };
await build({ ...common, entryPoints: [join(here, 'src/main.ts')], outfile: join(dist, 'main.cjs') });
await build({ ...common, entryPoints: [join(here, 'src/preload.ts')], outfile: join(dist, 'preload.cjs') });

const ui = join(here, '../desktop-ui/dist');
if (!existsSync(join(ui, 'studio.html'))) throw new Error('ยังไม่ได้ build หน้าจอ: npm run build -w @vehok/desktop-ui');
cpSync(ui, join(dist, 'ui'), { recursive: true });
console.log('bundled → dist/');
