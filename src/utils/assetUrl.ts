declare global {
  interface Window {
    __PLANHOUSE_EMBEDDED_ASSETS__?: Record<string, string>;
  }
}

/**
 * 단일 HTML 번들(오프라인 실행) 시 window.__PLANHOUSE_EMBEDDED_ASSETS__에
 * Base64 Data URI로 내장된 .glb / 이미지 에셋을 우선 반환합니다.
 * 일반 개발 서버(vite dev)에서는 원래 경로를 그대로 반환합니다.
 */
export function resolveAssetUrl(assetPath: string): string {
  if (typeof window !== 'undefined') {
    const embedded = window.__PLANHOUSE_EMBEDDED_ASSETS__?.[assetPath];
    if (embedded) return embedded;
  }
  return assetPath;
}

export function isEmbeddedAsset(assetPath: string): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__PLANHOUSE_EMBEDDED_ASSETS__?.[assetPath]);
}
