import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// base relativa: o painel também funciona em uma subpasta, como no GitHub Pages
export default defineConfig({ base: './', plugins: [react()] })
