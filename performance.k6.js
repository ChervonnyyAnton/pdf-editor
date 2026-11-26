import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '5s', target: 3 },   // Ramp up to 3 users
    { duration: '15s', target: 3 },  // Stay at 3 users
    { duration: '5s', target: 0 },   // Ramp down
  ],
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(95)', 'p(99)'],
  thresholds: {
    'checks{gate:html}': ['rate==1'],
    http_req_duration: ['p(95)<1000', 'p(99)<2000'], // 95th < 1s, 99th < 2s
    http_req_failed: ['rate<0.01'],                   // < 1% failures
    http_req_waiting: ['p(95)<1000'],
  },
};

export default function () {
  const params = {
    headers: { 'Accept': 'text/html,application/xhtml+xml' },
  };

  const res = http.get(__ENV.APP_URL, params);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'has DOCTYPE': (r) => r.body?.includes('<!DOCTYPE html>'),
    'has html tag': (r) => r.body?.includes('<html'),
    'has head tag': (r) => r.body?.includes('<head>'),
    'has body tag': (r) => r.body?.includes('<body>'),
  }, { gate: 'html' });
  check(res, { 'loads in <1s': (r) => r.timings.duration < 1000 });

  sleep(1);
}

export function handleSummary(data) {
  const result = { ...data, target: __ENV.APP_URL, stages: options.stages, recordedAt: new Date().toISOString() };
  return {
    stdout: JSON.stringify(data.metrics.http_req_duration.values) + '\n',
    'reports/k6/result.json': JSON.stringify(result, null, 2) + '\n',
  };
}
