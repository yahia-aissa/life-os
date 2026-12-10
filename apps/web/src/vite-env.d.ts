/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "hosted" when built for a claude.ai page (memory routing, platform capabilities) */
  readonly VITE_TARGET?: string;
}
