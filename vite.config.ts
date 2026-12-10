import {defineConfig} from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {input: {challenge: 'index.html', diagnostic: 'pose-diagnostic.html'}},
  },
});
