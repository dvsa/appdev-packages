import {
	GetSecretValueCommand,
	type GetSecretValueCommandInput,
	SecretsManagerClient,
	type SecretsManagerClientConfig,
} from '@aws-sdk/client-secrets-manager';
import { fromIni } from '@aws-sdk/credential-providers';
import { captureAWSv3Client } from 'aws-xray-sdk';
import { load as loadYaml } from 'js-yaml';
import { getConfigKey, SharedClients } from './shared-clients';

export interface SecretOptions {
	/** Parse the secret as YAML instead of JSON */
	fromYaml?: boolean;
	/**
	 * Reuse a secret that was read up to this many seconds ago. By default, every call reads the secret again.
	 * - After a rotation, the old value may be returned for up to this long
	 * - The same object is returned to every caller, so do not modify it
	 * - Has no effect when the client config has an object or function in it, such as custom credentials
	 */
	maxAgeSeconds?: number;
}

export class SecretsManager {
	private static readonly defaultConfig: Partial<SecretsManagerClientConfig> = {
		region: process.env.REGION || 'eu-west-1',
	};

	private static readonly sharedClients = new SharedClients<Partial<SecretsManagerClientConfig>, SecretsManagerClient>(
		(config) => SecretsManager.getClient(config)
	);

	private static readonly secrets = new Map<string, { secret: unknown; fetchedAt: number }>();

	/**
	 * Get a Secrets Manager client
	 * @param {Partial<SecretsManagerClientConfig>} config - The Secrets Manager configuration object.
	 * @returns {SecretsManagerClient}
	 */
	static getClient(config: Partial<SecretsManagerClientConfig> = SecretsManager.defaultConfig): SecretsManagerClient {
		if (process.env.USE_CREDENTIALS === 'true') {
			config.credentials = fromIni();
		}

		const client = new SecretsManagerClient(config);

		// If tracing is enabled, then capture the client with AWS X-Ray
		return process.env._X_AMZN_TRACE_ID ? captureAWSv3Client(client) : client;
	}

	/**
	 * Get a JSON parsed SecretString from AWS Secrets Manager
	 * - If process.env.USE_CREDENTIALS is true, credentials will be used from ~/.aws/credentials
	 * @param {GetSecretValueCommandInput} params - The parameters to send to the operation.
	 * @param {Partial<SecretsManagerClientConfig>} config - The Secrets Manager configuration object.
	 * @param {SecretOptions} options - How to parse the secret, and how long to reuse it for.
	 * @returns {Promise<T>}
	 */
	static async get<T>(
		params: GetSecretValueCommandInput,
		config: Partial<SecretsManagerClientConfig> = SecretsManager.defaultConfig,
		options: SecretOptions = {}
	): Promise<T> {
		const { fromYaml = false, maxAgeSeconds = 0 } = options;

		const cacheKey = maxAgeSeconds > 0 ? SecretsManager.getCacheKey(params, config, fromYaml) : undefined;
		const cached = cacheKey === undefined ? undefined : SecretsManager.secrets.get(cacheKey);

		if (cached && Date.now() - cached.fetchedAt < maxAgeSeconds * 1000) {
			return cached.secret as T;
		}

		const secretValue = await SecretsManager.sharedClients.get(config).send(new GetSecretValueCommand(params));

		let secret: T;

		if (fromYaml) {
			secret = loadYaml(secretValue.SecretString || '') as T;
		} else {
			secret = JSON.parse(secretValue.SecretString || '');
		}

		if (!secret || Object.keys(secret).length === 0) {
			throw new Error(`Secret string '${params.SecretId}' was empty.`);
		}

		if (cacheKey !== undefined) {
			SecretsManager.secrets.set(cacheKey, { secret, fetchedAt: Date.now() });
		}

		return secret;
	}

	private static getCacheKey(
		params: GetSecretValueCommandInput,
		config: Partial<SecretsManagerClientConfig>,
		fromYaml: boolean
	): string | undefined {
		const configKey = getConfigKey(config);

		if (configKey === undefined) {
			return undefined;
		}

		return JSON.stringify([params.SecretId, params.VersionId, params.VersionStage, fromYaml, configKey]);
	}

	/**
	 * Forget the shared client and any cached secrets. Intended for tests that replace the client mock between cases.
	 */
	static clearSharedClients(): void {
		SecretsManager.sharedClients.clear();
		SecretsManager.secrets.clear();
	}
}
