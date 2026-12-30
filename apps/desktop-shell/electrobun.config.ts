import type { ElectrobunConfig } from "electrobun";

export default {
  app: {
    name: "Openmodal",
    identifier: "com.adu.modal.desktop",
    version: "0.1.0",
  },
  runtime: {
    exitOnLastWindowClosed: false,
  },
  build: {
    bun: {
      entrypoint: "src/bun/index.ts",
    },
    views: {
      setupview: {
        entrypoint: "src/setup-view/setup.ts",
      },
    },
    copy: {
      "src/themes": "themes",
      "../modal-client/dist/index.html": "views/mainview/index.html",
      "../modal-client/dist/assets": "views/mainview/assets",
      "../modal-client/dist/icons": "views/mainview/icons",
      "../modal-client/dist/favicon.ico": "views/mainview/favicon.ico",
      "../modal-client/dist/manifest.json": "views/mainview/manifest.json",
      "../modal-client/public/icons/icon-512x512.png": "views/setupview/logo.png",
      "src/setup-view/index.html": "views/setupview/index.html",
      "src/setup-view/style.css": "views/setupview/style.css",
    },
    mac: {
      bundleCEF: false,
    },
    linux: {
      bundleCEF: false,
    },
    win: {
      bundleCEF: true,
      defaultRenderer: "cef",
      icon: "../modal-client/public/icons/icon-512x512.png",
    },
  },
} satisfies ElectrobunConfig;
