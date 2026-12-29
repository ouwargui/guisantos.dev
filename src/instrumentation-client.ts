import {initBotId} from 'botid/client/core';

initBotId({
  // Next.js submits the newsletter Server Action to the page hosting the form.
  protect: [
    {path: '/blog', method: 'POST', advancedOptions: {checkLevel: 'basic'}},
  ],
});
