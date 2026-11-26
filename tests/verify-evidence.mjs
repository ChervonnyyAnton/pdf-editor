import { createHash } from 'node:crypto';
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import istanbul from 'istanbul-lib-coverage';
import { parse } from 'yaml';
import { appName, appSource, instrumentApp } from './coverage-source.mjs';
import { criticalTitle, projects, releaseFiles, releaseManifest, releaseTitle, releaseUrl, sampleName, sha256 } from './release-settings.mjs';

const output = 'reports';
const coverageDir = process.env.PDF_COVERAGE_DIR || 'test-results';
const readJSON = file => JSON.parse(readFileSync(file, 'utf8'));
const writeJSON = (file, value) => writeFileSync(join(output, file), JSON.stringify(value, null, 2) + '\n');
const sourceDigest = createHash('sha256').update(readFileSync(appSource)).digest('hex');
const publicCheck = process.argv.includes('--pages');
mkdirSync(output, { recursive: true });

function browserReport(path) {
  const report = readJSON(path);
  const cases = [];
  function collect(suite) {
    for (const spec of suite.specs) {
      for (const item of spec.tests) {
        const last = item.results.at(-1);
        const attached = name => {
          const data = last?.attachments.find(attachment => attachment.name === name)?.body;
          return data && JSON.parse(Buffer.from(data, 'base64').toString('utf8'));
        };
        cases.push({
          title: spec.title, file: spec.file, line: spec.line, project: item.projectName,
          status: last?.status, expected: item.expectedStatus, retry: last?.retry,
          attempts: item.results.length,
          release: attached('release-digests'), sample: attached('public-sample-evidence'),
        });
      }
    }
    for (const child of suite.suites ?? []) collect(child);
  }
  for (const suite of report.suites) collect(suite);
  return { url: report.config.metadata.appUrl, cases, stats: report.stats, errors: report.errors };
}

function assertCoverageShape(counters, seed, label) {
  for (const [map, counts] of [['statementMap', 's'], ['fnMap', 'f'], ['branchMap', 'b']]) {
    if (!isDeepStrictEqual(counters?.[map], seed[map])
      || !isDeepStrictEqual(Object.keys(counters[counts] ?? {}), Object.keys(seed[counts]))) {
      throw new Error(`Coverage map from ${label} differs from the static ${map}`);
    }
    for (const [id, value] of Object.entries(counters[counts])) {
      const hits = counts === 'b' ? value : [value];
      if (!Array.isArray(hits) || (counts === 'b' && hits.length !== seed.b[id].length)
        || !hits.every(hit => Number.isSafeInteger(hit) && hit >= 0)) {
        throw new Error(`Invalid ${counts} counter ${id} from ${label}`);
      }
    }
  }
}

function functionReport(browser, seed) {
  const map = istanbul.createCoverageMap({ [appSource]: seed });
  const witnesses = new Map(Object.keys(seed.f).map(id => [id, []]));
  const passingCases = browser.cases.filter(item => item.status === 'passed' && item.expected === 'passed');
  const passed = new Set(passingCases.map(item => JSON.stringify([item.title, item.project, item.retry])));
  if (passed.size !== passingCases.length) throw new Error('Passing test titles must be unique per project');
  const paths = globSync('**/app-code-coverage.json', { cwd: coverageDir });
  for (const path of paths) {
    const result = readJSON(join(coverageDir, path));
    if (!passed.has(JSON.stringify([result.title, result.project, result.retry]))) continue;
    if (result.sourceDigest !== sourceDigest) throw new Error(`Stale counters from ${result.title}`);
    const counters = result.coverage[appSource];
    assertCoverageShape(counters, seed, result.title);
    map.merge({ [appSource]: counters });
    for (const [id, hits] of Object.entries(counters.f)) {
      if (hits) witnesses.get(id).push(result.title);
    }
  }
  const covered = map.fileCoverageFor(appSource);
  const data = covered.toJSON();
  const summary = covered.toSummary().toJSON();
  const definitions = Object.entries(data.fnMap).map(([id, entry]) => ({
    name: entry.name, line: entry.decl.start.line, column: entry.decl.start.column + 1,
    firstLine: entry.loc.start.line, lastLine: entry.loc.end.line,
    hits: data.f[id], tests: witnesses.get(id),
  }));
  const report = { source: appSource, sourceDigest, summary, definitions };
  writeJSON('function-coverage.json', report);
  writeJSON('istanbul-coverage.json', map.toJSON());
  return report;
}

function caseEvidence(browser, references) {
  return references.map(reference => {
    const { title, projects: required } = typeof reference === 'string' ? { title: reference } : reference;
    const candidates = browser.cases.filter(item => item.title === title);
    if (new Set(candidates.map(item => item.file + ':' + item.line)).size > 1) {
      throw new Error(`Ambiguous title: ${title}`);
    }
    const selected = required ?? [...new Set(candidates.map(item => item.project))];
    const cases = selected.map(project => candidates.find(item => item.project === project) ?? { project, status: 'missing' });
    const passed = cases.length > 0 && cases.every(item => item.status === 'passed' && item.expected === 'passed');
    return { title, passed, cases };
  });
}

function perfEvidence() {
  const evidence = readJSON('reports/k6/result.json');
  const target = new URL(evidence.target);
  const thresholds = {
    'checks{gate:html}': ['rate==1'],
    http_req_duration: ['p(95)<1000', 'p(99)<2000'],
    http_req_failed: ['rate<0.01'],
    http_req_waiting: ['p(95)<1000'],
  };
  const requests = evidence.metrics.http_reqs.values.count;
  const checks = ['status is 200', 'has DOCTYPE', 'has html tag', 'has head tag', 'has body tag'];
  const passed = target.protocol === 'http:' && target.hostname === '127.0.0.1'
    && target.pathname === `/${appName}/` && requests > 0
    && JSON.stringify(evidence.stages) === JSON.stringify([
      { duration: '5s', target: 3 }, { duration: '15s', target: 3 }, { duration: '5s', target: 0 },
    ])
    && Object.entries(thresholds).every(([metric, predicates]) =>
      predicates.every(predicate => evidence.metrics[metric]?.thresholds?.[predicate]?.ok === true))
    && checks.every(name => evidence.root_group.checks.some(check =>
      check.name === name && check.passes === requests && check.fails === 0));
  return {
    passed, target: target.href, requests,
    duration: evidence.metrics.http_req_duration.values,
    waiting: evidence.metrics.http_req_waiting.values,
    errorRate: evidence.metrics.http_req_failed.values.rate,
  };
}

function pagesEvidence(build, deployed) {
  const { jobs } = parse(readFileSync('.github/workflows/ci-cd.yml', 'utf8'));
  const testStep = jobs.test.steps.findIndex(step => step.run === 'npm test');
  const verification = jobs.test.steps.findIndex(step => step.run === 'npm run verify:evidence');
  const packageStep = jobs.test.steps.findIndex(step => step.name === 'Package the verified Pages artifact');
  const upload = jobs.test.steps.findIndex(step => step.with?.name === 'github-pages');
  const smokeTest = jobs.smoke.steps.findIndex(step => step.run === 'npm test');
  const uploadSamples = jobs.smoke.steps.findIndex(step => step.with?.name === 'public-pdf-samples');
  const finalGate = jobs.smoke.steps.findIndex(step => step.run === 'npm run verify:evidence -- --pages');
  const workflow = testStep >= 0 && verification > testStep && packageStep > verification
    && upload > packageStep && jobs.deploy.needs === 'test' && jobs.smoke.needs === 'deploy'
    && smokeTest >= 0 && uploadSamples > smokeTest && finalGate > uploadSamples;
  const references = [releaseTitle, criticalTitle].map(title => ({ title, projects }));
  const localCases = caseEvidence(build, references);
  const manifest = releaseManifest();
  const httpFiles = Object.keys(manifest).filter(file => file !== '.nojekyll').sort();
  const matchesArtifact = report => projects.every(project => {
    const release = report.cases.find(item => item.title === releaseTitle && item.project === project)?.release;
    const expected = project === 'chromium' ? httpFiles : [...releaseFiles].sort();
    return JSON.stringify(release?.manifest) === JSON.stringify(manifest)
      && JSON.stringify(release?.files.slice().sort()) === JSON.stringify(expected);
  });
  const local = workflow && localCases.every(item => item.passed) && matchesArtifact(build);
  if (!deployed) {
    if (local) writeJSON('release-manifest.json', manifest);
    return { passed: false, pending: local, workflow, localCases, files: httpFiles.length };
  }
  const publicCases = caseEvidence(deployed, references);
  const files = new Set(globSync(`**/${sampleName}`, { cwd: coverageDir }));
  const samples = projects.map(project => {
    const sample = deployed.cases.find(item => item.title === criticalTitle && item.project === project)?.sample;
    if (!sample || !files.has(sample.file)) return;
    const bytes = readFileSync(join(coverageDir, sample.file));
    if (sample.bytes !== bytes.length || sample.sha256 !== sha256(bytes)) return;
    return { project, ...sample };
  }).filter(Boolean);
  const revision = process.env.GITHUB_SHA;
  const run = process.env.GITHUB_RUN_ID;
  const artifact = process.env.PDF_SAMPLES_ARTIFACT_URL;
  const publishedSamples = /^[a-f0-9]{40}$/.test(revision ?? '') && /^\d+$/.test(run ?? '')
    && new RegExp(`^https://github\\.com/[^/]+/${appName}/actions/runs/${run}/artifacts/[0-9]+$`, 'i').test(artifact ?? '');
  const passed = local && new URL(deployed.url).href.toLowerCase() === releaseUrl
    && publicCases.every(item => item.passed) && samples.length === projects.length && publishedSamples
    && deployed.stats.unexpected === 0 && deployed.errors.length === 0 && matchesArtifact(deployed);
  return { passed, workflow, localCases, publicCases, url: deployed.url, samples, revision, run, artifact, files: httpFiles.length };
}

const build = browserReport(process.env.PDF_BUILD_REPORT || 'reports/build-tests.json');
// The implicit else locations lack coordinates. Normalize them exactly as in saved snapshots.
const seed = JSON.parse(JSON.stringify(instrumentApp().coverage));
const functions = publicCheck ? readJSON('reports/function-coverage.json') : functionReport(build, seed);
const counters = readJSON('reports/istanbul-coverage.json')[appSource];
assertCoverageShape(counters, seed, 'istanbul-coverage.json');
const summary = istanbul.createFileCoverage(counters).toSummary().toJSON();
const coverageMetrics = ['functions', 'lines', 'statements', 'branches'];
const counts = summary.functions;
const documentedFunctions = [...readFileSync('docs/function-map.md', 'utf8').matchAll(/^\| (\d+:\d+) \|/gm)]
  .map(match => match[1]).sort();
const actualFunctions = Object.values(seed.fnMap).map(({ decl: { start } }) =>
  `${start.line}:${start.column + 1}`).sort();
const completeMap = JSON.stringify(documentedFunctions) === JSON.stringify(actualFunctions);
if (!completeMap) console.error('Function locations in docs/function-map.md differ from Istanbul');
const allCoverage = completeMap && functions.sourceDigest === sourceDigest
  && isDeepStrictEqual(summary, functions.summary)
  && coverageMetrics.every(metric => {
    const { covered, total, skipped } = summary[metric];
    return total > 0 && covered === total && skipped === 0;
  })
  && Object.values(counters.s).every(hits => hits > 0)
  && Object.values(counters.f).every(hits => hits > 0)
  && Object.values(counters.b).every(branch => branch.every(hits => hits > 0))
  && functions.definitions.length === counts.total
  && functions.definitions.every((definition, id) => {
    const { name, decl: { start } } = seed.fnMap[id];
    return definition.name === name && definition.line === start.line
      && definition.column === start.column + 1 && definition.hits === counters.f[id]
      && definition.tests.length > 0;
  });

for (const metric of coverageMetrics) {
  const { covered, total, pct } = summary[metric];
  console.log(`${metric}: ${covered}/${total} (${pct}%)`);
}
for (const [id, hits] of Object.entries(counters.f)) {
  if (hits) continue;
  const { name, decl: { start } } = counters.fnMap[id];
  console.log(`uncovered function ${appSource}:${start.line}:${start.column + 1} ${name}`);
}
for (const [id, hits] of Object.entries(counters.s)) {
  if (hits) continue;
  const { line, column } = counters.statementMap[id].start;
  console.log(`uncovered statement ${appSource}:${line}:${column + 1}`);
}
for (const [id, hits] of Object.entries(counters.b)) {
  const { type, locations } = counters.branchMap[id];
  for (const [index, hit] of hits.entries()) {
    if (hit) continue;
    const { line, column } = locations[index].start.line ? locations[index].start : counters.branchMap[id].loc.start;
    console.log(`uncovered branch ${appSource}:${line}:${column + 1} (${type} ${id}:${index})`);
  }
}
if (process.argv.includes('--coverage') || process.argv.includes('--functions')) {
  if (!allCoverage) process.exitCode = 1;
} else {
  const deployed = publicCheck ? browserReport('reports/pages-tests.json') : undefined;
  const expected = ['docs/specification.md', 'docs/common-requirements.md'].flatMap(file =>
    [...readFileSync(file, 'utf8').matchAll(/^\| ((?:[CE]-[FN]|QA-N)\d{2}) \|/gm)].map(match => match[1])).sort();
  const appMap = readJSON('tests/requirements-app.json');
  const commonMap = readJSON('tests/requirements-common.json');
  const mappings = { ...appMap, ...commonMap };
  const mappedIDs = [...Object.keys(appMap), ...Object.keys(commonMap)].sort();
  if (JSON.stringify(expected) !== JSON.stringify(mappedIDs) || new Set(expected).size !== expected.length) {
    throw new Error(`Requirement IDs differ. Missing: ${expected.filter(id => !mappedIDs.includes(id))}. Extra: ${mappedIDs.filter(id => !expected.includes(id))}`);
  }

  const proofs = {
    perf: perfEvidence(), pages: pagesEvidence(build, deployed),
    functions: { passed: allCoverage, counts, metrics: summary },
  };
  const rows = expected.filter(id => mappings[id].proof !== 'traceability').map(id => {
    const mapping = mappings[id];
    const tests = caseEvidence(build, Array.isArray(mapping) ? mapping : mapping.tests ?? []);
    const proof = proofs[mapping.proof];
    if (mapping.proof && !proof) throw new Error(`Unrecognized proof on ${id}: ${mapping.proof}`);
    if (!tests.length && !proof) throw new Error(`No evidence declared for ${id}`);
    const status = tests.every(test => test.passed)
      ? proof?.pending ? 'pending-pages' : !proof || proof.passed ? 'passed' : 'open'
      : 'open';
    return { id, status, tests, proof: mapping.proof };
  });
  for (const id of expected.filter(id => mappings[id].proof === 'traceability')) {
    rows.push({
      id, status: rows.every(row => row.status === 'passed') ? 'passed'
        : rows.some(row => row.status === 'open') ? 'open' : 'pending-pages',
      tests: [], proof: 'traceability',
    });
  }
  rows.sort((a, b) => a.id.localeCompare(b.id));
  const passed = rows.filter(row => row.status === 'passed').length;
  writeJSON(publicCheck ? 'requirements-final.json' : 'requirements-build.json', {
    app: appName, sourceDigest, build: { url: build.url, stats: build.stats },
    ...(deployed && { pages: { url: deployed.url, stats: deployed.stats } }),
    total: expected.length, passed, requirements: rows, proofs,
  });
  if (new URL(build.url).hostname !== '127.0.0.1' || build.stats.unexpected > 0 || build.errors.length) {
    console.error('Local browser report contains unexpected failures or has an unexpected URL');
    process.exitCode = 1;
  }
  for (const row of rows.filter(row => row.status !== 'passed')) {
    console.log(`${row.id}: ${row.status}`, row.tests.filter(test => !test.passed).map(test =>
      [test.title, test.cases.map(item => `${item.project}:${item.status}`)]));
  }
  console.log(`Requirements: ${passed}/${expected.length} passed`);
  if (rows.some(row => row.status === 'open') || (publicCheck && passed !== expected.length)) process.exitCode = 1;
}
