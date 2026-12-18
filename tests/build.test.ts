import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadShows } from "../src/lib/data";
import { icsDate } from "../src/lib/ics";

const directory = mkdtempSync(join(tmpdir(), "tyler-improv-build-"));
const shows = loadShows();
const read = (path: string) => readFileSync(join(directory, path), "utf8");

beforeAll(() => {
	const result = spawnSync("npm", ["run", "build", "--", "--outDir", directory], {
		encoding: "utf8",
		timeout: 60_000,
	});
	if (result.error) throw result.error;
	expect(result.status, result.stdout + result.stderr).toBe(0);
}, 70_000);

afterAll(() => rmSync(directory, { recursive: true }));

describe("deployable static site", () => {
	it("declares a crawler-ready link preview backed by a built PNG", () => {
		const page = read("index.html");
		const meta = (attribute: "property" | "name", key: string) => {
			const match = page.match(new RegExp(`<meta ${attribute}="${key}" content="([^"]+)"`));
			expect(match?.[1], key).toBeTruthy();
			return match![1];
		};
		const url = new URL(meta("property", "og:image"));
		expect(url.origin).toBe("https://tylerleonhardt.live");
		expect(url.pathname).toMatch(/\.png$/);
		expect(meta("name", "twitter:card")).toBe("summary_large_image");
		expect(meta("name", "twitter:image")).toBe(url.href);
		expect(meta("name", "twitter:image:alt")).toBe(meta("property", "og:image:alt"));
		expect(meta("property", "og:image:type")).toBe("image/png");

		const image = readFileSync(join(directory, url.pathname.slice(1)));
		expect(image.length).toBeLessThan(1_000_000);
		expect(image.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
		expect(image.toString("ascii", 12, 16)).toBe("IHDR");
		const dimensions = [image.readUInt32BE(16), image.readUInt32BE(20)];
		expect(dimensions).toEqual([1200, 630]);
		expect(dimensions.map(String)).toEqual([
			meta("property", "og:image:width"),
			meta("property", "og:image:height"),
		]);
	});

	it("provides a top-level not-found document for Pages instead of SPA fallback", () => {
		const page = read("404.html");
		expect(page).toMatch(/<h1[^>]*>Page not found<\/h1>/);
		expect(page).toMatch(/<a[^>]*href="\/"[^>]*>Back to home<\/a>/);
		expect(page).toContain('name="viewport"');
		expect(page).not.toContain("BEGIN:VCALENDAR");
		// Pages applies URL-matched headers even when serving the HTML 404 document.
		expect(read("_headers")).not.toMatch(/Content-Type:\s*text\/calendar/i);
		expect(existsSync(join(directory, "shows/2026-11-27-1930-comedysportz-rec-league-vs-the-pros.ics"))).toBe(false);
		expect(existsSync(join(directory, "does-not-exist"))).toBe(false);
		for (const [, asset] of page.matchAll(/(?:href|src)="(\/_astro\/[^"]+)"/g)) {
			expect(existsSync(join(directory, asset.slice(1))), asset).toBe(true);
		}
	});

	it("keeps the home page and all real calendar downloads available", () => {
		expect(read("index.html")).toContain("Tyler Leonhardt");
		const feed = read("shows.ics");
		expect(feed.match(/BEGIN:VEVENT/g) ?? []).toHaveLength(shows.length);
		for (const show of shows) {
			const calendar = read(`shows/${show.id}.ics`);
			expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1);
			for (const content of [calendar, feed]) {
				expect(content).toMatch(/^BEGIN:VCALENDAR\r\n/);
				expect(content).toMatch(/END:VCALENDAR\r\n$/);
				expect(content).toContain(`UID:${show.id}@tyler-improv\r\n`);
				expect(content).toContain(`DTSTART:${icsDate(show.start)}\r\n`);
				expect(content).toContain(`DTEND:${icsDate(show.end)}\r\n`);
			}
		}
	});
});
