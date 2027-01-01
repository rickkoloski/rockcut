// Kept apart from lib/production.ts, which the Playwright specs import (it
// mustn't load the axios client).

import type { AxiosRequestConfig } from 'axios'
import api from './api'
import { deleteWithCode, withCode } from './acting'

/**
 * D50: the API for one schedule write, with the brewhouse device's staff code
 * in the JSON body (never the URL; D40 DEV qa gap 1). People get `code`
 * undefined and send none. Writes get one from `useActing.run` (the schedule's
 * `flows.write`, the out-of-service dialog).
 */
export const codedApi = (code: string | undefined) => ({
  post: <T = unknown>(url: string, body?: object, config?: AxiosRequestConfig) => api.post<T>(url, withCode(body ?? {}, code), config),
  patch: <T = unknown>(url: string, body?: object, config?: AxiosRequestConfig) => api.patch<T>(url, withCode(body ?? {}, code), config),
  put: <T = unknown>(url: string, body?: object, config?: AxiosRequestConfig) => api.put<T>(url, withCode(body ?? {}, code), config),
  delete: <T = unknown>(url: string, config?: AxiosRequestConfig) => api.delete<T>(url, { ...deleteWithCode(undefined, code), ...config }),
})
export type CodedApi = ReturnType<typeof codedApi>
