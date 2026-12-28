// Errori di accesso di Claude Code (login scaduto o mancante): l'app propone di rifare l'accesso.
const AUTH_RE = /failed to authenticate|claude auth login|setup-token|not logged in|please run \/login|oauth token (has )?expired|invalid api key|authentication_error/i;
function isAuthError(msg) { return AUTH_RE.test(String(msg || '')); }
module.exports = { isAuthError };
