import * as jsPdfNamespace from 'jspdf';
import * as autoTableNamespace from 'jspdf-autotable';
import type { AiPlanResult, ClimateDataset, DateRange, Site, SolarAnalysis, ZoneKind } from '../types/solar';
import { formatNumber } from './format';

export interface AuditExportPayload {
  site: Site;
  analysis: SolarAnalysis;
  climate: ClimateDataset;
  range: DateRange;
  aiPlan: AiPlanResult | null;
}

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - 20;

const BLACK: [number, number, number] = [0, 0, 0];
const GREY_TEXT: [number, number, number] = [90, 90, 90];
const RULE: [number, number, number] = [204, 204, 204];
const RULE_LIGHT: [number, number, number] = [229, 229, 229];

/** jsPDF core fonts only cover Latin-1; swap out glyphs that would render as garbage. */
function safe(text: string): string {
  return text
    .replace(/[\u00A0\u2007\u2009\u200B\u202F]/g, ' ')
    .replace(/[\u2190-\u21FF\u2700-\u27BF\u2B00-\u2BFF]/g, (m) => (m === '→' ? 'to' : '-'))
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/[\u2500-\u257F]/g, '-')
    .replace(/\u00B2/g, '2')
    .replace(/[\uFE0F\u200D]/g, '');
}

type JsPdfConstructor = typeof import('jspdf').jsPDF;
type AutoTable = typeof import('jspdf-autotable').default;
type AnyRecord = Record<string, unknown>;

function firstFunction<T>(candidates: unknown[]): T {
  for (const candidate of candidates) {
    if (typeof candidate === 'function') return candidate as T;
  }
  throw new Error('SolarSense: unable to resolve PDF dependency export');
}

/** jsPDF and jspdf-autotable expose different bindings under their CJS and ESM builds. */
const jsPdfModule = jsPdfNamespace as unknown as AnyRecord;
const JsPdf = firstFunction<JsPdfConstructor>([
  jsPdfModule.jsPDF,
  (jsPdfModule.default as AnyRecord | undefined)?.jsPDF,
  jsPdfModule.default,
  jsPdfModule,
]);

const autoTableModule = autoTableNamespace as unknown as AnyRecord;
const applyAutoTable = firstFunction<AutoTable>([
  autoTableModule.default,
  (autoTableModule.default as AnyRecord | undefined)?.default,
  (autoTableModule['module.exports'] as AnyRecord | undefined)?.default,
  autoTableModule,
]);

type Doc = InstanceType<JsPdfConstructor> & { lastAutoTable?: { finalY: number } };

const PLAIN_TABLE = {
  theme: 'plain' as const,
  styles: {
    font: 'helvetica',
    fontSize: 9,
    textColor: BLACK,
    cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
    lineColor: RULE_LIGHT,
    lineWidth: 0,
  },
  headStyles: {
    fontStyle: 'bold' as const,
    textColor: BLACK,
    fillColor: false as const,
    lineWidth: { bottom: 0.3, top: 0, left: 0, right: 0 },
    lineColor: RULE,
  },
  bodyStyles: { lineWidth: { bottom: 0.1, top: 0, left: 0, right: 0 }, lineColor: RULE_LIGHT },
  rowPageBreak: 'avoid' as const,
  alternateRowStyles: { fillColor: false as const },
  margin: { left: MARGIN, right: MARGIN },
};

export function exportAuditPdf({ site, analysis, climate, range, aiPlan }: AuditExportPayload): void {
  const doc = new JsPdf({ unit: 'mm', format: 'a4', compress: true }) as Doc;
  const generatedAt = new Date();
  let cursor = MARGIN;

  const ensureSpace = (needed: number) => {
    if (cursor + needed > BOTTOM) {
      doc.addPage();
      cursor = MARGIN;
    }
  };

  const rule = (width = CONTENT_W, color = RULE, weight = 0.3) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(weight);
    doc.line(MARGIN, cursor, MARGIN + width, cursor);
  };

  const sectionTitle = (title: string) => {
    ensureSpace(16);
    cursor += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...BLACK);
    doc.text(safe(title.toUpperCase()), MARGIN, cursor);
    cursor += 2;
    rule();
    cursor += 5;
  };

  const paragraph = (text: string, size = 9.5, lineGap = 4.4) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...GREY_TEXT);
    const lines = doc.splitTextToSize(safe(text), CONTENT_W) as string[];
    for (const line of lines) {
      ensureSpace(lineGap + 2);
      doc.text(line, MARGIN, cursor);
      cursor += lineGap;
    }
    cursor += 2;
  };

  const keyValueBlock = (rows: Array<[string, string]>) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const [key, value] of rows) {
      ensureSpace(7);
      doc.setTextColor(...GREY_TEXT);
      doc.text(safe(key), MARGIN, cursor);
      doc.setTextColor(...BLACK);
      doc.text(safe(value), MARGIN + 62, cursor);
      cursor += 6;
      rule(CONTENT_W, RULE_LIGHT, 0.1);
    }
    cursor += 3;
  };

  const runAutoTable = (options: Parameters<AutoTable>[1]) => {
    applyAutoTable(doc, options);
    cursor = (doc.lastAutoTable?.finalY ?? cursor) + 6;
  };

  /* ---------------- header ---------------- */
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...BLACK);
  doc.text('SOLARSENSE', MARGIN, cursor + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...GREY_TEXT);
  doc.text('Solar roof plan', MARGIN, cursor + 12);

  doc.setFontSize(8);
  doc.text(
    `Generated ${generatedAt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })}`,
    MARGIN + CONTENT_W,
    cursor + 6,
    { align: 'right' },
  );
  doc.text(`Climate window ${range.start} to ${range.end}`, MARGIN + CONTENT_W, cursor + 12, { align: 'right' });

  cursor += 16;
  rule(CONTENT_W, BLACK, 0.5);
  cursor += 4;

  /* ---------------- roof summary ---------------- */
  sectionTitle('Roof summary');
  keyValueBlock([
    ['Roof name', site.name],
    ['Location', site.city],
    ['Centroid', `${analysis.centroid.lat.toFixed(5)}, ${analysis.centroid.lng.toFixed(5)}`],
    ['Polygon area', `${formatNumber(analysis.polygonAreaM2, 0)} m2`],
    ['Usable roof', `${(site.settings.usableRoofFactor * 100).toFixed(0)}% (${formatNumber(analysis.usableAreaM2, 0)} m2)`],
    ['Recommended capacity', `${analysis.recommendedKw.toFixed(1)} kW`],
    ['Estimated solar plates', `${formatNumber(analysis.plateCount, 0)} x ${analysis.arrayPlan.plateWatts} W`],
    ['Annual generation', `${formatNumber(analysis.annualKwh, 0)} kWh`],
    ['Estimated annual savings', `PKR ${formatNumber(analysis.annualSavingsPkr, 0)}`],
    ['Electricity tariff', `PKR ${site.settings.electricityTariffPkr} per kWh`],
    ['Neighborhood solar density', `${site.settings.solarDensity} (satellite proxy)`],
  ]);

  /* ---------------- monthly table ---------------- */
  sectionTitle('12-month generation summary');
  runAutoTable({
    ...PLAIN_TABLE,
    startY: cursor,
    head: [['Month', 'kWh/m2', 'Temp max C', 'Temp min C', 'Generation kWh', 'Savings PKR']],
    body: analysis.monthly.map((month) => [
      month.label,
      month.irradiationKwhM2.toFixed(1),
      month.tMaxC.toFixed(1),
      month.tMinC.toFixed(1),
      formatNumber(month.kwh, 0),
      formatNumber(month.savingsPkr, 0),
    ]),
    foot: [
      [
        'Year',
        formatNumber(climate.annualIrradiationKwhM2, 0),
        '-',
        '-',
        formatNumber(analysis.annualKwh, 0),
        formatNumber(analysis.annualSavingsPkr, 0),
      ],
    ],
    footStyles: {
      fontStyle: 'bold',
      textColor: BLACK,
      fillColor: false as const,
      lineWidth: { top: 0.3, bottom: 0, left: 0, right: 0 },
      lineColor: RULE,
    },
    columnStyles: {
      0: { cellWidth: 24 },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  /* ---------------- zone plan ---------------- */
  const zoneLabels: Record<ZoneKind, string> = {
    primary: 'Zone A - Primary plates',
    secondary: 'Zone B - Secondary plates',
    setback: 'Zone C - Setback and lanes',
  };
  const zones: ZoneKind[] = ['primary', 'secondary', 'setback'];
  const zoneRows = zones.map((zone) => {
    const pct =
      zone === 'primary'
        ? analysis.allocation.primaryPct
        : zone === 'secondary'
          ? analysis.allocation.secondaryPct
          : analysis.allocation.setbackPct;
    const area =
      zone === 'primary'
        ? analysis.allocation.primaryM2
        : zone === 'secondary'
          ? analysis.allocation.secondaryM2
          : analysis.allocation.setbackM2;
    const plates =
      zone === 'primary'
        ? analysis.arrayPlan.primaryPlates
        : zone === 'secondary'
          ? analysis.arrayPlan.secondaryPlates
          : 0;
    return [zoneLabels[zone], `${pct.toFixed(1)}%`, `${formatNumber(area, 0)} m2`, `${plates}`];
  });

  ensureSpace(52);
  sectionTitle('Solar plate zone plan');
  runAutoTable({
    ...PLAIN_TABLE,
    startY: cursor,
    head: [['Zone', 'Share', 'Roof area', 'Plates']],
    body: zoneRows,
    columnStyles: {
      0: { cellWidth: 74 },
      1: { halign: 'right', cellWidth: 26 },
      2: { halign: 'right', cellWidth: 36 },
      3: { halign: 'right' },
    },
  });

  const plan = analysis.arrayPlan;
  keyValueBlock([
    ['Array tilt', `${plan.tiltDeg} deg`],
    ['Array azimuth', `${plan.azimuthDeg} deg (south)`],
    ['Row pitch', `${plan.rowPitchM.toFixed(2)} m centre to centre`],
    ['Plate footprint', `${plan.plateW} m x ${plan.plateH} m`],
    ['System setup', plan.systemType],
  ]);
  paragraph(plan.systemNote);
  paragraph(plan.clearanceNote);

  /* ---------------- ai plan ---------------- */
  if (aiPlan && aiPlan.sections.length > 0) {
    sectionTitle('Planning notes');
    for (const section of aiPlan.sections) {
      ensureSpace(14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...BLACK);
      doc.text(safe(section.title), MARGIN, cursor);
      cursor += 5;
      paragraph(section.body, 9.2, 4.2);
      cursor += 1;
    }
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY_TEXT);
    ensureSpace(6);
    doc.text(
      safe(
        aiPlan.generatedBy === 'groq'
          ? `Prepared with ${aiPlan.model}. Figures are quoted from the deterministic model, never recomputed.`
          : 'Deterministic planning notes. Configure VITE_GROQ_API_KEY for model-written notes.',
      ),
      MARGIN,
      cursor,
    );
    cursor += 6;
  }

  /* ---------------- disclaimer ---------------- */
  sectionTitle('Inspection disclaimer');
  paragraph(
    'Satellite data screens roof geometry, irradiance and air quality only. It cannot inspect internal wiring, ' +
      'underground cables, meter capacity, inverter placement or transformer ratings. Neighborhood solar density is ' +
      'a screening proxy. A certified on-site electrical and structural inspection is required before any installation ' +
      'or grid application. Generation and savings figures are modelled estimates, not guarantees.',
    9,
    4.2,
  );

  /* ---------------- footers ---------------- */
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, PAGE_H - 14, PAGE_W - MARGIN, PAGE_H - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY_TEXT);
    doc.text(safe(`${site.name} - Solar roof plan`), MARGIN, PAGE_H - 9);
    doc.text(`Page ${page} of ${pageCount}`, PAGE_W - MARGIN, PAGE_H - 9, { align: 'right' });
  }

  const slug = site.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`${slug || 'solarsense'}-solar-plan.pdf`);
}
