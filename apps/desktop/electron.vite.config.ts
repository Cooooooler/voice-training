import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import type { Plugin } from 'vite';

/**
 * 打包后渲染进程走 file://，响应头拦不到，CSP 只能写进 HTML 的 <meta>；
 * 开发期同一个 meta 也必须生效，所以放宽只针对 dev server 这一种 ctx。
 * 除 style-src 的 'unsafe-inline'（antd cssinjs / Tailwind 注入 <style>）与
 * media-src 的 blob:（录音试听用 createObjectURL）外，全部锁到本进程自己的资源。
 */
const CSP_BASE = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
];

function cspPlugin(): Plugin {
  return {
    name: 'vt-csp',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        // @vitejs/plugin-react 在 dev 注入内联 preamble，HMR 还要连 ws：
        // 这两条只在 dev server 存在时放宽，正式构建永远是 'self'
        const policy = [
          ...CSP_BASE,
          ctx.server
            ? "script-src 'self' 'unsafe-inline'; connect-src 'self' ws: http://localhost:*"
            : "script-src 'self'; connect-src 'self'",
        ].join('; ');
        return {
          html,
          tags: [
            {
              tag: 'meta',
              attrs: {
                'http-equiv': 'Content-Security-Policy',
                content: policy,
              },
              injectTo: 'head-prepend' as const,
            },
          ],
        };
      },
    },
  };
}

// 一次配置、三份独立构建（main / preload / renderer），产物各自落进 out/{main,preload,renderer}。
export default defineConfig({
  // 主进程与 preload 把 dependencies 外部化：只有 renderer 才做打包
  main: { plugins: [externalizeDepsPlugin()] },
  preload: { plugins: [externalizeDepsPlugin()] },

  renderer: {
    // renderer 的 Vite root：index.html 与 src/ 都在这里，routesDirectory/generatedRouteTree
    // 是相对这个 root 的路径
    root: 'src/renderer',
    // 开发服务器端口（只影响 pnpm dev 打印的地址，打包后的应用无端口）；
    // 8088 被占用时 Vite 会顺延到 8089/8090，与旧版 server.js 的行为一致
    server: { port: 8088 },
    // Vite 8 直接读 tsconfig 的 paths（@/* → apps/desktop/src/renderer/src/*），
    // 不再手写 resolve.alias
    resolve: { tsconfigPaths: true },
    // React Compiler 走 @vitejs/plugin-react 的 reactCompilerPreset，由 @rolldown/plugin-babel
    // 在 react() 之后执行。插件顺序有讲究：router 插件必须排在 react 前面（它要在 JSX 转换前
    // 改写 route 文件），Tailwind v4 走官方 Vite 插件（不走 PostCSS）
    plugins: [
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: false,
        routesDirectory: './src/routes',
        generatedRouteTree: './src/routeTree.gen.ts',
      }),
      react(),
      babel({
        presets: [reactCompilerPreset()],
      }),
      tailwindcss(),
      cspPlugin(),
    ],
  },
});
