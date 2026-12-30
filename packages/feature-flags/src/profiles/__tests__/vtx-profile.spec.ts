import { getAppConfig } from '@aws-lambda-powertools/parameters/appconfig';

jest.mock('@aws-lambda-powertools/parameters/appconfig', () => ({
	getAppConfig: jest.fn(),
}));

import { getProfile } from '../vtx';

describe('app config configuration', () => {
	it('should use default flags', async () => {
		const expectedFlags = {};

		getAppConfig.mockReturnValue(expectedFlags);

		const flags = await getProfile();
		expect(flags.recallsApi.enabled).toBe(true);
		expect(flags.specialistDefects.enabled).toBe(false);
		expect(flags.specialistDefects.adasImNumbers).toEqual([29]);
		expect(flags.specialistDefects.includeOnCertificates).toBe(false);
		expect(flags.specialistDefects.includeOnEnquiry).toBe(false);
		expect(flags.specialistDefects.skipAdasExport).toBe(false);
		expect(flags.skipAutomatedProcesses.enabled).toBe(false);
		expect(flags.skipAutomatedProcesses.atfReportGen).toBe(false);
		expect(flags.skipAutomatedProcesses.centralDocsNotify).toBe(false);
		expect(flags.skipAutomatedProcesses.certGen).toBe(false);
		expect(flags.skipAutomatedProcesses.certGovNotify).toBe(false);
		expect(flags.skipAutomatedProcesses.docGenUpload).toBe(false);
		expect(flags.skipAutomatedProcesses.evlSftpPush).toBe(false);
		expect(flags.skipAutomatedProcesses.exportAnts).toBe(false);
		expect(flags.skipAutomatedProcesses.exportEvl).toBe(false);
		expect(flags.skipAutomatedProcesses.exportProhibition).toBe(false);
		expect(flags.skipAutomatedProcesses.exportTestResults).toBe(false);
		expect(flags.skipAutomatedProcesses.exportTfl).toBe(false);
		expect(flags.skipAutomatedProcesses.putTestStation).toBe(false);
		expect(flags.skipAutomatedProcesses.retroGen).toBe(false);
		expect(flags.skipAutomatedProcesses.scheduledOperations).toBe(false);
		expect(flags.skipAutomatedProcesses.syncTestResultInfo).toBe(false);
		expect(flags.skipAutomatedProcesses.updateStoreTechRecords).toBe(false);
		expect(flags.skipAutomatedProcesses.updateStoreTestResults).toBe(false);
		expect(flags.skipAutomatedProcesses.importTestStation).toBe(false);
		expect(flags.skipAutomatedProcesses.updateTestVrm).toBe(false);
		expect(flags.siteReadiness.enabled).toBe(false);
		expect(flags.siteReadiness.atfReportGen).toBe(false);
		expect(flags.siteReadiness.retroGen).toBe(false);
		expect(flags.siteReadiness.scheduledOps).toBe(false);
	});

	it('should override some flags with a partial response', async () => {
		const expectedFlags = {
			recallsApi: {
				enabled: true,
			},
			specialistDefects: {
				enabled: true,
				adasImNumbers: [29, 99],
				includeOnCertificates: true,
				includeOnEnquiry: true,
				skipAdasExport: true,
			},
			skipAutomatedProcesses: {
				enabled: true,
				certGovNotify: true,
				exportAnts: true,
				updateStoreTechRecords: true,
			},
			siteReadiness: {
				enabled: true,
				atfReportGen: true,
				retroGen: true,
				scheduledOps: true,
			},
		};

		getAppConfig.mockReturnValue(expectedFlags);

		const flags = await getProfile();

		expect(flags.recallsApi.enabled).toBe(true);
		expect(flags.specialistDefects.enabled).toBe(true);
		expect(flags.specialistDefects.adasImNumbers).toEqual([29, 99]);
		expect(flags.specialistDefects.includeOnCertificates).toBe(true);
		expect(flags.specialistDefects.includeOnEnquiry).toBe(true);
		expect(flags.specialistDefects.skipAdasExport).toBe(true);
		expect(flags.skipAutomatedProcesses.enabled).toBe(true);
		expect(flags.skipAutomatedProcesses.certGovNotify).toBe(true);
		expect(flags.skipAutomatedProcesses.exportAnts).toBe(true);
		expect(flags.skipAutomatedProcesses.updateStoreTechRecords).toBe(true);
		expect(flags.skipAutomatedProcesses.updateStoreTestResults).toBe(false);
		expect(flags.siteReadiness.enabled).toBe(true);
		expect(flags.siteReadiness.atfReportGen).toBe(true);
		expect(flags.siteReadiness.retroGen).toBe(true);
		expect(flags.siteReadiness.scheduledOps).toBe(true);
	});
});
