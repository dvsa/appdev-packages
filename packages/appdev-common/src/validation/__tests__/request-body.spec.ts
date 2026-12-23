import Ajv from 'ajv';
import { ValidateRequestBody } from '../request-body';

const schema = {
	type: 'object',
	properties: { id: { type: 'string' } },
	required: ['id'],
	additionalProperties: false,
};

class Controller {
	@ValidateRequestBody(schema, { isArray: true, errorDetails: true })
	async updateMany(body: unknown) {
		return body;
	}

	@ValidateRequestBody(schema)
	async updateOne(body: unknown) {
		return body;
	}
}

describe('ValidateRequestBody', () => {
	const controller = new Controller();

	it('should compile an array schema once over repeated requests', async () => {
		const compile = jest.spyOn(Ajv.prototype, 'compile');

		for (let i = 0; i < 5; i++) {
			await controller.updateMany([{ id: 'a' }]);
		}

		expect(new Set(compile.mock.calls.map(([compiled]) => compiled)).size).toBe(1);
		expect(new Set(compile.mock.results.map(({ value }) => value)).size).toBe(1);
		compile.mockRestore();
	});

	it('should validate each item of an array, and remove additional properties', async () => {
		await expect(controller.updateMany([{ id: 'a', extra: true }])).resolves.toEqual([{ id: 'a' }]);
		await expect(controller.updateMany([{ id: 'a' }, {}])).rejects.toThrow('Validation failed');
		await expect(controller.updateMany({ id: 'a' })).rejects.toThrow('Validation failed');
	});

	it('should validate a single object', async () => {
		await expect(controller.updateOne({ id: 'a' })).resolves.toEqual({ id: 'a' });
		await expect(controller.updateOne([{ id: 'a' }])).rejects.toThrow('Validation failed');
		await expect(controller.updateOne(undefined)).rejects.toThrow('No request body detected');
	});
});
