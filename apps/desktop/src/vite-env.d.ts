/// <reference types="vite/client" />

declare module "@lifesos/tokens";

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  lifesos?: {
    platform: string;
    mockMode: boolean;
    apiBase?: string;
    kiosk?: boolean;
    fullscreen?: boolean;
  };
}
