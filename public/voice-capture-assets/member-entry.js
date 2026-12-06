'use strict';
// Only exchange a Wix-issued ticket here. Never load the recorder before authentication.
(async () => {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const ticket = fragment.get('ticket');
  const panel = document.getElementById('signInPanel');
  const entryStatus = document.getElementById('entryStatus');
  const signInStatus = document.getElementById('signInStatus');

  const showFailure = message => {
    if (signInStatus) signInStatus.textContent = message;
    if (panel) panel.hidden = false;
    if (entryStatus) entryStatus.hidden = true;
  };

  if (!ticket) {
    showFailure('No sign-in ticket reached the recorder. Return to Project X and open Voice Capture again.');
    return;
  }

  fragment.delete('ticket');
  const progress = new URLSearchParams(location.search).get('view') === 'progress' ||
    fragment.get('view') === 'progress';
  const additional = new URLSearchParams(location.search).get('training') === 'additional';
  const destination = location.pathname +
    (additional ? '?training=additional' : progress ? '?view=progress' : '');

  // Remove the one-use ticket from the address bar before making any request.
  history.replaceState(null, '', destination);

  let step = 'ticket exchange';
  try {
    const exchange = await fetch('/api/session/exchange', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket })
    });

    if (!exchange.ok) {
      showFailure('Ticket exchange failed (HTTP ' + exchange.status + '). Return to Project X and open Voice Capture again.');
      return;
    }

    let exchangeResult;
    try {
      exchangeResult = await exchange.json();
    } catch {
      showFailure('Ticket exchange returned an unreadable response. No login was confirmed.');
      return;
    }

    if (exchangeResult?.ok !== true) {
      showFailure('Ticket exchange returned an unexpected response. No login was confirmed.');
      return;
    }

    // This read-only request verifies both the new session cookie and recorder access.
    step = 'recorder access check';
    const access = await fetch('/api/sessions', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store'
    });

    if (access.status === 401) {
      showFailure('Ticket exchange succeeded, but Render did not accept the new session (HTTP 401).');
      return;
    }
    if (access.status === 403) {
      showFailure('Your login was accepted, but this account is not authorized for voice recording (HTTP 403).');
      return;
    }
    if (!access.ok) {
      showFailure('Ticket exchange succeeded, but the recorder access check failed (HTTP ' + access.status + ').');
      return;
    }

    let accessResult;
    try {
      accessResult = await access.json();
    } catch {
      showFailure('Login was accepted, but the recorder access check returned an unreadable response.');
      return;
    }
    if (!accessResult || !Array.isArray(accessResult.sessions)) {
      showFailure('Login was accepted, but the recorder access response was incomplete.');
      return;
    }

    location.replace(destination);
  } catch {
    showFailure('Could not complete the ' + step + ' because Render could not be reached. Please try again.');
  }
})();
