import {defineConfig} from 'vite';

export default defineConfig(({mode}) => ({
  build: {
    copyPublicDir: mode !== 'deployment',
    rollupOptions: {input: mode === 'deployment' ? {challenge: 'index.html'} : {challenge: 'index.html', diagnostic: 'pose-diagnostic.html'}},
  },
}));
