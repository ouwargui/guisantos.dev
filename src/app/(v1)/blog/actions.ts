'use server';

import {checkBotId} from 'botid/server';
import {Resend} from 'resend';
import {z} from 'zod';
import {NewsletterWelcomeEmailTemplate} from '@/components/newsletter-welcome-email-template';
import {db} from '@/lib/db';
import {allowNewsletterSignup} from '@/lib/newsletter-rate-limit';
import {newsletter} from '@/lib/schema';

const resend = new Resend(process.env.RESEND_API_KEY);
const signupEmail = z.tuple([
  z.string().trim().toLowerCase().max(254).pipe(z.email()),
]);

type SignupState =
  | 'idle'
  | 'subscribed'
  | 'invalid-email'
  | 'rate-limited'
  | 'error';

export async function subscribeToNewsletter(
  _prevState: SignupState,
  formData: FormData,
): Promise<SignupState> {
  if (!(formData instanceof FormData)) return 'invalid-email';

  // Silently discard submissions that filled the hidden honeypot.
  if (formData.getAll('website').some(Boolean)) return 'subscribed';

  const result = signupEmail.safeParse(formData.getAll('email'));
  if (!result.success) return 'invalid-email';
  const [email] = result.data;

  try {
    const {isBot} = await checkBotId({advancedOptions: {checkLevel: 'basic'}});
    if (isBot !== false) return 'error';
    if (!(await allowNewsletterSignup())) return 'rate-limited';

    const [created] = await db
      .insert(newsletter)
      .values({email})
      .onConflictDoNothing({target: newsletter.email})
      .returning({id: newsletter.id});

    if (!created) return 'subscribed';
  } catch {
    console.error('Newsletter signup failed');
    return 'error';
  }

  // The subscription is already saved, even if the welcome email fails.
  try {
    const {error} = await resend.emails.send({
      from: 'Guilherme Santos <me@guisantos.dev>',
      to: email,
      subject: 'Welcome to my newsletter!',
      react: NewsletterWelcomeEmailTemplate(),
    });
    if (error) console.error('Newsletter welcome email failed', error.name);
  } catch {
    console.error('Newsletter welcome email failed');
  }

  return 'subscribed';
}
