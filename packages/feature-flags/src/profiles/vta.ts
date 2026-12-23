import { FeatureFlagsClientName } from '..';
import { getFeatureFlags } from '../feature-flags';
import { mergeFlags } from './merge-flags';

const defaultFeatureFlags = {
	adr: {
		enabled: false,
	},
	iva: {
		enabled: false,
	},
};

export type FeatureFlags = typeof defaultFeatureFlags;

export const getProfile = async (): Promise<FeatureFlags> => {
	const flags = await getFeatureFlags<FeatureFlags>(FeatureFlagsClientName.VTA);
	return mergeFlags(defaultFeatureFlags, flags);
};
