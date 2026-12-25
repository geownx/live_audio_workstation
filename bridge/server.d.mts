import type { IncomingMessage } from 'node:http'
export const PORT: number
export function permits(buses: number[] | null, addr: string, tags: string): boolean
export function isLocalIp(ip: string): boolean
export function head(buf: Buffer): { addr: string; tags: string; rest: number } | null
export function startBridge(o: { root: string; port?: number; host?: string; x32Port?: number; testRemote?: (req: IncomingMessage) => boolean }): Promise<{ port: number; url: string; close(): Promise<void> }>
