import { afterEach, describe, expect, it } from '@jest/globals';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { CSVAdapter } from '../adapters/csv/index.js';
import { executeAnalyzeJournalEntries } from '../tools/analyze-journal-entries.js';
import { executeGenerateFIAssessment } from '../tools/generate-fi-assessment.js';

interface Posting {
  tcode?: string;
  date?: string;
  period?: string;
  amount?: number;
  header?: string;
  lines?: string[];
}

interface Columns {
  header?: boolean;
  line?: boolean;
  tcode?: boolean;
}

const MID_MONTH = '2024-03-13';
const MONTH_END = '2024-03-29';

describe('missing explanations', () => {
  const folders: string[] = [];
  let adapter: CSVAdapter | undefined;

  afterEach(async () => {
    await adapter?.shutdown();
    adapter = undefined;
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
  });

  const load = async (postings: Posting[], columns: Columns = {}) => {
    const { header = true, line = true, tcode = true } = columns;
    const bkpf = [
      'BUKRS,BELNR,GJAHR,BLART,BLDAT,BUDAT,CPUDT,CPUTM,MONAT,USNAM,WAERS' +
        (tcode ? ',TCODE' : '') +
        (header ? ',BKTXT' : ''),
    ];
    const bseg = ['BUKRS,BELNR,GJAHR,BUZEI,BSCHL,KOART,SHKZG,WRBTR,HKONT' + (line ? ',SGTXT' : '')];
    postings.forEach((p, i) => {
      const belnr = String(i + 1).padStart(10, '0');
      const date = p.date ?? MID_MONTH;
      bkpf.push(
        `1000,${belnr},2024,SA,${date},${date},${date},10:15:00,${p.period ?? '03'},POSTER,EUR` +
          (tcode ? `,${p.tcode ?? 'FB50'}` : '') +
          (header ? `,"${p.header ?? ''}"` : '')
      );
      (p.lines ?? ['', '']).forEach((text, n) =>
        bseg.push(
          `1000,${belnr},2024,00${n + 1},${n ? 50 : 40},S,${n ? 'H' : 'S'},${p.amount ?? 20123.45},00004000${n}0` +
            (line ? `,"${text}"` : '')
        )
      );
    });
    const folder = mkdtempSync(join(tmpdir(), 'je-'));
    folders.push(folder);
    writeFileSync(join(folder, 'BKPF.csv'), bkpf.join('\n'));
    writeFileSync(join(folder, 'BSEG.csv'), bseg.join('\n'));
    adapter = new CSVAdapter([join(folder, 'BKPF.csv'), join(folder, 'BSEG.csv')]);
    await adapter.initialize();
  };

  const check = async (input: Record<string, unknown> = { include_low_severity: true }) => {
    const { anomalies, summary } = await executeAnalyzeJournalEntries(adapter as never, input);
    return {
      found: anomalies.filter(a => a.anomaly_type === 'missing_explanation'),
      limits: summary.limits,
    };
  };

  it('reports a manual entry whose header and line texts are all blank', async () => {
    await load([{}]);
    const { found, limits } = await check();
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ belnr: '0000000001', severity: 'medium', amount: 20123.45 });
    expect(limits).toEqual([]);
  });

  it('accepts an explanation in the header or on any line', async () => {
    await load([
      { header: 'Accrual March audit fee' },
      { lines: ['', 'Reclass travel to cost centre 4711'] },
      { header: '調整' },
    ]);
    expect((await check()).found).toEqual([]);
  });

  it('does not count filler as an explanation', async () => {
    const fillers = ['.', '-', '*', 'x', 'XXX', 'n/a', 'N.A.', 'none', '000'];
    await load(fillers.map(header => ({ header })));
    const { found } = await check();
    expect(found).toHaveLength(fillers.length);
    expect(found.map(a => a.evidence.texts_found)).toContainEqual(['n/a']);
  });

  it('ranks a large manual entry at closing above the others', async () => {
    await load([
      { date: MONTH_END, amount: 60123.45 },
      { date: MONTH_END, amount: 123.45 },
      { amount: 60123.45 },
      { amount: 123.45 },
      { date: MONTH_END, amount: 60123.45, tcode: 'AFAB' },
    ]);
    const { found } = await check();
    const severity = Object.fromEntries(found.map(a => [Number(a.belnr), a.severity]));
    expect(severity).toEqual({ 1: 'high', 2: 'medium', 3: 'medium', 4: 'low', 5: 'low' });
  });

  it('uses the approval threshold that the user set', async () => {
    await load([{ date: MONTH_END, amount: 60123.45 }]);
    const { found } = await check({ approval_threshold: 100000 });
    expect(found[0]?.severity).toBe('medium');
  });

  it('treats special periods as closing entries', async () => {
    await load([{ period: '13', amount: 60123.45 }]);
    expect((await check()).found[0]?.severity).toBe('high');
  });

  it('leaves automatic postings in mid-month alone', async () => {
    await load([{ tcode: 'MIRO' }]);
    expect((await check()).found).toEqual([]);
  });

  it.each([
    ['SGTXT', { line: false }],
    ['BKTXT', { header: false }],
  ])('says it could not check when the export has no %s column', async (column, columns) => {
    await load([{}, {}], columns);
    const { found, limits } = await check();
    expect(found).toEqual([]);
    expect(limits).toHaveLength(1);
    expect(limits[0]).toMatch(/^Missing explanations: 2 /);
    expect(limits[0]).toContain(column);
  });

  it('says it could not check a document without line items', async () => {
    await load([{ lines: [] }, { header: 'Accrual March audit fee' }]);
    const { found, limits } = await check();
    expect(found).toEqual([]);
    expect(limits[0]).toMatch(/^Missing explanations: 1 /);
  });

  it('says so when manual entries cannot be told apart without TCODE', async () => {
    await load([{}, { date: MONTH_END }], { tcode: false });
    const { found, limits } = await check();
    expect(found.map(a => a.severity)).toEqual(['low']);
    expect(limits).toEqual([expect.stringContaining('TCODE')]);
  });

  it('says how many findings there are when it lists only some', async () => {
    await load([{ amount: 12345.67 }, { amount: 12345.67 }, { amount: 12345.67 }]);
    const { found, limits } = await check({ max_results: 2 });
    expect(found).toHaveLength(2);
    expect(limits).toEqual([expect.stringMatching(/highest-scoring 2 of 3 findings/)]);
  });

  it('puts the findings and the gaps in the assessment report', async () => {
    await load([{ date: MONTH_END, amount: 60123.45 }]);
    const flagged = (await executeGenerateFIAssessment(adapter as never, {})) as { report: string };
    expect(flagged.report).toContain('1 journal entry without an explanation');
    expect(flagged.report).toContain('| Missing Explanation | 1 |');
    expect(flagged.report).toContain('Require a text');
    expect(flagged.report).not.toContain('Limits of this run');

    await adapter?.shutdown();
    await load([{}], { line: false });
    const gap = (await executeGenerateFIAssessment(adapter as never, {})) as { report: string };
    expect(gap.report).toMatch(/\*\*Limits of this run\*\*[\s\S]*SGTXT/);
  });
});
