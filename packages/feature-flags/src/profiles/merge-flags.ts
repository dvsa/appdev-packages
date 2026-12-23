import mergeWith from 'lodash.mergewith';

/**
 * Apply the flags from AppConfig on top of a copy of the defaults, so the defaults are the same on every call.
 * Objects are merged deeply. Arrays are replaced whole, because merging them by position would keep old items.
 */
export const mergeFlags = <T extends object>(defaults: T, flags: Partial<T>): T =>
	mergeWith(structuredClone(defaults), flags, (_default: unknown, value: unknown) =>
		Array.isArray(value) ? structuredClone(value) : undefined
	);
