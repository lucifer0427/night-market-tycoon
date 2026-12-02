import { defineConfig } from 'vite';

export default defineConfig({
  base: '/night-market-tycoon/',
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
