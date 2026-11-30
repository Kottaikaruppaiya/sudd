import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig(() => {
  return {
    root: __dirname,
    publicDir: path.resolve(repoRoot, 'public'),
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(repoRoot, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@orvexa/shared-types': path.resolve(repoRoot, 'packages/shared-types/src/index.ts'),
        '@orvexa/shared-schemas': path.resolve(repoRoot, 'packages/shared-schemas/src/index.ts'),
        '@orvexa/geometry-engine': path.resolve(repoRoot, 'packages/geometry-engine/src/index.ts'),
        '@orvexa/drawing-core': path.resolve(repoRoot, 'packages/drawing-core/src/index.ts'),
        '@orvexa/regulatory-engine': path.resolve(repoRoot, 'packages/regulatory-engine/src/index.ts'),
        '@orvexa/design-contracts': path.resolve(repoRoot, 'packages/design-contracts/src/index.ts'),
      },
    },
    build: {
      outDir: path.resolve(repoRoot, 'dist'),
      emptyOutDir: true,
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
