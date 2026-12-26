import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { CSVAdapter } from '../adapters/csv/index.js';
import { executeAnalyzeSoD } from '../tools/analyze-sod.js';

const HEADER =
  'BUKRS,BELNR,GJAHR,BLART,BLDAT,BUDAT,CPUDT,CPUTM,MONAT,USNAM,TCODE,STBLG,STJAH,WAERS,PPNAM';
const doc = (belnr: string, user: string, tcode: string, reverses = '', parkedBy = '') =>
  `1000,${belnr},2024,SA,2024-03-13,2024-03-13,2024-03-13,10:15:00,03,${user},${tcode},${reverses},${reverses && '2024'},EUR,${parkedBy}`;

describe('analyze_sod', () => {
  const folder = mkdtempSync(join(tmpdir(), 'sod-'));
  let adapter: CSVAdapter;

  beforeAll(async () => {
    const file = join(folder, 'BKPF.csv');
    writeFileSync(
      file,
      [
        HEADER,
        doc('0000000001', 'REVERSER', 'FB50'),
        doc('0000000002', 'REVERSER', 'FB08', '0000000001'),
        doc('0000000003', 'PARKER', 'FBV2', '', 'PARKER'),
        doc('0000000004', 'RELEASER', 'FB50'),
        doc('0000000005', 'RELEASER', 'FBV2', '', 'SOMEONE'),
      ].join('\n')
    );
    adapter = new CSVAdapter([file]);
    await adapter.initialize();
  });

  afterAll(async () => {
    await adapter.shutdown();
    rmSync(folder, { recursive: true });
  });

  const conflictsOf = async (user: string) => {
    const { conflicts } = await executeAnalyzeSoD(adapter as never, { include_low_risk: true });
    return conflicts.filter(c => c.user === user).map(c => c.conflict_type);
  };

  it('reports a reversal as a reversal, not as an approval', async () => {
    expect(await conflictsOf('REVERSER')).toEqual(['post_and_reverse']);
  });

  it('still reports parking and posting the same document', async () => {
    expect(await conflictsOf('PARKER')).toContain('park_and_post');
  });

  it('still reports a user who posts entries and releases parked ones', async () => {
    expect(await conflictsOf('RELEASER')).toEqual(['post_and_approve']);
  });
});
