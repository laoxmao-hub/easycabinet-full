/** Giả lập firebase/app cho chế độ preview. */
import { caiHopThoaiDemo } from "./hopThoaiDemo";
caiHopThoaiDemo();
export function initializeApp(config?: any, name?: string) {
  return { name: name || '[PREVIEW]', options: config || {} };
}
export async function deleteApp(_app?: any) {}
export function getApp() {
  return { name: '[PREVIEW]', options: {} };
}
export function getApps() {
  return [getApp()];
}
