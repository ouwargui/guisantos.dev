import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {lt, lte, sql} from 'drizzle-orm';
import {headers} from 'next/headers';
import {db} from '@/lib/db';
import {newsletterSignupLimits as limits} from '@/lib/schema';

const MAX_ATTEMPTS = 3;

export async function allowNewsletterSignup() {
  const ip =
    (await headers()).get('x-vercel-forwarded-for') ??
    (process.env.NODE_ENV === 'development' ? '127.0.0.1' : null);
  const secret = process.env.NEWSLETTER_API_KEY;
  if (!ip || !isIP(ip) || !secret) {
    throw new Error('Missing newsletter rate limit configuration');
  }

  const ipHash = createHmac('sha256', secret)
    .update(`newsletter-signup:${ip}`)
    .digest('hex');

  // Clean up expired windows on the next signup, without a scheduled job.
  await db.delete(limits).where(lte(limits.expiresAt, sql`now()`));

  // Postgres checks the limit while holding the row lock, even across instances.
  const [allowed] = await db
    .insert(limits)
    .values({ipHash, expiresAt: sql`now() + interval '10 minutes'`})
    .onConflictDoUpdate({
      target: limits.ipHash,
      set: {attempts: sql`${limits.attempts} + 1`},
      setWhere: lt(limits.attempts, MAX_ATTEMPTS),
    })
    .returning({attempts: limits.attempts});

  return Boolean(allowed);
}
