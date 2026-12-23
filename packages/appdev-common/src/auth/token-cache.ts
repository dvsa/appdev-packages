import { decodeJwt } from 'jose';

interface TokenOptions {
	/** Name of the token to use in debug messages */
	description: string;
	debugMode?: boolean;
	forceFreshAuth?: boolean;
	expirySkewSeconds?: number;
}

/**
 * Holds access tokens in memory, one per key, and reuses each until it expires.
 * The key must identify everything that makes one token different from another. Never put a secret in it.
 */
export class TokenCache {
	private readonly tokens = new Map<string, string>();
	private readonly inFlight = new Map<string, Promise<string>>();

	async get(key: string, fetchToken: () => Promise<string>, options: TokenOptions): Promise<string> {
		const { description, debugMode, forceFreshAuth, expirySkewSeconds = 30 } = options;

		if (!forceFreshAuth) {
			const token = this.tokens.get(key);

			if (token && !isExpired(token, expirySkewSeconds)) {
				if (debugMode) {
					// biome-ignore lint/suspicious/noConsole: intentional debug logging
					console.log(`[DEBUG] Using existing ${description}, which expires at ${getExpiry(token)}`);
				}
				return token;
			}

			const pending = this.inFlight.get(key);

			if (pending) {
				return pending;
			}
		}

		const request = this.fetchAndStore(key, fetchToken, options);

		if (forceFreshAuth) {
			return request;
		}

		// Parallel callers share this request. It is removed even if it fails, so that the next call tries again
		this.inFlight.set(key, request);

		try {
			return await request;
		} finally {
			this.inFlight.delete(key);
		}
	}

	private async fetchAndStore(
		key: string,
		fetchToken: () => Promise<string>,
		{ description, debugMode }: TokenOptions
	): Promise<string> {
		const token = await fetchToken();

		if (debugMode) {
			// biome-ignore lint/suspicious/noConsole: intentional debug logging
			console.log(`[DEBUG] New ${description} fetched, which expires at ${getExpiry(token)}`);
		}

		this.tokens.set(key, token);

		return token;
	}
}

function isExpired(token: string, skewSeconds: number): boolean {
	let exp: number | undefined;

	try {
		exp = decodeJwt(token).exp;
	} catch (err) {
		// biome-ignore lint/suspicious/noConsole: intentional error logging
		console.error('Error decoding access token:', err);
		return true;
	}

	if (!exp) return true;

	// treat as expired if we're within the skew window
	return Math.floor(Date.now() / 1000) >= exp - skewSeconds;
}

function getExpiry(token: string): string {
	try {
		const { exp } = decodeJwt(token);
		return exp ? new Date(exp * 1000).toISOString() : 'an unknown time';
	} catch {
		return 'an unknown time';
	}
}
