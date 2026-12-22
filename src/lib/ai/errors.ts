// Turns Anthropic API failures into something a person can act on.
// Status codes and error types: https://platform.claude.com/docs/en/api/errors

interface ApiErrorBody {
  error?: { type?: string; message?: string };
}

function parse(body: string): { type?: string; message?: string } {
  try {
    return (JSON.parse(body) as ApiErrorBody).error ?? {};
  } catch {
    return {};
  }
}

export function describeApiError(status: number, body: string): string {
  const { type, message } = parse(body);
  if (status === 401 && message?.startsWith('CORS requests are not allowed')) {
    return "Your Anthropic organisation doesn't allow requests from the browser, so this key can't be used in an extension.";
  }
  switch (status) {
    case 401:
      return 'Anthropic rejected the API key. Check it in Settings.';
    case 402:
      return 'Your Anthropic account has a billing problem. Check your plan and credit balance in the Anthropic Console.';
    case 403:
      return "This API key isn't allowed to use the selected model. Pick another model in Settings.";
    case 404:
      return 'The selected model was not found. Pick another model in Settings.';
    case 413:
      return 'That conversation is too large to send. Start a new chat.';
    case 429:
      return 'Rate limit reached on your Anthropic account. Wait a moment and try again.';
    case 529:
      return 'Anthropic is overloaded right now. Try again in a moment.';
  }
  if (status >= 500) return 'Anthropic had a server problem. Try again in a moment.';
  return `The request was rejected (${status}${type ? `, ${type}` : ''})${message ? `: ${message}` : '.'}`;
}

/** An `error` event that arrives inside an otherwise successful stream. */
export function describeStreamError(type: string | undefined, message: string | undefined): string {
  if (type === 'overloaded_error') return 'Anthropic is overloaded right now. Try again in a moment.';
  return `The reply was interrupted${message ? `: ${message}` : '.'}`;
}

/** Explains a reply that ended for a reason other than finishing normally; null when it finished. */
export function describeStopReason(stopReason: string | null): string | null {
  switch (stopReason) {
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'The reply was cut off because it reached the length limit.';
    case 'refusal':
      return 'The model declined to answer that.';
    default:
      return null;
  }
}
