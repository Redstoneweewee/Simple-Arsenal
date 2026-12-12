// Reads the pack's JSON files, which may contain comments and trailing commas.
import fs from 'node:fs';

export function parseJson(text) {
	let out = '', inString = false;
	text = text.replace(/^﻿/, '');
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (inString) {
			out += c;
			if (c === '\\') out += text[++i];
			else if (c === '"') inString = false;
		} else if (c === '"') { inString = true; out += c; }
		else if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; }
		else if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; }
		else if (c === ',' && /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*[}\]]/.test(text.slice(i + 1, i + 400))) { /* trailing comma */ }
		else out += c;
	}
	return JSON.parse(out);
}

export const readJson = file => parseJson(fs.readFileSync(file, 'utf8'));

// Pretty printer that keeps vectors on one line, as the hand-written files do.
export function formatJson(value, indent = '') {
	const inner = indent + '\t';
	if (Array.isArray(value)) {
		if (value.every(v => typeof v !== 'object' || v === null)) return '[' + value.map(v => JSON.stringify(v)).join(', ') + ']';
		return '[\n' + value.map(v => inner + formatJson(v, inner)).join(',\n') + '\n' + indent + ']';
	}
	if (value && typeof value === 'object') {
		const entries = Object.entries(value);
		if (!entries.length) return '{}';
		return '{\n' + entries.map(([k, v]) => inner + JSON.stringify(k) + ': ' + formatJson(v, inner)).join(',\n') + '\n' + indent + '}';
	}
	return JSON.stringify(value);
}
