import { expect, it } from 'vitest';
import { analyse, parse } from './kpi04.mjs';

const header = 'participant,scenario,method,seconds,completed\n';

it('compares completed attempts and reports unfinished ones separately', () => {
  const result = analyse(parse(header + 'x,A,manual,100,yes\ny,A,assisted,40,yes\nx,B,assisted,60,yes\ny,B,manual,900,no\n'));
  expect(result.participants).toBe(2);
  expect(result.overall).toEqual({
    manual:{attempts:2, completed:1, medianSeconds:100},
    assisted:{attempts:2, completed:2, medianSeconds:50}, reductionPercent:50
  });
  expect(result.scenarios.B.reductionPercent).toBeNull();
});

it('rejects invalid and repeated measurements', () => {
  for (const row of ['x,A,manual,,yes', 'x,A,tool,1,yes', 'x,A,manual,-1,yes', 'x,A,manual,1,maybe']) {
    expect(() => parse(header + row)).toThrow(/row 2/);
  }
  expect(() => parse(header + 'x,A,manual,1,yes\nx,A,assisted,1,yes')).toThrow(/only once/);
  expect(() => parse('a,b')).toThrow(/columns/);
});
