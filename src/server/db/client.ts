import { neonConfig } from '@neondatabase/serverless';
import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaClient } from '@prisma/client';

// Serverless-friendly Neon configuration for Vercel Edge/Node functions
if (typeof WebSocket !== 'undefined') {
  neonConfig.webSocketConstructor = WebSocket;
}

declare global {
  // eslint-disable-next-line no-var
  var __drivoraPrisma: PrismaClient | undefined;
}

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && url.startsWith('postgres'));
}

export function getPrismaClient(): PrismaClient {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is not configured.');
  }

  if (globalThis.__drivoraPrisma) {
    return globalThis.__drivoraPrisma;
  }

  const connectionString = process.env.DATABASE_URL!.trim();
  const adapter = new PrismaNeon({ connectionString });
  const client = new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  globalThis.__drivoraPrisma = client;

  return client;
}
