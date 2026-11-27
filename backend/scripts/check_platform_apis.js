/**
 * check_platform_apis.js
 * Smoke-tests the BluGate gateway for all four platforms (BLUGATE_INTEGRATION_GUIDE §8.1).
 * By default every check goes through BluGate (ONE billed BluGate hit each).
 * --direct checks the fallback keys instead, straight to RapidAPI/Google.
 * Run: node scripts/check_platform_apis.js            (through BluGate)
 *      node scripts/check_platform_apis.js --direct   (the direct RapidAPI/Google fallback keys;
 *                                                       needs BLUGATE_FALLBACK_ENABLED=true; billed by the provider)
 */
require('dotenv').config();
const blugateClient = require('../src/services/blugateClient');

const DIRECT = process.argv.includes('--direct');
// Same four calls either way; --direct sends them straight to the providers.
const api = DIRECT
  ? { get: (p, path, params, o = {}) => blugateClient.callDirect(p, { method: 'get', path, params, ...o }), post: (p, path, data, o = {}) => blugateClient.callDirect(p, { method: 'post', path, data, ...o }) }
  : blugateClient;

const PASS = '✅ PASS';
const FAIL = '❌ FAIL';

const results = [];
const log = (platform, status, detail) => {
  const line = `  ${status}  [${platform.padEnd(10)}] ${detail}`;
  results.push(line);
  console.log(line);
};

const errorText = (err) => {
  const status = err.response?.status;
  const body = err.response?.data;
  const msg = (body && (body.message || body.error?.message || body.error)) || err.message;
  return `HTTP ${status || 'N/A'}: ${String(msg).substring(0, 120)}`;
};

const checks = [
  ['YouTube', () => api.get('youtube', 'search', { part: 'snippet', q: 'news', type: 'channel', maxResults: 1 }),
    (d) => `search returned ${Array.isArray(d?.items) ? d.items.length : 0} item(s)`],
  ['X/Twitter', () => api.get('twitter', 'user', { username: 'nasa' }),
    (d) => (JSON.stringify(d || {}).includes('rest_id') ? 'user lookup returned a profile' : 'responded (no rest_id in body)')],
  ['Instagram', () => api.post('instagram', 'api/instagram/userInfo', { username: 'instagram' }, { headers: { 'Content-Type': 'application/json' } }),
    (d) => (d && typeof d === 'object' ? 'userInfo returned a profile' : 'responded')],
  ['Facebook', () => api.get('facebook', 'search/pages', { query: 'nasa' }, { timeout: 20000 }),
    (d) => `page search returned ${Array.isArray(d?.results) ? d.results.length : 0} result(s)`],
];

async function main() {
  console.log(`\n🔍  Platform API check (${DIRECT ? 'DIRECT providers: fallback keys' : 'BluGate gateway'})\n`);
  console.log(`  Gateway             ${blugateClient.GATEWAY_BASE}`);
  console.log(`  BLUGATE_API_KEY     ${process.env.BLUGATE_API_KEY ? 'set' : '❌ NOT SET'}`);
  console.log(`  BLUGATE_CLIENT_CODE ${process.env.BLUGATE_CLIENT_CODE ? 'set' : '❌ NOT SET'}\n`);

  if (DIRECT) {
    console.log(`  BLUGATE_FALLBACK_ENABLED ${blugateClient.fallbackEnabled() ? 'true' : 'false (set it to true to test the fallback keys)'}`);
    for (const p of ['youtube', 'twitter', 'instagram', 'facebook']) console.log(`  ${p.padEnd(10)} direct key ${blugateClient.directReady(p) ? 'ready' : '❌ not ready'}`);
    console.log('');
  } else if (!blugateClient.hasCredentials()) {
    console.log('  BluGate credentials not configured. Add BLUGATE_API_KEY and BLUGATE_CLIENT_CODE to backend/.env.\n');
    process.exit(1);
  }

  for (const [platform, call, describe] of checks) {
    try {
      const res = await call();
      log(platform, PASS, describe(res.data));
    } catch (err) {
      log(platform, FAIL, errorText(err));
    }
  }

  const failed = results.filter((r) => r.includes('FAIL')).length;
  console.log(`\n  Passed: ${results.length - failed}  |  Failed: ${failed}\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
