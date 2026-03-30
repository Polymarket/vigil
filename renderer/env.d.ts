/// <reference types="vite/client" />

declare module "*.css" {}

interface ImportMetaEnv {
  readonly VITE_CONVEX_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface ElectronAPI {
  storeSession: (token: string) => Promise<void>;
  getSession: () => Promise<string | null>;
  clearSession: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
}

interface Window {
  electronAPI: ElectronAPI;
}
