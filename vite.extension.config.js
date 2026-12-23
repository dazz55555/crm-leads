import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const from = (p) => resolve(import.meta.dirname, p)

// painel lateral e serviço em segundo plano
export default defineConfig({
  root: 'extension',
  envDir: from('.'),
  base: './',
  plugins: [react()],
  build: {
    outDir: '../dist-extension',
    emptyOutDir: true,
    modulePreload: false, // o ajuste de preload usa "document", que não existe em segundo plano
    rollupOptions: {
      input: { panel: from('extension/panel.html'), background: from('extension/background.js') },
      output: { entryFileNames: (c) => (c.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js') },
    },
  },
})
