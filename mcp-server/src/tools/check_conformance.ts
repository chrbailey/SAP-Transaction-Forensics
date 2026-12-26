/**
 * Tool: check_conformance
 *
 * Conformance Checking for SAP Processes (O2C and P2P)
 *
 * Compares actual SAP process flows against reference models
 * to detect deviations, score severity, and calculate conformance rates.
 *
 * Supports:
 * - O2C (Order-to-Cash): Sales order → Delivery → Invoice
 * - P2P (Purchase-to-Pay): PO → Goods Receipt → Invoice → Payment
 */

import { z } from 'zod';
import { SAPAdapter } from '../adapters/adapter.js';
import { createAuditContext } from '../logging/audit.js';
import { enforceRowLimit, withTimeout, getPolicyConfig } from '../policies/limits.js';
import {
  createChecker,
  Trace,
  getDefaultModel,
  getModelById,
  listModels,
  ReferenceModel,
} from '../conformance/index.js';
import { BPITrace } from '../adapters/bpi/index.js';
import { SearchResult } from '../types/sap.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Deviation severity levels
 */
export type DeviationSeverity = 'critical' | 'major' | 'minor';

/**
 * Types of process deviations
 */
export type DeviationType =
  | 'skipped_step'
  | 'wrong_order'
  | 'unexpected_activity'
  | 'missing_activity'
  | 'repeated_activity'
  | 'timing_violation';

/**
 * Individual deviation record
 */
export interface Deviation {
  /** Case identifier (typically sales order number) */
  case_id: string;
  /** Type of deviation detected */
  deviation_type: DeviationType;
  /** Severity classification */
  severity: DeviationSeverity;
  /** Human-readable description */
  description: string;
  /** Expected activity or sequence */
  expected: string;
  /** Actual activity or sequence observed */
  actual: string;
  /** Activity name where deviation occurred */
  activity?: string;
  /** Position in the process where deviation occurred */
  position?: number;
}

/**
 * Conformance check result
 */
export interface ConformanceResult {
  /** Overall conformance rate as percentage (0-100) */
  conformance_rate: number;
  /** Total number of cases analyzed */
  total_cases: number;
  /** Number of fully conforming cases */
  conforming_cases: number;
  /** Number of cases with deviations */
  non_conforming_cases: number;
  /** Breakdown by severity */
  severity_summary: {
    critical: number;
    major: number;
    minor: number;
  };
  /** Breakdown by deviation type */
  deviation_type_summary: Record<DeviationType, number>;
  /** Individual deviations (if include_deviations is true) */
  deviations: Deviation[];
  /** Analysis metadata */
  metadata: {
    analyzed_at: string;
    reference_model: string;
    /** Steps of the model that the data source has no record of, so nothing is said about them */
    not_checked?: string[];
    filters_applied: {
      doc_numbers?: string[];
      severity_filter: string;
    };
  };
}

/**
 * Reference model activity
 */
interface ReferenceActivity {
  name: string;
  required: boolean;
  order: number;
  /** Allowed predecessors (if order is flexible) */
  allowed_predecessors?: string[];
}

// ============================================================================
// O2C Reference Model
// ============================================================================

/**
 * Standard Order-to-Cash Reference Model
 * Defines the expected sequence of activities in SAP O2C process
 */
const O2C_REFERENCE_MODEL: ReferenceActivity[] = [
  {
    name: 'order_created',
    required: true,
    order: 1,
  },
  {
    name: 'credit_check',
    required: false,
    order: 2,
  },
  {
    name: 'order_confirmed',
    required: false,
    order: 3,
    allowed_predecessors: ['order_created', 'credit_check'],
  },
  {
    name: 'delivery_created',
    required: true,
    order: 4,
  },
  {
    name: 'picking_completed',
    required: false,
    order: 5,
  },
  {
    name: 'goods_issued',
    required: true,
    order: 6,
  },
  {
    name: 'invoice_created',
    required: true,
    order: 7,
  },
  {
    name: 'payment_received',
    required: false,
    order: 8,
  },
];

/**
 * Map SAP document/event types to reference model activities
 */
const ACTIVITY_MAPPING: Record<string, string> = {
  // Sales Order related
  C: 'order_created', // VBTYP_N = C (Sales Order)
  order: 'order_created',
  sales: 'order_created',
  order_created: 'order_created',

  // Delivery related
  J: 'delivery_created', // VBTYP_N = J (Delivery)
  delivery: 'delivery_created',
  delivery_created: 'delivery_created',

  // Goods Issue
  goods_issued: 'goods_issued',
  gi: 'goods_issued',

  // Invoice related
  M: 'invoice_created', // VBTYP_N = M (Invoice)
  invoice: 'invoice_created',
  invoice_created: 'invoice_created',
  billing: 'invoice_created',
};

// ============================================================================
// Zod Schema
// ============================================================================

/**
 * Zod schema for input validation
 */
export const CheckConformanceSchema = z.object({
  doc_numbers: z
    .array(z.string())
    .optional()
    .describe('Specific document numbers to check. If omitted, checks the newest orders.'),
  model_id: z
    .string()
    .optional()
    .describe(
      'Reference model ID for purchasing event logs (e.g., "p2p-simple", "p2p-detailed"). Sales orders always use the built-in model.'
    ),
  include_deviations: z
    .boolean()
    .default(true)
    .describe('Include detailed deviation information in results'),
  severity_filter: z
    .enum(['all', 'critical', 'major', 'minor'])
    .default('all')
    .describe('Filter results by severity level'),
  max_traces: z
    .number()
    .int()
    .min(1)
    .max(10000)
    .default(100)
    .describe('Maximum number of traces to analyze'),
});

export type CheckConformanceInput = z.infer<typeof CheckConformanceSchema>;

// ============================================================================
// Tool Definition
// ============================================================================

/**
 * Tool definition for MCP registration
 */
export const checkConformanceTool = {
  name: 'check_conformance',
  description: `Check conformance of SAP processes against reference models.

Supports both O2C (Order-to-Cash) and P2P (Purchase-to-Pay) processes.
Auto-detects the process type from the data adapter.

Available Models:
- o2c-simple: Basic O2C (Order → Delivery → GI → Invoice)
- o2c-detailed: Full O2C with credit check, picking, packing, payment
- p2p-simple: Basic P2P (PO → GR → Invoice → Payment)
- p2p-detailed: Full P2P with requisition, SRM approval, 3-way match

Detects deviations such as:
- Missing activities (required steps not performed)
- Wrong order (activities in incorrect sequence)
- Unexpected activities (not in reference model)
- Repeated activities (potential rework)

Severity levels:
- Critical: Missing required steps, wrong sequence of core activities
- Major: Skipped important optional steps, unexpected activities
- Minor: Repeated activities, minor sequence variations

Use this tool to:
- Audit process compliance across orders
- Identify process bottlenecks and exceptions
- Generate conformance reports
- Detect systematic process violations
- Compare actual vs expected process flows

Parameters:
- doc_numbers: Specific document numbers to check (optional)
- model_id: Reference model for purchasing event logs. Sales orders always use the built-in one
- include_deviations: Include detailed deviation list (default: true)
- severity_filter: Filter by 'all', 'critical', 'major', 'minor' (default: 'all')
- max_traces: Maximum traces to analyze (default: 100)

Returns:
- conformance_rate: Overall conformance percentage (0-100%)
- fitness_score: Alignment-based fitness (0-1)
- total_cases: Number of cases analyzed
- conforming_cases: Cases with no deviations
- deviations: Detailed deviation list
- top_deviations: Most common deviation patterns`,
  inputSchema: {
    type: 'object' as const,
    properties: {
      doc_numbers: {
        type: 'array',
        items: { type: 'string' },
        description: 'Specific document numbers to check (optional)',
      },
      model_id: {
        type: 'string',
        enum: ['o2c-simple', 'o2c-detailed', 'p2p-simple', 'p2p-detailed'],
        description:
          'Reference model ID for purchasing event logs. Sales orders always use the built-in model.',
      },
      include_deviations: {
        type: 'boolean',
        description: 'Include detailed deviation information (default: true)',
      },
      severity_filter: {
        type: 'string',
        enum: ['all', 'critical', 'major', 'minor'],
        description: 'Filter results by severity level (default: all)',
      },
      max_traces: {
        type: 'number',
        description: 'Maximum traces to analyze (default: 100)',
      },
    },
    required: [],
  },
};

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Map a raw activity/event type to the reference model activity name.
 * SAP document categories are case-sensitive, so they are looked up as they are.
 */
function mapToReferenceActivity(activityType: string): string | null {
  return ACTIVITY_MAPPING[activityType] ?? ACTIVITY_MAPPING[activityType.toLowerCase()] ?? null;
}

/**
 * Get the expected order position for an activity
 */
function getActivityOrder(activityName: string): number {
  const activity = O2C_REFERENCE_MODEL.find(a => a.name === activityName);
  return activity?.order ?? -1;
}

/**
 * Steps that no document in the flow stands for, such as credit checks
 */
const STEPS_NOT_IN_DATA = O2C_REFERENCE_MODEL.map(a => a.name).filter(
  name => !Object.values(ACTIVITY_MAPPING).includes(name)
);

/** One dated step of an order. Goods issue has a date but no time. */
interface Step {
  activity: string;
  date: string;
  time: string;
}

/**
 * True only when the data shows that a came before b. Two steps on the same day
 * count as in order unless both have a time. SAP stores an unset time as 000000.
 */
function happenedBefore(a: Step, b: Step): boolean {
  const digits = (value: string): string => value.replace(/\D/g, '');
  const [dayA, dayB] = [digits(a.date).slice(0, 8), digits(b.date).slice(0, 8)];
  if (!dayA || !dayB) return false;
  if (dayA !== dayB) return dayA < dayB;

  const [timeA, timeB] = [digits(a.time), digits(b.time)];
  return Number(timeA) > 0 && Number(timeB) > 0 && timeA < timeB;
}

/**
 * Analyze a single case (sales order) for conformance
 */
async function analyzeCase(
  adapter: SAPAdapter,
  orderNumber: string,
  config: { defaultTimeoutMs: number }
): Promise<{ conforming: boolean; deviations: Deviation[] }> {
  const deviations: Deviation[] = [];

  try {
    // Get document flow for this order
    const docFlow = await withTimeout(
      adapter.getDocFlow({ vbeln: orderNumber }),
      config.defaultTimeoutMs,
      'check_conformance:docflow'
    );

    if (!docFlow || !docFlow.flow || docFlow.flow.length === 0) {
      // No flow found - this is a deviation
      deviations.push({
        case_id: orderNumber,
        deviation_type: 'missing_activity',
        severity: 'critical',
        description: 'No document flow found for this order',
        expected: 'Complete O2C document flow',
        actual: 'No documents found',
      });
      return { conforming: false, deviations };
    }

    // Sort the documents of the flow into the steps they stand for
    const orders: Step[] = [];
    const deliveries: Array<Step & { number: string }> = [];
    const goodsIssues = new Map<string, Step>();
    const invoices: Array<Step & { deliveries: string[] }> = [];

    for (const flowDoc of docFlow.flow) {
      const activity = mapToReferenceActivity(flowDoc.doc_category || flowDoc.doc_type);
      const step = {
        activity: activity ?? '',
        date: flowDoc.created_date || '',
        time: flowDoc.created_time || '',
      };

      if (activity === 'order_created') {
        orders.push(step);
      } else if (activity === 'delivery_created') {
        deliveries.push({ ...step, number: flowDoc.doc_number });
        const timing = await withTimeout(
          adapter.getDeliveryTiming({ vbeln: flowDoc.doc_number }),
          config.defaultTimeoutMs,
          'check_conformance:delivery_timing'
        );
        const issued = timing?.header_timing.actual_gi_date;
        if (issued) {
          goodsIssues.set(flowDoc.doc_number, { activity: 'goods_issued', date: issued, time: '' });
        }
      } else if (activity === 'invoice_created') {
        invoices.push({
          ...step,
          deliveries: (flowDoc.items ?? []).flatMap(item => (item.ref_doc ? [item.ref_doc] : [])),
        });
      }
    }

    // Check 1: Missing required activities
    const counts: Record<string, number> = {
      order_created: 1,
      delivery_created: deliveries.length,
      goods_issued: goodsIssues.size,
      invoice_created: invoices.length,
    };
    for (const required of O2C_REFERENCE_MODEL.filter(a => a.required)) {
      if (!counts[required.name]) {
        deviations.push({
          case_id: orderNumber,
          deviation_type: 'missing_activity',
          severity: 'critical',
          description: `Required activity '${required.name}' not found in process`,
          expected: required.name,
          actual: 'Not found',
          activity: required.name,
          position: required.order,
        });
      }
    }

    // Check 2: Wrong order. Only steps that belong together are compared, because an
    // order can have a second delivery after the first one was invoiced.
    const reportIfBefore = (step: Step, previous: Step): void => {
      if (!happenedBefore(step, previous)) return;
      deviations.push({
        case_id: orderNumber,
        deviation_type: 'wrong_order',
        severity: 'critical',
        description: `Activity '${step.activity}' occurred before '${previous.activity}'`,
        expected: `${previous.activity} -> ${step.activity}`,
        actual: `${step.activity} -> ${previous.activity}`,
        activity: step.activity,
        position: getActivityOrder(step.activity),
      });
    };

    const order = orders[0];
    for (const delivery of deliveries) {
      if (order) reportIfBefore(delivery, order);
      const issued = goodsIssues.get(delivery.number);
      if (issued) reportIfBefore(issued, delivery);
    }
    for (const invoice of invoices) {
      // The goods issue has no time and can be missing, so the delivery itself counts too
      const earlier = deliveries
        .filter(delivery => invoice.deliveries.includes(delivery.number))
        .flatMap(delivery => [goodsIssues.get(delivery.number) ?? [], delivery].flat());
      const skipped = earlier.find(step => happenedBefore(invoice, step));
      if (skipped) reportIfBefore(invoice, skipped);
    }

    // Check 3: Repeated activities (potential rework)
    for (const [activityName, count] of Object.entries(counts)) {
      if (count > 1) {
        deviations.push({
          case_id: orderNumber,
          deviation_type: 'repeated_activity',
          severity: 'minor',
          description: `Activity '${activityName}' was repeated ${count} times`,
          expected: `${activityName} (once)`,
          actual: `${activityName} (${count} times)`,
          activity: activityName,
        });
      }
    }

    return {
      conforming: deviations.length === 0,
      deviations,
    };
  } catch (error) {
    // Log error but continue with other cases
    deviations.push({
      case_id: orderNumber,
      deviation_type: 'missing_activity',
      severity: 'major',
      description: `Error analyzing case: ${(error as Error).message}`,
      expected: 'Successful analysis',
      actual: 'Analysis failed',
    });
    return { conforming: false, deviations };
  }
}

// ============================================================================
// Tool Executor
// ============================================================================

/**
 * Check if adapter is a BPI adapter (supports P2P)
 */
function isBPIAdapter(adapter: SAPAdapter): adapter is SAPAdapter & { getTraces(): BPITrace[] } {
  return (
    adapter.name === 'BPI Challenge 2019' &&
    typeof (adapter as unknown as { getTraces?: () => BPITrace[] }).getTraces === 'function'
  );
}

/**
 * Convert BPI traces to conformance checker format
 */
function convertBPITracesToCheckerFormat(bpiTraces: BPITrace[]): Trace[] {
  return bpiTraces.map(bpiTrace => ({
    caseId: bpiTrace.case_id,
    events: bpiTrace.events.map(event => ({
      activity: event.activity,
      timestamp: event.timestamp,
      attributes: {
        user: event.user,
        org: event.org,
        resource: event.resource,
      },
    })),
  }));
}

/**
 * Execute P2P conformance check using BPI adapter
 */
async function executeP2PConformance(
  adapter: SAPAdapter & { getTraces(): BPITrace[] },
  input: CheckConformanceInput,
  auditContext: ReturnType<typeof createAuditContext>
): Promise<ConformanceResult> {
  // Get traces from BPI adapter
  const bpiTraces = adapter.getTraces();

  // Filter by doc_numbers if provided
  let filteredTraces = bpiTraces;
  if (input.doc_numbers && input.doc_numbers.length > 0) {
    const docSet = new Set(input.doc_numbers);
    filteredTraces = bpiTraces.filter(t => docSet.has(t.case_id));
  }

  // Apply max_traces limit
  filteredTraces = filteredTraces.slice(0, input.max_traces);

  // Convert to checker format
  const traces = convertBPITracesToCheckerFormat(filteredTraces);

  // Select reference model
  let model: ReferenceModel;
  if (input.model_id) {
    const selectedModel = getModelById(input.model_id);
    if (!selectedModel) {
      throw new Error(
        `Unknown model: ${input.model_id}. Available: ${listModels()
          .map(m => m.id)
          .join(', ')}`
      );
    }
    model = selectedModel;
  } else {
    // Default to P2P detailed for BPI data
    model = getModelById('p2p-detailed') || getDefaultModel('P2P');
  }

  // Create checker and analyze
  const checker = createChecker(model);
  const result = checker.analyzeTraces(traces);

  // Apply severity filter if needed
  let deviations = result.deviations;
  if (input.severity_filter !== 'all') {
    deviations = deviations.filter(d => d.severity === input.severity_filter);
  }

  // Build result in our format
  const conformanceResult: ConformanceResult = {
    conformance_rate: result.conformance_rate,
    total_cases: result.total_cases,
    conforming_cases: result.conforming_cases,
    non_conforming_cases: result.non_conforming_cases,
    severity_summary: result.severity_summary,
    deviation_type_summary: {
      skipped_step: result.deviation_type_summary.skipped_activity || 0,
      wrong_order: result.deviation_type_summary.wrong_order || 0,
      unexpected_activity: result.deviation_type_summary.unexpected_activity || 0,
      missing_activity: result.deviation_type_summary.missing_activity || 0,
      repeated_activity: result.deviation_type_summary.repeated_activity || 0,
      timing_violation: result.deviation_type_summary.timing_violation || 0,
    },
    deviations: input.include_deviations
      ? deviations.map(d => {
          const deviation: Deviation = {
            case_id: d.case_id,
            deviation_type:
              d.deviation_type === 'skipped_activity'
                ? 'skipped_step'
                : (d.deviation_type as DeviationType),
            severity: d.severity,
            description: d.description,
            expected: d.expected,
            actual: d.actual,
          };
          if (d.activity) deviation.activity = d.activity;
          if (d.position !== undefined) deviation.position = d.position;
          return deviation;
        })
      : [],
    metadata: {
      analyzed_at: result.metadata.analyzed_at,
      reference_model: `${result.metadata.reference_model} v${result.metadata.model_version}`,
      filters_applied: {
        severity_filter: input.severity_filter,
        ...(input.doc_numbers ? { doc_numbers: input.doc_numbers } : {}),
      },
    },
  };

  auditContext.success(result.total_cases);
  return conformanceResult;
}

/** Rows to read when looking for orders. One order has several text rows. */
const ORDER_SEARCH_ROWS = 100_000;

/**
 * Find orders to check, newest first: those of the last 30 days, or all if there are none
 */
async function findNewestOrders(
  adapter: SAPAdapter,
  config: { defaultTimeoutMs: number }
): Promise<string[]> {
  const search = (dates: { date_from?: string; date_to?: string }): Promise<SearchResult[]> =>
    withTimeout(
      adapter.searchDocText({
        pattern: '.',
        doc_type: 'sales',
        limit: ORDER_SEARCH_ROWS,
        ...dates,
      }),
      config.defaultTimeoutMs,
      'check_conformance:search'
    );
  const day = (time: number): string => new Date(time).toISOString().slice(0, 10);
  const now = Date.now();

  let found = await search({ date_from: day(now - 30 * 24 * 60 * 60 * 1000), date_to: day(now) });
  if (found.length === 0) found = await search({});

  found.sort((a, b) => (b.dates.created ?? '').localeCompare(a.dates.created ?? ''));
  return [...new Set(found.map(r => r.doc_key))];
}

/**
 * Execute O2C conformance check using standard SAP adapter
 */
async function executeO2CConformance(
  adapter: SAPAdapter,
  input: CheckConformanceInput,
  auditContext: ReturnType<typeof createAuditContext>
): Promise<ConformanceResult> {
  const config = getPolicyConfig();
  let docNumbers = input.doc_numbers || [];

  if (docNumbers.length === 0) {
    docNumbers = (await findNewestOrders(adapter, config)).slice(0, input.max_traces);
    if (docNumbers.length === 0) {
      throw new Error(
        'No sales orders found in this data source. Use doc_numbers to check specific orders.'
      );
    }
  }

  // Enforce limits
  docNumbers = enforceRowLimit(docNumbers, 200, auditContext);
  docNumbers = docNumbers.slice(0, input.max_traces);

  // Analyze each case using legacy O2C analysis
  const allDeviations: Deviation[] = [];
  let conformingCases = 0;
  const severityCounts = { critical: 0, major: 0, minor: 0 };
  const deviationTypeCounts: Record<DeviationType, number> = {
    skipped_step: 0,
    wrong_order: 0,
    unexpected_activity: 0,
    missing_activity: 0,
    repeated_activity: 0,
    timing_violation: 0,
  };

  for (const docNumber of docNumbers) {
    const result = await analyzeCase(adapter, docNumber, config);

    if (result.conforming) {
      conformingCases++;
    } else {
      let filteredDeviations = result.deviations;
      if (input.severity_filter !== 'all') {
        filteredDeviations = result.deviations.filter(d => d.severity === input.severity_filter);
      }

      for (const deviation of result.deviations) {
        severityCounts[deviation.severity]++;
        deviationTypeCounts[deviation.deviation_type]++;
      }

      if (input.include_deviations) {
        allDeviations.push(...filteredDeviations);
      }
    }
  }

  const totalCases = docNumbers.length;
  const conformanceRate =
    totalCases > 0 ? Math.round((conformingCases / totalCases) * 100 * 100) / 100 : 0;

  const result: ConformanceResult = {
    conformance_rate: conformanceRate,
    total_cases: totalCases,
    conforming_cases: conformingCases,
    non_conforming_cases: totalCases - conformingCases,
    severity_summary: severityCounts,
    deviation_type_summary: deviationTypeCounts,
    deviations: input.include_deviations ? allDeviations : [],
    metadata: {
      analyzed_at: new Date().toISOString(),
      // The only model that sales orders are checked against, whatever model_id says
      reference_model: 'SAP O2C Standard v1.0',
      not_checked: STEPS_NOT_IN_DATA,
      filters_applied: {
        severity_filter: input.severity_filter,
        ...(input.doc_numbers ? { doc_numbers: input.doc_numbers } : {}),
      },
    },
  };

  auditContext.success(totalCases);
  return result;
}

/**
 * Execute the check_conformance tool
 */
export async function executeCheckConformance(
  adapter: SAPAdapter,
  rawInput: unknown
): Promise<ConformanceResult> {
  // Validate input
  const input = CheckConformanceSchema.parse(rawInput);

  // Create audit context
  const auditContext = createAuditContext(
    'check_conformance',
    input as Record<string, unknown>,
    adapter.name
  );

  try {
    // Detect adapter type and route to appropriate implementation
    if (isBPIAdapter(adapter)) {
      // P2P conformance checking using new conformance module
      return await executeP2PConformance(adapter, input, auditContext);
    } else {
      // O2C conformance checking using legacy implementation
      return await executeO2CConformance(adapter, input, auditContext);
    }
  } catch (error) {
    auditContext.error(error as Error);
    throw error;
  }
}
