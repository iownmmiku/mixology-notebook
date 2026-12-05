export type DesktopRequest = {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  redirect: 'follow' | 'error';
};
export type DesktopResponse =
  | { ok: true; status: number; body: string }
  | { ok: false; error: 'timeout' | 'network' | 'invalid' };
type DesktopBridge = { request(options: DesktopRequest): Promise<DesktopResponse> };

/** Present only inside the Windows desktop app (electron/preload.cjs). */
export function desktopBridge(): DesktopBridge | undefined {
  return (globalThis as { desktop?: DesktopBridge }).desktop;
}
