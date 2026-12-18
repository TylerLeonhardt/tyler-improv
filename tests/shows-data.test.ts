/**
 * Validates the real data: src/data/shows.json and public/images/shows/.
 * Run on its own with `npm run validate`. Runs in `npm test` and CI.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IMAGE_EXTENSIONS, loadShowImages, loadShows, SHOW_IMAGES_DIR } from "../src/lib/data";
import { formatParts, slugify } from "../src/lib/shows";

const MAX_IMAGE_BYTES = 1_000_000;

describe("src/data/shows.json", () => {
	it("is valid (see error list for exactly what to fix)", () => {
		expect(() => loadShows()).not.toThrow();
	});

	it("reports each selected show's Seattle time and UTC start", () => {
		for (const show of loadShows()) {
			const parts = formatParts(show);
			console.info(`${parts.long}, ${parts.time} Seattle | ${show.start.toISOString()} | ${show.displayName}`);
		}
	});

	it("does not contain sample data", () => {
		const leaked = loadShows().filter((s) => /sample data/i.test(s.notes ?? ""));
		expect(leaked.map((s) => s.id)).toEqual([]);
	});
});

describe("src/data/shows.sample.json", () => {
	it("is valid", () => {
		const previous = process.env.SHOWS_FILE;
		process.env.SHOWS_FILE = "src/data/shows.sample.json";
		try {
			expect(loadShows().length).toBeGreaterThan(0);
		} finally {
			if (previous === undefined) delete process.env.SHOWS_FILE;
			else process.env.SHOWS_FILE = previous;
		}
	});
});

describe(`${SHOW_IMAGES_DIR}/`, () => {
	const files = readdirSync(SHOW_IMAGES_DIR).filter((f) => !f.startsWith("."));

	it.each(files.length ? files : ["(no images yet)"])("%s is named <type-slug>.<jpg|jpeg|png|webp>", (file) => {
		if (file === "(no images yet)") return;
		const dot = file.lastIndexOf(".");
		const slug = file.slice(0, dot);
		const ext = file.slice(dot);
		expect(IMAGE_EXTENSIONS, `bad extension on ${file}; use lowercase .jpg, .jpeg, .png, or .webp`).toContain(ext);
		expect(slug, `${file} should be named ${slugify(slug)}${ext}`).toBe(slugify(slug));
	});

	it.each(files.length ? files : ["(no images yet)"])("%s is under 1 MB (resize it if not)", (file) => {
		if (file === "(no images yet)") return;
		expect(statSync(join(SHOW_IMAGES_DIR, file)).size).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
	});

	it("has at most one image per show type", () => {
		const slugs = files.map((f) => f.slice(0, f.lastIndexOf(".")));
		const dupes = slugs.filter((s, i) => slugs.indexOf(s) !== i);
		expect(dupes, "two images for the same type; delete one").toEqual([]);
	});

	it("resolves the official Dubious Advice artwork by show type", () => {
		expect(loadShowImages().get(slugify("Dubious Advice"))).toBe("/images/shows/dubious-advice.jpg");
	});

	it("reports show types without images (info only)", () => {
		const images = loadShowImages();
		const missing = [...new Set(loadShows().map((s) => s.type))].filter((t) => !images.has(slugify(t)));
		if (missing.length) {
			console.info(
				`Show types without images: ${missing.map((t) => `"${t}" -> ${SHOW_IMAGES_DIR}/${slugify(t)}.jpg`).join(", ")}`,
			);
		}
	});
});
