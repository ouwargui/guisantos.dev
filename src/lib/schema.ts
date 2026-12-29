import {
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const newsletter = pgTable('Newsletter', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', {length: 255}).notNull().unique(),
  createdAt: timestamp('createdAt', {mode: 'date'}).defaultNow().notNull(),
});

export const newsletterSignupLimits = pgTable(
  'NewsletterSignupLimit',
  {
    ipHash: varchar('ipHash', {length: 64}).primaryKey(),
    attempts: integer('attempts').default(1).notNull(),
    expiresAt: timestamp('expiresAt', {withTimezone: true}).notNull(),
  },
  (table) => [index('newsletter_limit_expiry').on(table.expiresAt)],
);

export type Newsletter = typeof newsletter.$inferSelect;
export type NewNewsletter = typeof newsletter.$inferInsert;
