// Summarize KPI-04 timings recorded by real participants. See docs/kpi04/README.md.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const header = ['participant', 'scenario', 'method', 'seconds', 'completed'];

export function parse(csv) {
  const [first, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (first?.trim() !== header.join(',')) throw Error('Expected columns: ' + header.join(','));
  const seen = new Set();
  return lines.map((line, index) => {
    const [participant, scenario, method, time, completed, ...extra] = line.split(',').map(cell => cell.trim());
    const seconds = Number(time);
    if (extra.length || !participant || !scenario || !['manual', 'assisted'].includes(method) ||
        !time || !Number.isFinite(seconds) || seconds <= 0 || !['yes', 'no'].includes(completed)) {
      throw Error('Invalid row ' + (index + 2));
    }
    const key = participant + '\n' + scenario;
    // Repeating a scenario measures memory of the first attempt, not the method.
    if (seen.has(key)) throw Error('Row ' + (index + 2) + ': a participant may do each scenario only once');
    seen.add(key);
    return {participant, scenario, method, seconds, completed:completed === 'yes'};
  });
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function analyse(rows) {
  const group = selected => Object.fromEntries(['manual', 'assisted'].map(method => {
    const all = selected.filter(row => row.method === method);
    const done = all.filter(row => row.completed);
    return [method, {attempts:all.length, completed:done.length, medianSeconds:median(done.map(row => row.seconds))}];
  }));
  const reduction = ({manual, assisted}) => manual.medianSeconds === null || assisted.medianSeconds === null
    ? null : Number((100 * (1 - assisted.medianSeconds / manual.medianSeconds)).toFixed(1));
  const summary = selected => { const result = group(selected); return {...result, reductionPercent:reduction(result)}; };
  return {
    participants:new Set(rows.map(row => row.participant)).size,
    overall:summary(rows),
    scenarios:Object.fromEntries([...new Set(rows.map(row => row.scenario))].sort()
      .map(scenario => [scenario, summary(rows.filter(row => row.scenario === scenario))]))
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = parse(await readFile(process.argv[2] ?? 'docs/kpi04/timings.csv', 'utf8'));
  if (!rows.length) {
    console.error('No measurements yet. Record real participants in docs/kpi04/timings.csv first.');
    process.exitCode = 1;
  } else console.log(JSON.stringify(analyse(rows), null, 2));
}
