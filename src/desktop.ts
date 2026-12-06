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
/** A streamed request ends with the status only; an error status or a body that
 *  is not an event stream comes back whole, as with `request`. */
export type DesktopStreamResponse =
  | { ok: true; status: number }
  | { ok: true; status: number; body: string; contentType: string }
  | { ok: false; error: 'timeout' | 'network' | 'invalid' | 'aborted' };
type DesktopBridge = {
  request(options: DesktopRequest): Promise<DesktopResponse>;
  /** Hands each piece of the response body to `onChunk` as it arrives. */
  stream?(
    options: DesktopRequest,
    onChunk: (text: string) => void,
  ): { done: Promise<DesktopStreamResponse>; cancel(): void };
  /** The API key, encrypted by Windows (Electron safeStorage) in the app's data folder. */
  secret?: {
    get(): Promise<string | null>;
    set(key: string): Promise<boolean>;
    remove(): Promise<void>;
  };
};

/** Present only inside the Windows desktop app (electron/preload.cjs). */
export function desktopBridge(): DesktopBridge | undefined {
  return (globalThis as { desktop?: DesktopBridge }).desktop;
}
