// Thin layer over Tauri APIs with browser fallbacks, so the same UI also runs as the server's web UI.
import { invoke } from "@tauri-apps/api/core";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function openExternal(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  if (isTauri) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

/** Save dialog + write. Returns the chosen path (desktop) or true (browser download); null if cancelled. */
export async function saveTextFile(defaultName: string, content: string, ext = "json"): Promise<string | true | null> {
  if (isTauri) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({ defaultPath: defaultName, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return null;
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    await writeTextFile(path, content);
    return path;
  }
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: defaultName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export interface PickedFile {
  name: string;
  path?: string;
  text?: string;
}

/** Native open dialog. Text files are read; for .db files only the path is returned. */
export async function pickFile(extensions: string[]): Promise<PickedFile | null> {
  if (isTauri) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({ multiple: false, directory: false, filters: [{ name: extensions.join(", "), extensions }] });
    if (!path || Array.isArray(path)) return null;
    const name = path.split(/[\\/]/).pop() ?? path;
    if (name.toLowerCase().endsWith(".json")) {
      const { readTextFile } = await import("@tauri-apps/plugin-fs");
      return { name, path, text: await readTextFile(path) };
    }
    return { name, path };
  }
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: extensions.map((e) => `.${e}`).join(",") });
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, text: f.name.endsWith(".json") ? await f.text() : undefined } : null);
    };
    input.click();
  });
}

/** Lets the user pick a small image and returns it as a data URL (custom provider logos). */
export function pickImageDataUrl(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/png,image/jpeg,image/webp,image/svg+xml" });
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f || f.size > 200_000) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(f);
    };
    input.click();
  });
}

export async function notify(title: string, body: string) {
  if (isTauri) {
    const n = await import("@tauri-apps/plugin-notification");
    let granted = await n.isPermissionGranted();
    if (!granted) granted = (await n.requestPermission()) === "granted";
    if (granted) n.sendNotification({ title, body });
    return;
  }
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") await Notification.requestPermission();
  if (Notification.permission === "granted") new Notification(title, { body, icon: "/logo.svg" });
}

// Session tokens: Windows Credential Manager on desktop, localStorage in the browser.
const TOKEN_KEY = "subzero.token";
export async function getToken(): Promise<string | null> {
  return isTauri ? invoke<string | null>("secret_get", { key: TOKEN_KEY }) : localStorage.getItem(TOKEN_KEY);
}
export async function setToken(token: string | null) {
  if (isTauri) {
    if (token) await invoke("secret_set", { key: TOKEN_KEY, value: token });
    else await invoke("secret_delete", { key: TOKEN_KEY });
    return;
  }
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function autostart(enable?: boolean): Promise<boolean> {
  if (!isTauri) return false;
  const a = await import("@tauri-apps/plugin-autostart");
  if (enable === true) await a.enable();
  if (enable === false) await a.disable();
  return a.isEnabled();
}
