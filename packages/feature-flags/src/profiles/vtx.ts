import merge from 'lodash.merge';
import { FeatureFlagsClientName } from '..';
import { getFeatureFlags } from '../feature-flags';

const defaultFeatureFlags = {
	recallsApi: {
		enabled: true,
	},
	specialistDefects: {
		enabled: false,
		adasImNumbers: [29],
		includeOnCertificates: false,
		includeOnEnquiry: false,
		skipAdasExport: false,
	},
	skipAutomatedProcesses: {
		enabled: false,
		atfReportGen: false,
		centralDocsNotify: false,
		certGen: false,
		certGovNotify: false,
		docGenUpload: false,
		evlSftpPush: false,
		exportAnts: false,
		exportEvl: false,
		exportProhibition: false,
		exportTestResults: false,
		exportTfl: false,
		putTestStation: false,
		retroGen: false,
		scheduledOperations: false,
		syncTestResultInfo: false,
		updateStoreTechRecords: false,
		updateStoreTestResults: false,
		importTestStation: false,
		updateTestVrm: false,
	},

	/**
	 * Feature flags for the CVS test facility domain
	 */
	testFacilityDB: {
		enabled: true,

		// Feature flags for the test facility read/write operations
		readAurora: false,
		writeAurora: false,
	},

	/**
	 * Feature flags for the CVS test types domain
	 */
	testTypesDB: {
		enabled: true,
		readAurora: false,
	},
	/**
	 * Feature flags for the CVS defects domain
	 */
	defectsDB: {
		enabled: true,
		readAurora: false,
		writeAurora: false,
	},
	/**
	 * Feature flags for the CVS technical records domain
	 */
	techRecordsDB: {
		enabled: false,
		readAurora: false,
		writeAurora: false,
		// Set to true to enable backfill specific behaviour for transformation-service
		backfill: false
	},
	/**
	 * Feature flags for actioning entries in the outbox
	 */
	outbox: {
		enabled: true,
		processor: false,
		purging: false,
		reporting: false,
	},
};

export type FeatureFlags = typeof defaultFeatureFlags;

export const getProfile = async (): Promise<FeatureFlags> => {
	const flags = await getFeatureFlags<FeatureFlags>(FeatureFlagsClientName.VTX);
	return merge(defaultFeatureFlags, flags) as FeatureFlags;
};
