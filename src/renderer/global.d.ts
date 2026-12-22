import type { ApiMira } from '../shared/ipc'

declare global {
  interface Window {
    readonly api: ApiMira
  }
}

export {}
