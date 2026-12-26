/**
 * Tests for check_conformance tool
 *
 * Tests conformance checking of SAP Order-to-Cash process flows
 * against the expected O2C reference model.
 * Uses Jest with ESM support.
 */

import { jest } from '@jest/globals';
import { SAPAdapter } from '../adapters/adapter.js';
import { SyntheticAdapter } from '../adapters/synthetic/index.js';
import {
  CheckConformanceSchema,
  checkConformanceTool,
  executeCheckConformance,
} from '../tools/check_conformance.js';

describe('CheckConformanceSchema', () => {
  describe('input validation', () => {
    it('should accept valid input with all fields', () => {
      const input = {
        doc_numbers: ['0000012345', '0000012346'],
        include_deviations: true,
        severity_filter: 'all' as const,
      };

      const result = CheckConformanceSchema.parse(input);

      expect(result.doc_numbers).toEqual(['0000012345', '0000012346']);
      expect(result.include_deviations).toBe(true);
      expect(result.severity_filter).toBe('all');
    });

    it('should apply defaults for optional fields', () => {
      const input = {};

      const result = CheckConformanceSchema.parse(input);

      expect(result.include_deviations).toBe(true);
      expect(result.severity_filter).toBe('all');
      expect(result.doc_numbers).toBeUndefined();
    });

    it('should accept specific severity filter values', () => {
      const severities: Array<'all' | 'critical' | 'major' | 'minor'> = [
        'all',
        'critical',
        'major',
        'minor',
      ];

      for (const severity of severities) {
        const input = { severity_filter: severity };
        const result = CheckConformanceSchema.parse(input);
        expect(result.severity_filter).toBe(severity);
      }
    });

    it('should reject invalid severity filter', () => {
      const input = { severity_filter: 'high' }; // Invalid

      expect(() => CheckConformanceSchema.parse(input)).toThrow();
    });

    it('should reject non-boolean include_deviations', () => {
      const input = { include_deviations: 'yes' };

      expect(() => CheckConformanceSchema.parse(input)).toThrow();
    });

    it('should accept empty doc_numbers array', () => {
      const input = { doc_numbers: [] };

      const result = CheckConformanceSchema.parse(input);
      expect(result.doc_numbers).toEqual([]);
    });

    it('should accept array of document numbers', () => {
      const input = {
        doc_numbers: ['0000012345', '0000012346', '0000012347'],
      };

      const result = CheckConformanceSchema.parse(input);
      expect(result.doc_numbers?.length).toBe(3);
    });
  });
});

describe('checkConformanceTool', () => {
  it('should have correct tool definition', () => {
    expect(checkConformanceTool.name).toBe('check_conformance');
    expect(checkConformanceTool.description).toContain('conformance');
    expect(checkConformanceTool.description).toContain('reference model');
    expect(checkConformanceTool.inputSchema.properties).toHaveProperty('doc_numbers');
    expect(checkConformanceTool.inputSchema.properties).toHaveProperty('include_deviations');
    expect(checkConformanceTool.inputSchema.properties).toHaveProperty('severity_filter');
  });

  it('should have array type for doc_numbers property', () => {
    expect(checkConformanceTool.inputSchema.properties.doc_numbers.type).toBe('array');
  });

  it('should have boolean type for include_deviations property', () => {
    expect(checkConformanceTool.inputSchema.properties.include_deviations.type).toBe('boolean');
  });

  it('should have enum for severity_filter property', () => {
    expect(checkConformanceTool.inputSchema.properties.severity_filter.enum).toContain('all');
    expect(checkConformanceTool.inputSchema.properties.severity_filter.enum).toContain('critical');
    expect(checkConformanceTool.inputSchema.properties.severity_filter.enum).toContain('major');
    expect(checkConformanceTool.inputSchema.properties.severity_filter.enum).toContain('minor');
  });

  it('should describe deviation types', () => {
    expect(checkConformanceTool.description).toContain('deviation');
  });
});

describe('O2C Reference Model', () => {
  // Test the expected sequence in the O2C reference model
  const referenceSequence = [
    { activity: 'Order Created', category: 'C', required: true },
    { activity: 'Delivery Created', category: 'J', required: true },
    { activity: 'Goods Issued', category: 'J', required: false },
    { activity: 'Invoice Created', category: 'M', required: true },
    { activity: 'Payment Received', category: 'P', required: false },
  ];

  it('should have Order Created as first required activity', () => {
    expect(referenceSequence[0]?.activity).toBe('Order Created');
    expect(referenceSequence[0]?.required).toBe(true);
  });

  it('should have Delivery Created as required activity', () => {
    const delivery = referenceSequence.find(s => s.activity === 'Delivery Created');
    expect(delivery?.required).toBe(true);
  });

  it('should have Invoice Created as required activity', () => {
    const invoice = referenceSequence.find(s => s.activity === 'Invoice Created');
    expect(invoice?.required).toBe(true);
  });

  it('should have Goods Issued as optional activity', () => {
    const gi = referenceSequence.find(s => s.activity === 'Goods Issued');
    expect(gi?.required).toBe(false);
  });

  it('should have Payment Received as optional activity', () => {
    const payment = referenceSequence.find(s => s.activity === 'Payment Received');
    expect(payment?.required).toBe(false);
  });

  it('should maintain correct sequence order', () => {
    const orderIndex = referenceSequence.findIndex(s => s.activity === 'Order Created');
    const deliveryIndex = referenceSequence.findIndex(s => s.activity === 'Delivery Created');
    const invoiceIndex = referenceSequence.findIndex(s => s.activity === 'Invoice Created');

    expect(orderIndex).toBeLessThan(deliveryIndex);
    expect(deliveryIndex).toBeLessThan(invoiceIndex);
  });
});

describe('Deviation Detection Logic', () => {
  type DeviationType =
    | 'missing_activity'
    | 'wrong_order'
    | 'skipped_step'
    | 'repeated_activity'
    | 'unexpected_activity';
  type DeviationSeverity = 'critical' | 'major' | 'minor';

  interface Deviation {
    doc_number: string;
    deviation_type: DeviationType;
    severity: DeviationSeverity;
    description: string;
    expected?: string;
    actual?: string;
  }

  function detectMissingActivity(
    docNumber: string,
    hasDelivery: boolean,
    hasInvoice: boolean
  ): Deviation[] {
    const deviations: Deviation[] = [];

    if (!hasDelivery) {
      deviations.push({
        doc_number: docNumber,
        deviation_type: 'missing_activity',
        severity: 'critical',
        description: 'Delivery document missing - required step skipped',
        expected: 'Delivery Created',
        actual: 'Not found',
      });
    }

    if (!hasInvoice) {
      deviations.push({
        doc_number: docNumber,
        deviation_type: 'missing_activity',
        severity: 'critical',
        description: 'Invoice document missing - required step skipped',
        expected: 'Invoice Created',
        actual: 'Not found',
      });
    }

    return deviations;
  }

  function detectWrongOrder(
    docNumber: string,
    orderDate: Date,
    deliveryDate: Date,
    invoiceDate: Date
  ): Deviation[] {
    const deviations: Deviation[] = [];

    if (deliveryDate < orderDate) {
      deviations.push({
        doc_number: docNumber,
        deviation_type: 'wrong_order',
        severity: 'major',
        description: 'Delivery created before order',
        expected: 'Order -> Delivery',
        actual: 'Delivery -> Order',
      });
    }

    if (invoiceDate < deliveryDate) {
      deviations.push({
        doc_number: docNumber,
        deviation_type: 'wrong_order',
        severity: 'major',
        description: 'Invoice created before delivery',
        expected: 'Delivery -> Invoice',
        actual: 'Invoice -> Delivery',
      });
    }

    return deviations;
  }

  it('should detect missing delivery', () => {
    const deviations = detectMissingActivity('0000012345', false, true);
    expect(deviations.length).toBe(1);
    expect(deviations[0]?.deviation_type).toBe('missing_activity');
    expect(deviations[0]?.description).toContain('Delivery');
  });

  it('should detect missing invoice', () => {
    const deviations = detectMissingActivity('0000012345', true, false);
    expect(deviations.length).toBe(1);
    expect(deviations[0]?.deviation_type).toBe('missing_activity');
    expect(deviations[0]?.description).toContain('Invoice');
  });

  it('should detect multiple missing activities', () => {
    const deviations = detectMissingActivity('0000012345', false, false);
    expect(deviations.length).toBe(2);
  });

  it('should not detect deviations for complete flow', () => {
    const deviations = detectMissingActivity('0000012345', true, true);
    expect(deviations.length).toBe(0);
  });

  it('should classify missing activities as critical', () => {
    const deviations = detectMissingActivity('0000012345', false, true);
    expect(deviations[0]?.severity).toBe('critical');
  });

  it('should detect wrong order: delivery before order', () => {
    const orderDate = new Date('2024-01-15');
    const deliveryDate = new Date('2024-01-14');
    const invoiceDate = new Date('2024-01-16');

    const deviations = detectWrongOrder('0000012345', orderDate, deliveryDate, invoiceDate);
    expect(deviations.some(d => d.description.includes('Delivery created before order'))).toBe(
      true
    );
  });

  it('should detect wrong order: invoice before delivery', () => {
    const orderDate = new Date('2024-01-14');
    const deliveryDate = new Date('2024-01-16');
    const invoiceDate = new Date('2024-01-15');

    const deviations = detectWrongOrder('0000012345', orderDate, deliveryDate, invoiceDate);
    expect(deviations.some(d => d.description.includes('Invoice created before delivery'))).toBe(
      true
    );
  });

  it('should classify wrong order as major severity', () => {
    const orderDate = new Date('2024-01-15');
    const deliveryDate = new Date('2024-01-14');
    const invoiceDate = new Date('2024-01-16');

    const deviations = detectWrongOrder('0000012345', orderDate, deliveryDate, invoiceDate);
    expect(deviations[0]?.severity).toBe('major');
  });
});

describe('Conformance Rate Calculation', () => {
  function calculateConformanceRate(totalCases: number, conformingCases: number): number {
    if (totalCases === 0) return 0;
    return Math.round((conformingCases / totalCases) * 10000) / 100;
  }

  it('should calculate 100% for all conforming cases', () => {
    const rate = calculateConformanceRate(10, 10);
    expect(rate).toBe(100);
  });

  it('should calculate 0% for no conforming cases', () => {
    const rate = calculateConformanceRate(10, 0);
    expect(rate).toBe(0);
  });

  it('should calculate 50% for half conforming', () => {
    const rate = calculateConformanceRate(10, 5);
    expect(rate).toBe(50);
  });

  it('should handle decimal percentages', () => {
    const rate = calculateConformanceRate(3, 1);
    expect(rate).toBeCloseTo(33.33, 1);
  });

  it('should return 0 for zero total cases', () => {
    const rate = calculateConformanceRate(0, 0);
    expect(rate).toBe(0);
  });
});

describe('Deviation Severity Summary', () => {
  type DeviationSeverity = 'critical' | 'major' | 'minor';

  interface SeveritySummary {
    critical: number;
    major: number;
    minor: number;
  }

  function summarizeSeverities(severities: DeviationSeverity[]): SeveritySummary {
    return {
      critical: severities.filter(s => s === 'critical').length,
      major: severities.filter(s => s === 'major').length,
      minor: severities.filter(s => s === 'minor').length,
    };
  }

  it('should count critical deviations', () => {
    const severities: DeviationSeverity[] = ['critical', 'critical', 'major'];
    const summary = summarizeSeverities(severities);
    expect(summary.critical).toBe(2);
  });

  it('should count major deviations', () => {
    const severities: DeviationSeverity[] = ['major', 'major', 'minor'];
    const summary = summarizeSeverities(severities);
    expect(summary.major).toBe(2);
  });

  it('should count minor deviations', () => {
    const severities: DeviationSeverity[] = ['minor', 'minor', 'minor'];
    const summary = summarizeSeverities(severities);
    expect(summary.minor).toBe(3);
  });

  it('should handle empty array', () => {
    const summary = summarizeSeverities([]);
    expect(summary.critical).toBe(0);
    expect(summary.major).toBe(0);
    expect(summary.minor).toBe(0);
  });

  it('should count mixed severities correctly', () => {
    const severities: DeviationSeverity[] = ['critical', 'major', 'minor', 'critical', 'major'];
    const summary = summarizeSeverities(severities);
    expect(summary.critical).toBe(2);
    expect(summary.major).toBe(2);
    expect(summary.minor).toBe(1);
  });
});

describe('Deviation Type Summary', () => {
  type DeviationType = 'missing_activity' | 'wrong_order' | 'skipped_step' | 'repeated_activity';

  interface DeviationTypeSummary {
    missing_activity: number;
    wrong_order: number;
    skipped_step: number;
    repeated_activity: number;
  }

  function summarizeDeviationTypes(types: DeviationType[]): DeviationTypeSummary {
    return {
      missing_activity: types.filter(t => t === 'missing_activity').length,
      wrong_order: types.filter(t => t === 'wrong_order').length,
      skipped_step: types.filter(t => t === 'skipped_step').length,
      repeated_activity: types.filter(t => t === 'repeated_activity').length,
    };
  }

  it('should count missing_activity deviations', () => {
    const types: DeviationType[] = ['missing_activity', 'missing_activity', 'wrong_order'];
    const summary = summarizeDeviationTypes(types);
    expect(summary.missing_activity).toBe(2);
  });

  it('should count wrong_order deviations', () => {
    const types: DeviationType[] = ['wrong_order', 'wrong_order'];
    const summary = summarizeDeviationTypes(types);
    expect(summary.wrong_order).toBe(2);
  });

  it('should count repeated_activity deviations', () => {
    const types: DeviationType[] = ['repeated_activity', 'repeated_activity', 'repeated_activity'];
    const summary = summarizeDeviationTypes(types);
    expect(summary.repeated_activity).toBe(3);
  });

  it('should handle empty array', () => {
    const summary = summarizeDeviationTypes([]);
    expect(summary.missing_activity).toBe(0);
    expect(summary.wrong_order).toBe(0);
    expect(summary.skipped_step).toBe(0);
    expect(summary.repeated_activity).toBe(0);
  });
});

describe('executeCheckConformance on sales orders', () => {
  const ORDER = '0000000001';

  interface FlowDoc {
    category: string;
    number: string;
    date: string;
    time?: string;
    refs?: string[];
  }

  /** A data source that holds one order with the given documents and goods issue dates. */
  function source(docs: FlowDoc[], goodsIssue: Record<string, string> = {}): SAPAdapter {
    return {
      name: 'test',
      getDocFlow: async () => ({
        root_document: ORDER,
        flow: docs.map(d => ({
          doc_type: '',
          doc_number: d.number,
          doc_category: d.category,
          status: '',
          created_date: d.date,
          created_time: d.time ?? '',
          items: (d.refs ?? []).map(ref_doc => ({ item_number: '10', ref_doc, quantity: 1 })),
        })),
      }),
      getDeliveryTiming: async ({ vbeln }: { vbeln: string }) => ({
        delivery_number: vbeln,
        header_timing: goodsIssue[vbeln] ? { actual_gi_date: goodsIssue[vbeln] } : {},
        item_timing: [],
      }),
    } as unknown as SAPAdapter;
  }

  const check = async (adapter: SAPAdapter): Promise<string[]> =>
    (await executeCheckConformance(adapter, { doc_numbers: [ORDER] })).deviations.map(
      d => `${d.deviation_type}:${d.activity}`
    );

  const order: FlowDoc = { category: 'C', number: ORDER, date: '2024-04-20', time: '08:00:00' };
  const delivery: FlowDoc = {
    category: 'J',
    number: '80',
    date: '2024-04-21',
    time: '09:00:00',
    refs: [ORDER],
  };
  const invoice: FlowDoc = {
    category: 'M',
    number: '90',
    date: '2024-04-23',
    time: '10:00:00',
    refs: ['80'],
  };

  it('passes an order that was delivered, issued and invoiced', async () => {
    const result = await executeCheckConformance(
      source([order, delivery, invoice], { '80': '2024-04-22' }),
      { doc_numbers: [ORDER] }
    );

    expect(result.deviations).toEqual([]);
    expect(result.conformance_rate).toBe(100);
  });

  it('reports the steps an order really lacks', async () => {
    expect(await check(source([order]))).toEqual([
      'missing_activity:delivery_created',
      'missing_activity:goods_issued',
      'missing_activity:invoice_created',
    ]);
    expect(await check(source([order, delivery, invoice]))).toEqual([
      'missing_activity:goods_issued',
    ]);
  });

  it('accepts goods issue and invoice on the day of the delivery', async () => {
    const sameDay = { ...invoice, date: delivery.date, time: '' };

    expect(await check(source([order, delivery, sameDay], { '80': delivery.date }))).toEqual([]);
  });

  it('reports an invoice made before its goods left', async () => {
    expect(await check(source([order, delivery, invoice], { '80': '2024-04-25' }))).toEqual([
      'wrong_order:invoice_created',
    ]);
  });

  it('reports an invoice made before its delivery, whatever the goods issue shows', async () => {
    const hourEarlier = { ...invoice, date: delivery.date, time: '08:30:00' };
    const dayEarlier = { ...invoice, date: '2024-04-20' };

    expect(await check(source([order, delivery, hourEarlier], { '80': delivery.date }))).toEqual([
      'wrong_order:invoice_created',
    ]);
    expect(await check(source([order, delivery, dayEarlier]))).toEqual([
      'missing_activity:goods_issued',
      'wrong_order:invoice_created',
    ]);
  });

  it('reports a delivery made before the order', async () => {
    const early = { ...delivery, date: '2024-04-19' };

    expect(await check(source([order, early, invoice], { '80': '2024-04-22' }))).toEqual([
      'wrong_order:delivery_created',
    ]);
  });

  it('does not call a second delivery after the first invoice a wrong order', async () => {
    const second = { ...delivery, number: '81', date: '2024-05-02' };
    const secondInvoice = { ...invoice, number: '91', date: '2024-05-04', refs: ['81'] };
    const found = await check(
      source([order, delivery, invoice, second, secondInvoice], {
        '80': '2024-04-22',
        '81': '2024-05-03',
      })
    );

    expect(found.filter(d => d.startsWith('wrong_order'))).toEqual([]);
  });

  it('says which steps the data cannot show', async () => {
    const result = await executeCheckConformance(
      source([order, delivery, invoice], { '80': '2024-04-22' }),
      { doc_numbers: [ORDER] }
    );

    expect(result.metadata.not_checked).toEqual([
      'credit_check',
      'order_confirmed',
      'picking_completed',
      'payment_received',
    ]);
  });

  it('does not report a missing goods issue when the delivery cannot be read', async () => {
    const broken = source([order, delivery, invoice]);
    broken.getDeliveryTiming = async () => {
      throw new Error('delivery is locked');
    };
    const result = await executeCheckConformance(broken, { doc_numbers: [ORDER] });

    expect(result.deviations.map(d => d.description)).toEqual([
      'Error analyzing case: delivery is locked',
    ]);
  });
});

describe('executeCheckConformance without order numbers', () => {
  const adapter = new SyntheticAdapter();

  beforeAll(() => adapter.initialize());

  it('checks the newest orders even when they are older than a month', async () => {
    const all = await adapter.searchDocText({ pattern: '.', doc_type: 'sales', limit: 1_000_000 });
    const newest = all
      .map(r => r.dates.created)
      .sort()
      .at(-1);
    const flow = jest.spyOn(adapter, 'getDocFlow');

    const result = await executeCheckConformance(adapter, { max_traces: 5 });
    const checked = flow.mock.calls.map(([params]) => params.vbeln);
    const first = await adapter.getSalesDocHeader({ vbeln: checked[0] ?? '' });

    expect(result.total_cases).toBe(5);
    expect(checked).toHaveLength(5);
    expect(first?.ERDAT).toBe(newest);
  });

  it('names the model that was used, not the one asked for', async () => {
    const result = await executeCheckConformance(adapter, {
      doc_numbers: ['0000000001'],
      model_id: 'p2p-detailed',
    });

    expect(result.metadata.reference_model).toBe('SAP O2C Standard v1.0');
  });

  it('says so when there are no orders, instead of reporting 0%', async () => {
    const empty = { name: 'test', searchDocText: async () => [] } as unknown as SAPAdapter;

    await expect(executeCheckConformance(empty, {})).rejects.toThrow(/no sales orders/i);
  });

  it('passes on a failed search', async () => {
    const broken = {
      name: 'test',
      searchDocText: async () => {
        throw new Error('search is down');
      },
    } as unknown as SAPAdapter;

    await expect(executeCheckConformance(broken, {})).rejects.toThrow('search is down');
  });
});
