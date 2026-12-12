import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the built game works from a GitHub Pages sub-folder (/DnD_game/).
  base: './',
  test: {
    passWithNoTests: true,
  },
});
