import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => mode === 'content' ? {
  publicDir: false,
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/content.ts', name: 'PutItBack', formats: ['iife'], fileName: () => 'content.js' },
  },
} : {
  build: {
    rollupOptions: {
      input: { popup: 'popup.html', background: 'src/background.ts' },
      output: { entryFileNames: '[name].js' },
    },
  },
});
