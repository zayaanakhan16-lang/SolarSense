import * as jsPdfNamespace from 'jspdf';
import * as autoTableNamespace from 'jspdf-autotable';
import type { AiAuditResult, ClimateDataset, DateRange, Site, SolarAnalysis } from '../types/solar';
import { formatArea, formatKwh, formatKw, formatNumber, formatPct, formatPkr } from './format';

export interface AuditExportPayload {
  site: Site;
  analysis: SolarAnalysis;
  climate: ClimateDataset;
  range: DateRange;
  aiAudit: AiAuditResult | null;
}

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;

const FOREST: [number, number, number] = [14, 23, 19];
const SURFACE: [number, number, number] = [21, 32, 27];
const GOLD: [number, number, number] = [212, 180, 106];
const INK: [number, number, number] = [30, 42, 36];
const MUTED: [number, number, number] = [110, 128, 119];

/** jsPDF core fonts only cover Latin-1; swap out the few glyphs that would render as garbage. */
function safe(text: string): string {
  return text
    .replace(/[\u2190-\u21FF\u2700-\u27BF\u2B00-\u2BFF]/g, (m) => (m === '→' ? 'to' : '-'))
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/[\u2500-\u257F]/g, '-')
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

export function exportAuditPdf({ site, analysis, climate, range, aiAudit }: AuditExportPayload): void {
  const doc = new JsPdf({ unit: 'mm', format: 'a4', compress: true }) as Doc;
  const generatedAt = new Date();
  let cursor = 0;

  const pageFooter = () => {
    const page = doc.getNumberOfPages();
    doc.setFillColor(...FOREST);
    doc.rect(0, PAGE_H - 12, PAGE_W, 12, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...GOLD);
    doc.text('SOLARSENSE', MARGIN, PAGE_H - 5);
    doc.setTextColor(150, 168, 158);
    doc.text(
      'Satellite estimates - verify on-site before energizing',
      MARGIN + 24,
      PAGE_H - 5,
    );
    doc.text(`Page ${page}`, PAGE_W - MARGIN, PAGE_H - 5, { align: 'right' });
  };

  const ensureSpace = (needed: number) => {
    if (cursor + needed > PAGE_H - 22) {
      pageFooter();
      doc.addPage();
      cursor = MARGIN;
    }
  };

  const sectionTitle = (title: string, subtitle?: string) => {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...GOLD);
    doc.text(safe(title.toUpperCase()), MARGIN, cursor);
    doc.setDrawColor(224, 230, 226);
    doc.setLineWidth(0.2);
    doc.line(MARGIN + doc.getTextWidth(safe(title.toUpperCase())) + 3, cursor - 1, PAGE_W - MARGIN, cursor - 1);
    cursor += 5;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...MUTED);
      const lines = doc.splitTextToSize(safe(subtitle), CONTENT_W);
      doc.text(lines, MARGIN, cursor);
      cursor += lines.length * 3.6 + 1;
    }
  };

  /* ---------------- Header band ---------------- */
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, PAGE_W, 42, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 42, PAGE_W, 0.9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(240, 244, 241);
  doc.text('SolarSense', MARGIN, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(212, 180, 106);
  doc.text('SATELLITE SOLAR AUDIT  /  ANTI-FRAUD QUOTE VERIFICATION', MARGIN, 24);

  doc.setTextColor(240, 244, 241);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  const siteTitle = doc.splitTextToSize(safe(site.name), CONTENT_W - 62)[0];
  doc.text(siteTitle, MARGIN, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(150, 168, 158);
  doc.text(
    safe(
      `${site.city}  |  ${analysis.centroid.lat.toFixed(5)}, ${analysis.centroid.lng.toFixed(5)}  |  ${formatArea(
        analysis.polygonAreaM2,
      )} gross roof`,
    ),
    MARGIN,
    37.5,
  );

  doc.setTextColor(212, 180, 106);
  doc.setFontSize(8.4);
  doc.text(safe(`Audit generated ${generatedAt.toLocaleString('en-GB')}`), PAGE_W - MARGIN, 18, { align: 'right' });
  doc.setTextColor(150, 168, 158);
  doc.setFontSize(7.6);
  doc.text(safe(`Climate baseline ${range.start} to ${range.end}`), PAGE_W - MARGIN, 24, { align: 'right' });
  doc.text(safe(`Data source: ${climate.source}`), PAGE_W - MARGIN, 29, { align: 'right' });

  cursor = 52;

  /* ---------------- Verdict banner ---------------- */
  const verdictRgb: Record<string, [number, number, number]> = {
    GREEN: [52, 211, 153],
    AMBER: [251, 191, 36],
    RED: [248, 113, 113],
  };
  const tint = verdictRgb[analysis.quote.status];
  doc.setFillColor(244, 247, 245);
  doc.roundedRect(MARGIN, cursor, CONTENT_W, 20, 2, 2, 'F');
  doc.setFillColor(tint[0], tint[1], tint[2]);
  doc.roundedRect(MARGIN, cursor, 2.4, 20, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(tint[0], tint[1], tint[2]);
  doc.text(`ANTI-FRAUD QUOTE VERDICT: ${analysis.quote.status}`, MARGIN + 7, cursor + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...INK);
  doc.text(safe(analysis.quote.headline), MARGIN + 7, cursor + 12.5);
  doc.setFontSize(7.6);
  doc.setTextColor(...MUTED);
  doc.text(
    safe(
      `Vendor ${formatKw(analysis.quote.vendorQuotedKw)} vs roof envelope ${formatKw(
        analysis.recommendedKw,
      )}  |  promised ${formatNumber(
        analysis.quote.vendorPromisedMonthlyKwh,
      )} kWh/mo vs physics ${formatNumber(analysis.quote.physicsAvgMonthlyKwh)} kWh/mo (${
        analysis.quote.overstatementPct >= 0 ? '+' : ''
      }${analysis.quote.overstatementPct.toFixed(1)}%)`,
    ),
    MARGIN + 7,
    cursor + 17.5,
  );
  cursor += 26;

  /* ---------------- KPI table ---------------- */
  sectionTitle('Key Performance Indicators', 'Tier 1 deterministic physics - no language model involved in these figures.');

  applyAutoTable(doc, {
    startY: cursor,
    margin: { left: MARGIN, right: MARGIN },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.2, lineColor: [226, 232, 228], textColor: INK },
    headStyles: { fillColor: SURFACE, textColor: [240, 244, 241], fontStyle: 'bold', fontSize: 7.6 },
    alternateRowStyles: { fillColor: [248, 250, 249] },
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      [
        'Usable PV capacity',
        formatKw(analysis.recommendedKw, 2),
        'Est. annual output',
        formatKwh(analysis.annualKwh),
      ],
      [
        'Usable roof area',
        `${formatArea(analysis.usableAreaM2)} (${formatPct(site.settings.usableRoofFactor * 100, 0)})`,
        'Est. annual savings',
        formatPkr(analysis.annualSavingsPkr),
      ],
      [
        'Est. annual bill offset',
        formatPct(analysis.billOffsetPct),
        'Est. simple payback',
        `${analysis.estPaybackYears.toFixed(1)} years`,
      ],
      [
        'Avg heat derating',
        formatPct(analysis.heatDeratingPct),
        'Avg cell temperature',
        `${analysis.avgCellTempC.toFixed(1)} °C`,
      ],
      [
        'Annual irradiation',
        `${formatNumber(climate.annualIrradiationKwhM2)} kWh/m²`,
        'Performance ratio',
        formatPct(analysis.performanceRatio * 100, 0),
      ],
      [
        'Electricity tariff',
        `${site.settings.electricityTariffPkr} PKR/kWh`,
        'System cost',
        `${site.settings.systemCostPerWattPkr} PKR/W`,
      ],
    ],
    didDrawPage: () => pageFooter(),
  });
  cursor = doc.lastAutoTable ? doc.lastAutoTable.finalY + 9 : cursor + 60;

  /* ---------------- Monthly table ---------------- */
  sectionTitle(
    'Monthly Generation & Climate Profile',
    `Irradiance from ${climate.source === 'open-meteo' ? 'Open-Meteo archive' : climate.source === 'nasa-power' ? 'NASA POWER' : 'regional climate averages'}; thermal derating applied per month.`,
  );

  applyAutoTable(doc, {
    startY: cursor,
    margin: { left: MARGIN, right: MARGIN },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.4, cellPadding: 1.9, lineColor: [226, 232, 228], textColor: INK },
    headStyles: { fillColor: SURFACE, textColor: [240, 244, 241], fontStyle: 'bold', fontSize: 7.2 },
    alternateRowStyles: { fillColor: [248, 250, 249] },
    head: [['Month', 'kWh/m²', 'Peak Sun h/day', 'T max °C', 'T min °C', 'Derate', 'Generation kWh', 'Savings PKR']],
    body: analysis.monthly.map((m) => [
      m.label,
      m.irradiationKwhM2.toFixed(1),
      m.peakSunHours.toFixed(2),
      m.tMaxC.toFixed(1),
      m.tMinC.toFixed(1),
      formatPct((1 - m.heatDeratingFactor) * 100, 1),
      formatNumber(m.kwh),
      formatNumber(m.savingsPkr),
    ]),
    foot: [
      [
        'Total',
        formatNumber(climate.annualIrradiationKwhM2, 0),
        '',
        '',
        '',
        formatPct(analysis.heatDeratingPct, 1),
        formatNumber(analysis.annualKwh),
        formatNumber(analysis.annualSavingsPkr),
      ],
    ],
    footStyles: { fillColor: [240, 244, 241], textColor: INK, fontStyle: 'bold', fontSize: 7.2 },
    didDrawPage: () => pageFooter(),
  });
  cursor = doc.lastAutoTable ? doc.lastAutoTable.finalY + 9 : cursor + 80;

  /* ---------------- Site allocation ---------------- */
  sectionTitle('Roof Zoning Allocation', 'Derived from the deterministic spatial grid overlay.');
  applyAutoTable(doc, {
    startY: cursor,
    margin: { left: MARGIN, right: MARGIN },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.6, cellPadding: 2, lineColor: [226, 232, 228], textColor: INK },
    headStyles: { fillColor: SURFACE, textColor: [240, 244, 241], fontStyle: 'bold', fontSize: 7.4 },
    head: [['Zone', 'Share', 'Area']],
    body: [
      ['Optimal PV array field', formatPct(analysis.allocation.optimalPct, 1), formatArea(analysis.allocation.optimalM2)],
      [
        'Access / cooling setbacks',
        formatPct(analysis.allocation.setbackPct, 1),
        formatArea(analysis.allocation.setbackM2),
      ],
      ['Tank / obstacle buffer', formatPct(analysis.allocation.bufferPct, 1), formatArea(analysis.allocation.bufferM2)],
      [
        'Suitability score',
        `${Math.round(analysis.radar.reduce((s, r) => s + r.score, 0) / analysis.radar.length)} / 100`,
        analysis.radar.map((r) => `${r.metric} ${r.score}`).join(', '),
      ],
    ],
    didDrawPage: () => pageFooter(),
  });
  cursor = doc.lastAutoTable ? doc.lastAutoTable.finalY + 9 : cursor + 40;

  /* ---------------- AI memo ---------------- */
  sectionTitle(
    'AI Solar Audit Memo',
    aiAudit
      ? aiAudit.generatedBy === 'groq'
        ? `Generated by Groq (${aiAudit.model}) under strict Tier 1 guardrails - figures are quoted, never recomputed.`
        : aiAudit.note
      : 'No AI memo generated yet - open Analytics and press "Generate AI Solar Audit".',
  );

  const sections = aiAudit?.sections ?? [];
  if (sections.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED);
    doc.text(
      safe('This report was exported before an AI memo was generated. All deterministic figures above remain authoritative.'),
      MARGIN,
      cursor,
    );
    cursor += 8;
  }
  for (const section of sections) {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...INK);
    doc.text(safe(section.title), MARGIN, cursor);
    cursor += 4.4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.9);
    doc.setTextColor(60, 74, 67);
    const paragraphs = section.body.split(/\n+/).filter((p) => p.trim().length > 0);
    for (const paragraph of paragraphs) {
      const lines = doc.splitTextToSize(safe(paragraph), CONTENT_W);
      for (const line of lines) {
        ensureSpace(6);
        doc.text(line, MARGIN, cursor);
        cursor += 3.7;
      }
      cursor += 1.2;
    }
    cursor += 3;
  }

  /* ---------------- Disclaimer ---------------- */
  ensureSpace(30);
  cursor += 2;
  doc.setFillColor(248, 244, 233);
  doc.roundedRect(MARGIN, cursor, CONTENT_W, 24, 2, 2, 'F');
  doc.setDrawColor(226, 214, 184);
  doc.setLineWidth(0.2);
  doc.roundedRect(MARGIN, cursor, CONTENT_W, 24, 2, 2, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(150, 120, 50);
  doc.text('ENGINEERING HONESTY DISCLAIMER', MARGIN + 4, cursor + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(90, 84, 62);
  const disclaimer = doc.splitTextToSize(
    safe(
      'Satellites do not inspect underground cables, meters, or internal transformer ratings. Neighborhood solar density is a screening proxy only; certified on-site electrical inspection is mandatory before energizing. Yield, payback and bill-offset figures are modelled estimates built from satellite irradiance, regional climate baselines and digitised roof geometry - they are not a performance guarantee.',
    ),
    CONTENT_W - 8,
  );
  doc.text(disclaimer, MARGIN + 4, cursor + 10.5);
  cursor += 30;

  pageFooter();

  const fileName = `SolarSense-Audit-${site.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${
    generatedAt.toISOString().slice(0, 10)
  }.pdf`;
  doc.save(fileName);
}
