import { CloudWatchLogsClient } from '@aws-sdk/client-cloudwatch-logs';
import { S3Client } from '@aws-sdk/client-s3';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { SESClient } from '@aws-sdk/client-ses';
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { CloudWatchClient } from '../cloudwatch-client';
import { DynamoDb } from '../dynamo-db-client';
import { S3Storage } from '../s3-bucket-client';
import { SecretsManager } from '../secrets-manager-client';
import { SimpleEmailService } from '../ses-client';

const ORIGINAL_ENV = process.env;
const email = { to: ['to'], from: 'from', subject: 'subject', htmlBody: 'html', textBody: 'text' };

const services = [
	{ name: 'DynamoDb', service: DynamoDb, client: DynamoDBDocumentClient, response: { Items: [] } },
	{
		name: 'SecretsManager',
		service: SecretsManager,
		client: SecretsManagerClient,
		response: { SecretString: '{"a":1}' },
	},
	{ name: 'S3Storage', service: S3Storage, client: S3Client, response: {} },
	{ name: 'SimpleEmailService', service: SimpleEmailService, client: SESClient, response: {} },
	{ name: 'CloudWatchClient', service: CloudWatchClient, client: CloudWatchLogsClient, response: {} },
];

const helpers: [string, (config?: object) => Promise<unknown>][] = [
	['DynamoDb.recursiveFetch', (config) => DynamoDb.recursiveFetch(QueryCommand, { TableName: 't' }, config)],
	['DynamoDb.fullScan', (config) => DynamoDb.fullScan({ TableName: 't' }, config)],
	['SecretsManager.get', (config) => SecretsManager.get({ SecretId: 's' }, config)],
	['S3Storage.download', (config) => S3Storage.download({ Bucket: 'b', Key: 'k' }, config)],
	['SimpleEmailService.send', (config) => SimpleEmailService.send(email, config)],
	['CloudWatchClient.startQuery', (config) => CloudWatchClient.startQuery({} as never, config)],
];

describe('shared clients', () => {
	beforeEach(() => {
		process.env = { ...ORIGINAL_ENV };
		for (const { service, client, response } of services) {
			service.clearSharedClients();
			jest.spyOn(service, 'getClient');
			jest.spyOn(client.prototype, 'send').mockImplementation(async () => response);
		}
	});

	afterEach(() => {
		process.env = ORIGINAL_ENV;
		jest.restoreAllMocks();
	});

	describe.each(helpers)('%s', (name, call) => {
		const [{ service }] = services.filter((s) => name.startsWith(`${s.name}.`));

		it('should use one client for configs with equal values', async () => {
			await call({ region: 'eu-west-1', maxAttempts: 2 });
			await call({ maxAttempts: 2, region: 'eu-west-1' });
			expect(service.getClient).toHaveBeenCalledTimes(1);
		});

		it('should use one client when no config is passed', async () => {
			await call();
			await call();
			expect(service.getClient).toHaveBeenCalledTimes(1);
		});

		it('should use different clients for different regions and endpoints', async () => {
			await call({ region: 'eu-west-1' });
			await call({ region: 'eu-west-2' });
			await call({ region: 'eu-west-1', endpoint: 'http://localhost:1' });
			expect(service.getClient).toHaveBeenCalledTimes(3);
		});

		it('should not share a client that has custom credentials', async () => {
			const config = { region: 'eu-west-1', credentials: { accessKeyId: 'fake', secretAccessKey: 'fake' } };
			await call(config);
			await call(config);
			expect(service.getClient).toHaveBeenCalledTimes(2);
		});

		it('should not change the config, or the default config', async () => {
			process.env.USE_CREDENTIALS = 'true';
			const defaultConfig = (service as unknown as { defaultConfig: object }).defaultConfig;
			const before = { ...defaultConfig };
			const config = { region: 'eu-west-1' };

			await call();
			await call(config);

			expect(defaultConfig).toEqual(before);
			expect(config).toEqual({ region: 'eu-west-1' });
		});

		it('should not reuse a client that was made before tracing started', async () => {
			delete process.env._X_AMZN_TRACE_ID;
			await call({ region: 'eu-west-1' });
			expect(service.getClient).toHaveBeenCalledTimes(1);

			process.env._X_AMZN_TRACE_ID = 'Root=1-5759e988-bd862e3fe1be46a994272793';
			await call({ region: 'eu-west-1' }).catch(() => undefined);
			expect(service.getClient).toHaveBeenCalledTimes(2);
		});

		it('should make a new client after clearSharedClients', async () => {
			await call();
			service.clearSharedClients();
			await call();
			expect(service.getClient).toHaveBeenCalledTimes(2);
		});
	});

	it('should share one client between fullScan and recursiveFetch', async () => {
		await DynamoDb.fullScan({ TableName: 't' }, {});
		await DynamoDb.recursiveFetch(ScanCommand, { TableName: 't' }, {});
		expect(DynamoDb.getClient).toHaveBeenCalledTimes(1);
	});

	it('should still return a client of its own from getClient', () => {
		expect(DynamoDb.getClient({ region: 'eu-west-1' })).not.toBe(DynamoDb.getClient({ region: 'eu-west-1' }));
	});
});

describe('SecretsManager.get maxAgeSeconds', () => {
	const params = { SecretId: 's' };
	let send: jest.SpyInstance;

	beforeEach(() => {
		jest.useFakeTimers();
		SecretsManager.clearSharedClients();
		let version = 0;
		send = jest
			.spyOn(SecretsManagerClient.prototype, 'send')
			.mockImplementation(async () => ({ SecretString: `{"version":${++version}}` }));
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it('should read the secret every time without the option', async () => {
		expect(await SecretsManager.get(params)).toEqual({ version: 1 });
		expect(await SecretsManager.get(params)).toEqual({ version: 2 });
	});

	it('should reuse the secret until it is too old', async () => {
		const options = { maxAgeSeconds: 300 };
		expect(await SecretsManager.get(params, {}, options)).toEqual({ version: 1 });

		jest.advanceTimersByTime(299_999);
		expect(await SecretsManager.get(params, {}, options)).toEqual({ version: 1 });

		jest.advanceTimersByTime(1);
		expect(await SecretsManager.get(params, {}, options)).toEqual({ version: 2 });
	});

	it('should not reuse a secret for a call without the option', async () => {
		await SecretsManager.get(params, {}, { maxAgeSeconds: 300 });
		expect(await SecretsManager.get(params)).toEqual({ version: 2 });
	});

	it('should keep different secrets, versions, formats and regions apart', async () => {
		const options = { maxAgeSeconds: 300 };
		await SecretsManager.get(params, {}, options);
		await SecretsManager.get({ SecretId: 'other' }, {}, options);
		await SecretsManager.get({ ...params, VersionStage: 'AWSPREVIOUS' }, {}, options);
		await SecretsManager.get(params, {}, { ...options, fromYaml: true });
		await SecretsManager.get(params, { region: 'eu-west-2' }, options);
		expect(send).toHaveBeenCalledTimes(5);
	});

	it('should not cache with custom credentials', async () => {
		const config = { credentials: { accessKeyId: 'fake', secretAccessKey: 'fake' } };
		await SecretsManager.get(params, config, { maxAgeSeconds: 300 });
		await SecretsManager.get(params, config, { maxAgeSeconds: 300 });
		expect(send).toHaveBeenCalledTimes(2);
	});

	it.each([
		['a failed read', () => Promise.reject(new Error('throttled')), 'throttled'],
		['an empty secret', () => Promise.resolve({ SecretString: '{}' }), 'was empty'],
	])('should not cache %s', async (_, response, message) => {
		send.mockImplementationOnce(response);
		await expect(SecretsManager.get(params, {}, { maxAgeSeconds: 300 })).rejects.toThrow(message);
		expect(await SecretsManager.get(params, {}, { maxAgeSeconds: 300 })).toEqual({ version: 1 });
	});
});
