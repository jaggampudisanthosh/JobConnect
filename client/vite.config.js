import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router)/ },
            { name: 'vendor-socket', test: /node_modules[\\/]socket\.io-client|engine\.io-client/ },
            { name: 'vendor-icons', test: /node_modules[\\/]lucide-react/ },
          ],
        },
      },
    },
  },
});
