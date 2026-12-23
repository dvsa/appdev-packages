/**
 * Describe a client config by its values, or return `undefined` if that is not possible because a value is an object
 * or function (for example, custom credentials).
 */
export function getConfigKey(config: object): string | undefined {
	const entries = Object.entries(config);

	if (entries.some(([, value]) => value !== null && ['object', 'function'].includes(typeof value))) {
		return undefined;
	}

	return JSON.stringify([
		entries.sort(([a], [b]) => a.localeCompare(b)),
		// `getClient` also depends on these. A client made before tracing starts must not be reused once it has
		process.env.USE_CREDENTIALS,
		process.env.IS_OFFLINE,
		process.env.DDB_OFFLINE_ENDPOINT,
		Boolean(process.env._X_AMZN_TRACE_ID),
	]);
}

/**
 * Holds one AWS client per distinct config, so that its connections are reused between calls.
 * Clients are matched on the values in the config, because most callers pass a new object each time.
 */
export class SharedClients<TConfig extends object, TClient> {
	private readonly clients = new Map<string, TClient>();

	constructor(private readonly createClient: (config: TConfig) => TClient) {}

	get(config: TConfig): TClient {
		const key = getConfigKey(config);

		// `createClient` may write credentials to the config, so give it a copy
		if (key === undefined) {
			return this.createClient({ ...config });
		}

		let client = this.clients.get(key);

		if (!client) {
			client = this.createClient({ ...config });
			this.clients.set(key, client);
		}

		return client;
	}

	clear(): void {
		this.clients.clear();
	}
}
