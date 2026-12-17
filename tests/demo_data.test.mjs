import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createDemoDashboard, demoArrMediaMatch, demoDiscovery, demoPlexLibraryMatch, demoProfileNames, demoTitleDetails } from '../server/demo_data.js';

test('Discover offers titles that are neither in the library nor requested, on its first page, in every profile', () => {
  for (const profile of demoProfileNames) {
    const dashboard = createDemoDashboard(profile);
    // a title already in a download queue is not one you would request
    const requested = new Set([...dashboard.requests, ...dashboard.pipeline].map((item) => String(item.tmdbId)));
    const requestable = demoDiscovery('', 1, profile).results.filter((item) => {
      const title = item.title || item.name;
      return demoPlexLibraryMatch(item.id, title, profile).status === 'missing'
        && demoArrMediaMatch(item.id, item.media_type, title, profile).status !== 'tracked'
        && !requested.has(String(item.id));
    });
    assert.ok(requestable.length >= 1, `${profile}: nothing to request on the first Discover page`);
  }
});

test('every demo poster exists in public/demo/posters', () => {
  for (const profile of demoProfileNames) {
    const discover = Array.from({ length: demoDiscovery('', 1, profile).total_pages }, (_, index) => demoDiscovery('', index + 1, profile).results).flat();
    for (const item of [...createDemoDashboard(profile).allMedia, ...discover]) {
      assert.ok(existsSync(new URL(`../public${item.poster}`, import.meta.url)), `${profile}: ${item.title} has no poster at ${item.poster}`);
    }
  }
});

test('each demo title has its own synopsis and artwork across Discover, the library and details', () => {
  const profile = 'large';
  const pages = demoDiscovery('', 1, profile).total_pages;
  const items = Array.from({ length: pages }, (_, i) => demoDiscovery('', i + 1, profile).results).flat();
  const catalog = new Map(items.map(item => [item.id, item]));
  const { allMedia, requests } = createDemoDashboard(profile);
  for (const item of allMedia) {
    const entry = catalog.get(item.tmdbId);
    if (entry) {
      assert.equal(item.title, entry.title);
      assert.equal(item.poster, entry.poster);
    } else {
      catalog.set(item.tmdbId, item);
    }
  }

  assert.equal(catalog.size, 98);
  for (const request of requests) {
    assert.equal(catalog.get(request.tmdbId)?.title, request.title);
  }
  const titles = new Set();
  const synopses = new Set();
  const posters = new Set();
  for (const [id, item] of catalog) {
    const details = demoTitleDetails(id);
    assert.equal(details.original_title, item.title);
    assert.equal(details.poster_path, item.poster);
    assert.ok(details.overview.trim());
    if (item.media_type) {
      assert.equal(item.overview, details.overview);
      assert.ok(demoDiscovery(item.title, 1, profile).results.some(result => result.id === id));
    }
    titles.add(item.title.toLowerCase());
    synopses.add(details.overview.trim().toLowerCase());
    const image = readFileSync(new URL('../public' + item.poster, import.meta.url));
    posters.add(createHash('sha256').update(image).digest('hex'));
  }
  assert.equal(titles.size, catalog.size);
  assert.equal(synopses.size, catalog.size);
  assert.equal(posters.size, catalog.size);
});
