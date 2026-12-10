// 回执变更事件总线：刻意保持零业务依赖，入口与懒加载视图都能安全引用。
const RECEIPT_EVENT = 'pipeline-patrol:receipts-changed'

export function emitReceiptsChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(RECEIPT_EVENT))
  }
}

export function onReceiptsChanged(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => undefined
  }
  const handler = () => listener()
  window.addEventListener(RECEIPT_EVENT, handler)
  return () => window.removeEventListener(RECEIPT_EVENT, handler)
}
