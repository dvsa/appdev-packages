import { getAppConfig } from '@aws-lambda-powertools/parameters/appconfig';
import { mergeFlags } from '../merge-flags';
import * as vta from '../vta';
import * as vtm from '../vtm';
import * as vtx from '../vtx';

jest.mock('@aws-lambda-powertools/parameters/appconfig', () => ({ getAppConfig: jest.fn() }));

const respondWith = (flags: unknown) => (getAppConfig as jest.Mock).mockResolvedValueOnce(flags);

describe('refreshing feature flags', () => {
	it('should return a removed flag to its default in the vta profile', async () => {
		respondWith({ iva: { enabled: true } });
		expect((await vta.getProfile()).iva.enabled).toBe(true);

		respondWith({});
		expect((await vta.getProfile()).iva.enabled).toBe(false);
	});

	it('should return a removed flag to its default in the vtx profile', async () => {
		respondWith({ defectsDB: { readAurora: true } });
		expect((await vtx.getProfile()).defectsDB).toEqual({ enabled: true, readAurora: true, writeAurora: false });

		respondWith({});
		expect((await vtx.getProfile()).defectsDB).toEqual({ enabled: true, readAurora: false, writeAurora: false });
	});

	it('should drop a removed flag in the vtm profile, which has no defaults', async () => {
		respondWith({ example: true });
		expect(await vtm.getProfile()).toEqual({ example: true });

		respondWith({});
		expect(await vtm.getProfile()).toEqual({});
	});

	it.each([vta, vtm, vtx])(
		'should not let callers change the defaults or the profile they were given',
		async ({ getProfile }) => {
			const profile = { list: [{ a: 1 }] };
			respondWith({});
			const defaults = structuredClone(await getProfile());

			respondWith(profile);
			const flags = (await getProfile()) as unknown as typeof profile & Record<string, unknown>;
			flags.list[0].a = 2;
			for (const key of Object.keys(flags)) delete flags[key];

			expect(profile).toEqual({ list: [{ a: 1 }] });
			respondWith({});
			expect(await getProfile()).toEqual(defaults);
		}
	);
});

describe('mergeFlags', () => {
	const defaults = { list: [1, 2, 3], nested: { a: { on: false, off: true }, b: 1 } };

	it('should replace arrays whole', () => {
		expect(mergeFlags(defaults, { list: [9] }).list).toEqual([9]);
		expect(mergeFlags(defaults, { list: [] }).list).toEqual([]);
	});

	it('should keep the other defaults of a partial nested object', () => {
		const flags = { nested: { a: { on: true } } } as unknown as Partial<typeof defaults>;
		expect(mergeFlags(defaults, flags).nested).toEqual({ a: { on: true, off: true }, b: 1 });
	});

	it('should not change the defaults', () => {
		const before = structuredClone(defaults);
		mergeFlags(defaults, { list: [9], nested: { a: { on: true, off: false }, b: 2 } });
		expect(defaults).toEqual(before);
	});
});
