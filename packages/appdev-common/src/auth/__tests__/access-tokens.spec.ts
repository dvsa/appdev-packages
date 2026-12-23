import { STSClient } from '@aws-sdk/client-sts';
import { AwsOIDCAzureTokenClient } from '../aws-oidc-azure-client';
import { ClientCredentials } from '../client-credentials';

const AWS_JWT = 'fake-aws-web-identity-token';
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const secondsFromNow = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

let tokenCount = 0;
const makeToken = (exp?: number) => `${encode({ alg: 'none' })}.${encode({ exp, jti: ++tokenCount })}.sig`;

type Options = ConstructorParameters<typeof ClientCredentials>[5];

const clients = [
	{
		name: 'ClientCredentials',
		create: (id: string, options?: Options) =>
			new ClientCredentials('https://example.com/token', id, 'fake-secret', 'scope', undefined, options),
	},
	{
		name: 'AwsOIDCAzureTokenClient',
		create: (id: string, options?: Options) => new AwsOIDCAzureTokenClient('tenant', id, 300, options),
	},
];

describe.each(clients)('$name', ({ create }) => {
	let fetchMock: jest.SpyInstance;
	let id: string;
	const respondWith = (exp?: number) => async () => Response.json({ access_token: makeToken(exp) });

	beforeEach(() => {
		// The token cache is static, so give each test a client ID of its own
		id = expect.getState().currentTestName as string;
		jest.spyOn(STSClient.prototype, 'send').mockImplementation(async () => ({ WebIdentityToken: AWS_JWT }));
		jest.spyOn(console, 'error').mockImplementation();
		fetchMock = jest.spyOn(global, 'fetch').mockImplementation(respondWith(secondsFromNow(3600)));
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it('should reuse a token between instances with the same config', async () => {
		const token = await create(id).getAccessToken();
		expect(await create(id).getAccessToken()).toBe(token);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('should give different clients different tokens', async () => {
		const a = await create(`${id} a`).getAccessToken();
		const b = await create(`${id} b`).getAccessToken();

		expect(a).not.toBe(b);
		expect(await create(`${id} a`).getAccessToken()).toBe(a);
		expect(await create(`${id} b`).getAccessToken()).toBe(b);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('should make one request for parallel calls', async () => {
		const tokens = await Promise.all([1, 2, 3].map(() => create(id).getAccessToken()));

		expect(new Set(tokens).size).toBe(1);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('should try again on the next call after a failed request', async () => {
		fetchMock.mockImplementationOnce(async () => new Response('unavailable', { status: 503 }));

		const results = await Promise.allSettled([create(id).getAccessToken(), create(id).getAccessToken()]);
		expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
		expect(fetchMock).toHaveBeenCalledTimes(1);

		await expect(create(id).getAccessToken()).resolves.toEqual(expect.any(String));
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it.each([
		['the default skew', undefined, 30],
		['a configured skew', { expirySkewSeconds: 100 }, 100],
	])('should replace a token that is within %s of its expiry', async (_, options, skew) => {
		jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
		fetchMock.mockImplementation(respondWith(secondsFromNow(3600)));
		const client = create(id, options);
		await client.getAccessToken();

		jest.advanceTimersByTime((3600 - skew - 1) * 1000);
		await client.getAccessToken();
		expect(fetchMock).toHaveBeenCalledTimes(1);

		jest.advanceTimersByTime(1000);
		await client.getAccessToken();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('should fetch every time with forceFreshAuth, and leave the new token for others', async () => {
		const first = await create(id).getAccessToken();
		const forced = await create(id, { forceFreshAuth: true }).getAccessToken();

		expect(forced).not.toBe(first);
		expect(await create(id).getAccessToken()).toBe(forced);
	});

	it('should log the token when it is fetched and reused in debug mode', async () => {
		const log = jest.spyOn(console, 'log').mockImplementation();
		const client = create(id, { debugMode: true });
		const token = await client.getAccessToken();
		await client.getAccessToken();

		expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[DEBUG\] New .*access token fetched:$/), token);
		expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[DEBUG\] Using existing .*access token:$/), token);
	});

	it('should not log anything when debug mode is off', async () => {
		const log = jest.spyOn(console, 'log').mockImplementation();
		const client = create(id, { debugMode: false });
		await client.getAccessToken();
		await client.getAccessToken();

		expect(log).not.toHaveBeenCalled();
	});

	it('should return a token that cannot be decoded, without reusing it', async () => {
		fetchMock.mockImplementation(async () => Response.json({ access_token: 'opaque' }));
		const client = create(id, { debugMode: false });

		expect(await client.getAccessToken()).toBe('opaque');
		expect(await client.getAccessToken()).toBe('opaque');
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});

it('ClientCredentials should keep token URLs, scopes and resources apart', async () => {
	const fetchMock = jest
		.spyOn(global, 'fetch')
		.mockImplementation(async () => Response.json({ access_token: makeToken(secondsFromNow(3600)) }));

	const configs: [string, string, string | undefined][] = [
		['https://example.com/1', 'scope', undefined],
		['https://example.com/2', 'scope', undefined],
		['https://example.com/1', 'other', undefined],
		['https://example.com/1', 'scope', 'resource'],
	];
	const tokens = await Promise.all(
		configs.map(([url, scope, resource]) =>
			new ClientCredentials(url, 'keys', 'fake-secret', scope, resource).getAccessToken()
		)
	);

	expect(new Set(tokens).size).toBe(4);
	fetchMock.mockRestore();
});
