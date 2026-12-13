import {defineConfig} from 'vite';import {resolve} from 'node:path';
// /live と /admin を別ページとしてビルドする(マルチページ構成)
export default defineConfig({build:{rollupOptions:{input:{main:resolve('index.html'),live:resolve('live/index.html'),admin:resolve('admin/index.html')}}}});
