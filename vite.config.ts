import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative paths, so the site works under /repo-name/ on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
})
