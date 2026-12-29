import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {sql} from 'drizzle-orm';
import {drizzle} from 'drizzle-orm/pglite';
import {migrate} from 'drizzle-orm/pglite/migrator';
import {newsletterSignupLimits as limits, newsletter} from '@/lib/schema';

const client = new PGlite();
const db = drizzle(client);
const headers = new Headers();
const checkBotId = mock(async () => ({isBot: false}));
const send = mock(async () => ({error: null}));

mock.module('@/lib/db', () => ({db}));
mock.module('next/headers', () => ({headers: async () => headers}));
mock.module('botid/server', () => ({checkBotId}));
mock.module('resend', () => ({
  Resend: class {
    emails = {send};
  },
}));

const {subscribeToNewsletter} = await import('@/app/(v1)/blog/actions');
const previousKey = process.env.NEWSLETTER_API_KEY;

beforeAll(async () => {
  process.env.NEWSLETTER_API_KEY = 'test-key';
  await migrate(db, {migrationsFolder: './drizzle'});
});

afterAll(async () => {
  if (previousKey === undefined) delete process.env.NEWSLETTER_API_KEY;
  else process.env.NEWSLETTER_API_KEY = previousKey;
  await client.close();
});

beforeEach(async () => {
  await db.delete(newsletter);
  await db.delete(limits);
  headers.set('x-vercel-forwarded-for', '192.0.2.1');
  checkBotId.mockClear();
  send.mockClear();
});

function signup(...emails: (string | File)[]) {
  const form = new FormData();
  form.set('website', '');
  for (const email of emails) form.append('email', email);
  return subscribeToNewsletter('idle', form);
}

test('a filled honeypot returns success without verification, writes or mail', async () => {
  const form = new FormData();
  form.set('email', 'bot@example.org');
  form.set('website', 'https://example.org');
  expect(await subscribeToNewsletter('idle', form)).toBe('subscribed');

  form.set('website', '');
  form.append('website', 'https://example.org');
  expect(await subscribeToNewsletter('idle', form)).toBe('subscribed');
  expect(checkBotId).not.toHaveBeenCalled();
  expect(await db.select().from(limits)).toHaveLength(0);
  expect(await db.select().from(newsletter)).toHaveLength(0);
  expect(send).not.toHaveBeenCalled();
});

test('rejects missing, invalid, oversized, file and multiple email inputs', async () => {
  expect(await signup()).toBe('invalid-email');
  expect(await signup('  ')).toBe('invalid-email');
  expect(await signup('abc')).toBe('invalid-email');
  expect(await signup('a@example.org,b@example.org')).toBe('invalid-email');
  expect(await signup('a@example.org', 'b@example.org')).toBe('invalid-email');
  expect(await signup(new File([], 'a@example.org'))).toBe('invalid-email');
  expect(await signup(`${'x'.repeat(250)}@example.org`)).toBe('invalid-email');
  expect(checkBotId).not.toHaveBeenCalled();
  expect(await db.select().from(newsletter)).toHaveLength(0);
  expect(send).not.toHaveBeenCalled();
});

test('blocks bots before writing to the database or sending mail', async () => {
  checkBotId.mockResolvedValueOnce({isBot: true});
  expect(await signup('bot@example.org')).toBe('error');
  expect(checkBotId).toHaveBeenCalledWith({
    advancedOptions: {checkLevel: 'basic'},
  });
  expect(await db.select().from(limits)).toHaveLength(0);
  expect(await db.select().from(newsletter)).toHaveLength(0);
  expect(send).not.toHaveBeenCalled();
});

test('fails closed if verification fails or the trusted IP is unavailable', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  try {
    checkBotId.mockRejectedValueOnce(new Error('Verification failed'));
    expect(await signup('unverified@example.org')).toBe('error');
    headers.delete('x-vercel-forwarded-for');
    headers.set('x-forwarded-for', '192.0.2.2');
    expect(await signup('unknown@example.org')).toBe('error');
    expect(await db.select().from(limits)).toHaveLength(0);
    expect(await db.select().from(newsletter)).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  } finally {
    headers.delete('x-forwarded-for');
    log.mockRestore();
  }
});

test('normalizes concurrent duplicate signups and sends only once', async () => {
  const states = await Promise.all([
    signup(' Reader+blog@EXAMPLE.org '),
    signup('reader+blog@example.org'),
  ]);
  expect(states).toEqual(['subscribed', 'subscribed']);
  expect(await db.select().from(newsletter)).toHaveLength(1);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({to: 'reader+blog@example.org'}),
  );
});

test('allows three attempts per IP, including concurrent attempts, then resets', async () => {
  const states = await Promise.all(
    Array.from({length: 8}, (_, i) => signup(`reader${i}@example.org`)),
  );
  expect(states.filter((state) => state === 'rate-limited')).toHaveLength(5);
  expect(await db.select().from(newsletter)).toHaveLength(3);
  expect(send).toHaveBeenCalledTimes(3);
  const [limit] = await db.select().from(limits);
  expect(limit.ipHash).toMatch(/^[a-f0-9]{64}$/);
  expect(limit.attempts).toBe(3);
  expect(limit.expiresAt.getTime() - Date.now()).toBeWithin(590_000, 601_000);

  headers.set('x-vercel-forwarded-for', '2001:db8::1');
  expect(await signup('other@example.org')).toBe('subscribed');
  headers.set('x-vercel-forwarded-for', '192.0.2.1');
  expect(await signup('later@example.org')).toBe('rate-limited');
  await db.update(limits).set({expiresAt: sql`now() - interval '1 second'`});
  expect(await signup('later@example.org')).toBe('subscribed');
  expect(await db.select().from(limits)).toHaveLength(1);
  expect(send).toHaveBeenCalledTimes(5);
});
