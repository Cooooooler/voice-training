import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

/**
 * 打包后渲染进程走 file://，响应头拦不到，CSP 只能写进 HTML 的 <meta>；
 * 开发期同一个 meta 也必须生效，所以放宽只针对 dev server 这一种 ctx。
 * 除 style-src 的 'unsafe-inline'（antd cssinjs / Tailwind 注入 <style>）与
 * media-src / connect-src 的 blob:（录音试听与 wavesurfer 读取 objectURL）外，
 * 全部锁到本进程自己的资源。script-src 必须放开 'unsafe-eval' 与
 * 'wasm-unsafe-eval'：essentia.js 的 Emscripten/embind 运行时用 new Function
 * 生成调用器，WebAssembly 实例化也需要单独的 wasm 许可。
 */
const CSP_BASE = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "worker-src 'self'",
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
            ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' blob: ws: http://localhost:*"
            : "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' blob:",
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

const ESSENTIA_RUNTIME_FILES = [
  'essentia.js-core.es.js',
  'essentia-wasm.es.js',
];
const ESSENTIA_DIST = fileURLToPath(
  new URL('./node_modules/essentia.js/dist/', import.meta.url),
);

/**
 * essentia.js 的 Emscripten ESM 产物被 Rolldown 打进 worker 后，embind 调用会抛异常，
 * 所以按原始同源静态文件提供：dev 由中间件直出，build 拷到 out/renderer/essentia/。
 */
function essentiaRuntimePlugin(): Plugin {
  return {
    name: 'vt-essentia-runtime',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        const name = url.startsWith('/essentia/')
          ? url.slice('/essentia/'.length)
          : '';
        if (!ESSENTIA_RUNTIME_FILES.includes(name)) return next();
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.end(readFileSync(join(ESSENTIA_DIST, name)));
      });
    },
    writeBundle(options) {
      if (!options.dir) return;
      const target = join(options.dir, 'essentia');
      mkdirSync(target, { recursive: true });
      for (const name of ESSENTIA_RUNTIME_FILES) {
        copyFileSync(join(ESSENTIA_DIST, name), join(target, name));
      }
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
    // essentia.js 的 Emscripten 产物按 ES module 语义运行；worker 保持 ESM 输出，
    // 避免被包进 IIFE 后 embind 的调用器失效。
    worker: { format: 'es' },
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
      essentiaRuntimePlugin(),
    ],
  },
});
