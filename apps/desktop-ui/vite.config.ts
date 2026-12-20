import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// base './' เพื่อให้โหลดผ่าน file:// ได้เมื่อห่อด้วย Electron ภายหลัง
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
});
