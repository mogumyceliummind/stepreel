import { defineConfig } from 'vite';
import { pwa } from './vite.pwa';

// 相對路徑,放在 GitHub Pages 的子路徑(/stepreel/)也能載入(D-0008 第 6 點)
// 首頁是錄製頁,m1.html 是 M1 實測頁(D-0013 第 4 點),player.html 是播放元件的試播頁(D-0015)
// watch/ 是可安裝的影片播放器(D-0023)
// 播放元件本身另外打包成 dist/step-reel.js(vite.player.config.ts)
// 錄製頁可安裝成 PWA:public/ 放 manifest 與圖示,sw.js 由 vite.pwa.ts 產生(D-0022)
export default defineConfig({
  base: './',
  plugins: [pwa()],
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: { main: 'index.html', m1: 'm1.html', player: 'player.html', watch: 'watch/index.html' },
    },
  },
});
