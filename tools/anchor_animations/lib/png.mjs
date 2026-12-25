// Minimal PNG reader and writer (8-bit, not interlaced), so the tool needs no packages.
import zlib from 'node:zlib';
import fs from 'node:fs';

const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function writePng(file, { width, height, data }, { alpha = false } = {}) {
	const raw = Buffer.alloc((width * (alpha ? 4 : 3) + 1) * height);
	for (let y = 0, o = 0; y < height; y++) { raw[o++] = 0; for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; raw[o++] = data[i]; raw[o++] = data[i + 1]; raw[o++] = data[i + 2]; if (alpha) raw[o++] = data[i + 3]; } }
	const chunk = (type, body) => { const b = Buffer.alloc(body.length + 12); b.writeUInt32BE(body.length, 0); b.write(type, 4, 'latin1'); body.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + body.length)), 8 + body.length); return b; };
	const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = alpha ? 6 : 2;
	fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

export function readPng(file) {
	const b = fs.readFileSync(file); let o = 8, width, height, bits, type, palette, trns; const idat = [];
	while (o < b.length) {
		const n = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + n); o += 12 + n;
		if (t === 'IHDR') { width = d.readUInt32BE(0); height = d.readUInt32BE(4); bits = d[8]; type = d[9]; if (d[12]) throw new Error('interlaced PNG: ' + file); }
		else if (t === 'PLTE') palette = d; else if (t === 'tRNS') trns = d; else if (t === 'IDAT') idat.push(d);
	}
	const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], raw = zlib.inflateSync(Buffer.concat(idat));
	const stride = Math.ceil(width * ch * bits / 8), bpp = Math.max(1, ch * bits >> 3), px = Buffer.alloc(stride * height);
	for (let y = 0, p = 0; y < height; y++) {
		const f = raw[p++];
		for (let x = 0; x < stride; x++) {
			const a = x >= bpp ? px[y * stride + x - bpp] : 0, u = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
			const pa = Math.abs(u - c), pb = Math.abs(a - c), pc = Math.abs(a + u - 2 * c);
			px[y * stride + x] = raw[p++] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f];
		}
	}
	const data = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		const i = (y * width + x) * 4;
		const get = k => bits === 8 ? px[y * stride + x * ch + k] : (px[y * stride + (x * bits >> 3)] >> (8 - bits - (x * bits & 7))) & ((1 << bits) - 1);
		const g = get(0);
		if (type === 3) { data[i] = palette[g * 3]; data[i + 1] = palette[g * 3 + 1]; data[i + 2] = palette[g * 3 + 2]; data[i + 3] = trns && g < trns.length ? trns[g] : 255; }
		else if (type === 0 || type === 4) { const s = bits === 8 ? g : g * 255 / ((1 << bits) - 1); data[i] = data[i + 1] = data[i + 2] = s; data[i + 3] = type === 4 ? get(1) : 255; }
		else { data[i] = g; data[i + 1] = get(1); data[i + 2] = get(2); data[i + 3] = type === 6 ? get(3) : 255; }
	}
	return { width, height, data };
}
