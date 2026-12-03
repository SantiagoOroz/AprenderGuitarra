import { defineConfig } from 'vite';
import { alphaTab } from '@coderline/alphatab-vite';

// base './' so the build works under any sub-path (GitHub Pages: /<repo>/).
export default defineConfig({
  base: './',
  plugins: [alphaTab()],
});
