/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'node',
    // Generous on purpose: a CI runner under load is several times slower than a quiet machine, and the default 5 s failed sound tests at random.
    testTimeout: 20_000,
  },
});
