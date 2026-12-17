import { Redis } from '@upstash/redis';
import { metric } from '@vercel/functions';
import { NextRequest, NextResponse } from 'next/server';

const SLUG_PATTERN = /^[a-zA-Z0-9_-]{1,120}$/;

let cachedRedis: Redis | null | undefined;

function getRedis(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;

  const url =
    process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    cachedRedis = null;
    return null;
  }

  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const startedAt = performance.now();
  try {
    const { slug } = await params;
    if (!SLUG_PATTERN.test(slug)) {
      return NextResponse.json({ views: 0 }, { status: 400 });
    }

    const redis = getRedis();
    if (!redis) {
      metric('views.redis.requests', 1, { method: 'GET', outcome: 'unconfigured' });
      return NextResponse.json({ views: 0, configured: false });
    }

    const views = await redis.get<number>(`views:${slug}`);
    metric('views.redis.requests', 1, { method: 'GET', outcome: 'success' });
    return NextResponse.json({ views: views ?? 0, configured: true });
  } catch (error) {
    metric('views.redis.requests', 1, { method: 'GET', outcome: 'error' });
    console.error('Failed to get views:', error);
    return NextResponse.json({ views: 0 }, { status: 500 });
  } finally {
    metric('views.redis.duration_ms', performance.now() - startedAt, { method: 'GET' });
  }
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const startedAt = performance.now();
  try {
    const { slug } = await params;
    if (!SLUG_PATTERN.test(slug)) {
      return NextResponse.json({ views: 0 }, { status: 400 });
    }

    const redis = getRedis();
    if (!redis) {
      metric('views.redis.requests', 1, { method: 'POST', outcome: 'unconfigured' });
      return NextResponse.json({ views: 1, configured: false });
    }

    const views = await redis.incr(`views:${slug}`);
    metric('views.redis.requests', 1, { method: 'POST', outcome: 'success' });
    return NextResponse.json({ views, configured: true });
  } catch (error) {
    metric('views.redis.requests', 1, { method: 'POST', outcome: 'error' });
    console.error('Failed to increment views:', error);
    return NextResponse.json({ views: 0 }, { status: 500 });
  } finally {
    metric('views.redis.duration_ms', performance.now() - startedAt, { method: 'POST' });
  }
}
