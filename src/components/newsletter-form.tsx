'use client';
import {useActionState, useState} from 'react';
import {subscribeToNewsletter} from '@/app/(v1)/blog/actions';

const messages = {
  'invalid-email': 'Enter a valid email address.',
  'rate-limited': 'Too many attempts. Please try again in 10 minutes.',
  error: 'Couldn’t complete your signup. Please try again later.',
};

export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState(false);
  const [state, subscribe, isPending] = useActionState(
    subscribeToNewsletter,
    'idle',
  );

  if (state === 'subscribed') {
    return (
      <output className="flex bg-foreground font-medium text-background p-2 rounded-xl border border-foreground transition-transform w-full h-12 items-center justify-center">
        Thanks!
      </output>
    );
  }

  const error =
    state === 'idle' || isPending || (editing && state === 'invalid-email')
      ? null
      : messages[state];
  return (
    <form action={subscribe} onSubmit={() => setEditing(false)}>
      <input
        type="text"
        name="website"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        autoComplete="off"
      />
      <div className="flex justify-start items-center">
        <input
          className="bg-muted text-foreground p-2 rounded-r-none rounded-l-xl border-y border-l border-foreground outline-none w-full h-12"
          type="email"
          name="email"
          placeholder="Email address"
          aria-label="Email address"
          aria-invalid={Boolean(error) && state === 'invalid-email'}
          aria-describedby={error ? 'newsletter-error' : undefined}
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setEditing(true);
          }}
          required
          maxLength={254}
          disabled={isPending}
        />
        <button
          className="flex bg-foreground font-medium text-background p-2 rounded-e-xl border-y border-r border-foreground transition-transform w-28 md:w-36 h-12 items-center justify-center"
          type="submit"
          disabled={isPending}
        >
          Subscribe
        </button>
      </div>
      {error && (
        <p id="newsletter-error" role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
    </form>
  );
}
