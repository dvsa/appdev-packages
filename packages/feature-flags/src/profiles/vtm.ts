import { FeatureFlagsClientName } from '..';
import { getFeatureFlags } from '../feature-flags';
import { mergeFlags } from './merge-flags';

const defaultFeatureFlags = {};

export type FeatureFlags = typeof defaultFeatureFlags;

export const getProfile = async () => {
	const flags = await getFeatureFlags<FeatureFlags>(FeatureFlagsClientName.VTM);
	return mergeFlags(defaultFeatureFlags, flags);
};
