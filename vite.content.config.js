import { defineConfig } from 'vite'

// o script que roda dentro do WhatsApp precisa ser um arquivo único, sem "import"
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-extension',
    emptyOutDir: false,
    lib: { entry: 'extension/content.js', formats: ['iife'], name: 'crmContent', fileName: () => 'content.js' },
  },
})
