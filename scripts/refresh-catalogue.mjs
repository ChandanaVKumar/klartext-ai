/**
 * Intersect ID-bearing Bundesportal sitemap URLs with bilingual FIM titles.
 * Writes data/catalogue.json. Safe to re-run; the UI never calls this itself.
 */
const sitemapUrl = "https://verwaltung.bund.de/leistungsverzeichnis/sitemap_de.xml";
const fimUrl = "https://fimportal.de/api/v1/leistung-steckbriefe";

const sitemap = await fetch(sitemapUrl).then((response) => {
  if (!response.ok) throw new Error(`Sitemap ${response.status}`);
  return response.text();
});
const ids = new Set([...sitemap.matchAll(/(\d{14})/g)].map((match) => match[1]));
const services = [];
for (let page = 0; page < 20; page += 1) {
  const response = await fetch(`${fimUrl}?page=${page}&size=100`, { headers: { accept: "application/json" } });
  if (!response.ok) break;
  const body = await response.json();
  const rows = Array.isArray(body) ? body : body.content ?? body.items ?? [];
  if (!rows.length) break;
  for (const row of rows) {
    const id = String(row.id ?? row.leistungId ?? row.leikaId ?? "");
    if (!ids.has(id)) continue;
    services.push({
      id,
      titleDe: row.titel ?? row.titleDe ?? row.name ?? id,
      titleEn: row.titelEn ?? row.titleEn ?? row.englishTitle ?? row.titel ?? id,
    });
  }
}
const payload = {
  generatedAt: new Date().toISOString().slice(0, 10),
  source: "Bundesportal sitemap intersected with FIM leistung-steckbriefe",
  services,
};
console.log(JSON.stringify({ count: services.length, ids: ids.size }, null, 2));
await import("node:fs/promises").then((fs) => fs.writeFile(new URL("../data/catalogue.live.json", import.meta.url), JSON.stringify(payload, null, 2)));
