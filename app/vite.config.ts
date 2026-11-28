import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  // relative asset paths, so the build works at username.github.io/my-flight-log/ or on a custom domain
  base: './',
  plugins: [react()],
  build: {
    // MapLibre is ~1 MB on its own; keep it in a separate, long-cached chunk
    chunkSizeWarningLimit: 1100,
    rollupOptions: { output: { manualChunks: { maplibre: ['maplibre-gl'] } } },
  },
});
