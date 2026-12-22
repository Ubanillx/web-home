import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

export type LanSubnet = {
  subnet: string
  address: string
  name: string
}

export type LanSiteMeta = {
  url: string
  host: string
  title: string
  favicon?: string
  embeddable: boolean
  group: string
  status: number
}

export declare const DEFAULT_PORTS: number[]
export declare function isPrivateIpv4(ip: string): boolean
export declare function isAllowedLanHost(hostname: string): boolean
export declare function detectLocalSubnets(): LanSubnet[]
export declare function parseSubnet(input: string): string[]
export declare function parsePorts(input?: string | null): number[]
export declare function extractHtmlMeta(
  html: string,
  finalUrl: string,
): { title: string; iconUrl: string }
export declare function isEmbeddable(
  headers: Record<string, string | string[] | undefined>,
): boolean
export declare function inferGroup(title: string, url: string): string
export declare function fetchSiteMeta(
  rawUrl: string,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<LanSiteMeta>
export declare function probeWebEndpoint(
  host: string,
  port: number,
  options?: { tcpTimeoutMs?: number; httpTimeoutMs?: number; signal?: AbortSignal },
): Promise<LanSiteMeta | null>
export declare function fetchLanFavicon(
  targetUrl: string,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<{ contentType: string; body: Buffer } | null>
export declare function handleLanRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<boolean>
export declare function lanScannerPlugin(): Plugin
