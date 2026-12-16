// 管理憑證只放在這個模組的記憶體變數：
// 同一次開啟頁面可以沿用，重新整理就消失。
// 不可寫進 localStorage、sessionStorage、網址、log 或錯誤訊息。
let credential = '';

export function getAdminCredential(): string {
  return credential;
}

export function setAdminCredential(value: string): void {
  credential = value;
}

export function clearAdminCredential(): void {
  credential = '';
}
