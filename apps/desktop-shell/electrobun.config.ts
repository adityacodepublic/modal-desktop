import type { ElectrobunConfig } from "electrobun";

export default {
  app: {
    name: "Modal Desktop",
    identifier: "com.adu.modal.desktop",
    version: "0.1.0",
  },
  build: {
    bun: {
      entrypoint: "src/bun/index.ts",
    },
    copy: {
      "../modal-client/dist/index.html": "views/mainview/index.html",
      "../modal-client/dist/assets": "views/mainview/assets",
      "../modal-client/dist/icons": "views/mainview/icons",
      "../modal-client/dist/manifest.json": "views/mainview/manifest.json",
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
    },
  },
} satisfies ElectrobunConfig;
