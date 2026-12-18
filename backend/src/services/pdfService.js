import PDFDocument from 'pdfkit-table';
import fs from 'fs';
import path from 'path';
import logger from '../utils/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import { config } from '../config/env.js';

export class PdfService {
    static resolveUnicodeFontPath() {
        const configuredRegular = config.pdf.fontPath.trim();
        const configuredBold = config.pdf.fontBoldPath.trim();
        const cwd = process.cwd();
        const cwdParent = path.resolve(cwd, '..');

        const resolveCandidate = (candidate) => {
            if (!candidate) return null;
            if (path.isAbsolute(candidate)) return candidate;
            const candidates = [
                path.resolve(cwd, candidate),
                path.resolve(cwd, 'backend', candidate),
                path.resolve(cwdParent, candidate),
                path.resolve(cwdParent, 'backend', candidate),
            ];
            return candidates.find((p) => fs.existsSync(p)) || candidates[0];
        };

        const regularCandidates = [
            resolveCandidate(configuredRegular),
            path.resolve(cwd, 'backend/assets/fonts/NotoSansEthiopic-Regular.ttf'),
            path.resolve(cwd, 'assets/fonts/NotoSansEthiopic-Regular.ttf'),
            path.resolve(cwdParent, 'backend/assets/fonts/NotoSansEthiopic-Regular.ttf'),
            path.resolve(cwd, 'backend/assets/fonts/NotoSans-Regular.ttf'),
            path.resolve(cwd, 'assets/fonts/NotoSans-Regular.ttf'),
            path.resolve(cwdParent, 'backend/assets/fonts/NotoSans-Regular.ttf'),
            path.resolve(cwd, 'backend/assets/fonts/DejaVuSans.ttf'),
            path.resolve(cwd, 'assets/fonts/DejaVuSans.ttf'),
            path.resolve(cwdParent, 'backend/assets/fonts/DejaVuSans.ttf'),
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
            '/usr/share/fonts/dejavu/DejaVuSans.ttf',
        ].filter(Boolean);

        const boldCandidates = [
            resolveCandidate(configuredBold),
            path.resolve(cwd, 'backend/assets/fonts/NotoSansEthiopic-Bold.ttf'),
            path.resolve(cwd, 'assets/fonts/NotoSansEthiopic-Bold.ttf'),
            path.resolve(cwdParent, 'backend/assets/fonts/NotoSansEthiopic-Bold.ttf'),
            path.resolve(cwd, 'backend/assets/fonts/NotoSans-Bold.ttf'),
            path.resolve(cwd, 'assets/fonts/NotoSans-Bold.ttf'),
            path.resolve(cwdParent, 'backend/assets/fonts/NotoSans-Bold.ttf'),
            path.resolve(cwd, 'backend/assets/fonts/DejaVuSans-Bold.ttf'),
            path.resolve(cwd, 'assets/fonts/DejaVuSans-Bold.ttf'),
            path.resolve(cwdParent, 'backend/assets/fonts/DejaVuSans-Bold.ttf'),
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
            '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
        ].filter(Boolean);

        const regular = regularCandidates.find((p) => fs.existsSync(p)) || null;
        const bold = boldCandidates.find((p) => fs.existsSync(p)) || regular;
        return { regular, bold };
    }

    static registerUnicodeFonts(doc) {
        const { regular, bold } = this.resolveUnicodeFontPath();
        if (!regular) {
            return {
                regular: 'Helvetica',
                bold: 'Helvetica-Bold',
                unicodeCapable: false,
            };
        }

        try {
            doc.registerFont('UnicodeRegular', regular);
            doc.registerFont('UnicodeBold', bold || regular);
            return {
                regular: 'UnicodeRegular',
                bold: 'UnicodeBold',
                unicodeCapable: true,
            };
        } catch (error) {
            logger.warn('Failed to register unicode PDF fonts, falling back to Helvetica', {
                message: error?.message || String(error),
            });
            return {
                regular: 'Helvetica',
                bold: 'Helvetica-Bold',
                unicodeCapable: false,
            };
        }
    }

    static hasNonLatinContent(options = {}) {
        const scanValue = (value) => {
            if (value === null || value === undefined) return false;
            const text = String(value);
            return /[^\u0000-\u007f]/.test(text);
        };

        const tables = options.tables || [{
            title: options.title,
            subtitle: options.subtitle,
            headers: options.headers,
            data: options.data,
        }];

        for (const table of tables) {
            if (scanValue(table?.title) || scanValue(table?.subtitle)) return true;
            for (const line of (table?.headerLines || [])) {
                if (scanValue(line?.text)) return true;
            }
            for (const header of (table?.headers || [])) {
                if (scanValue(header?.label) || scanValue(header?.property)) return true;
            }
            for (const row of (table?.data || [])) {
                if (!row || typeof row !== 'object') continue;
                for (const val of Object.values(row)) {
                    if (scanValue(val)) return true;
                }
            }
        }

        return false;
    }

    static resolveWatermarkPath() {
        const configured = config.pdf.watermarkPath.trim();
        if (!configured) return null;
        if (path.isAbsolute(configured)) return configured;

        const cwdCandidate = path.resolve(process.cwd(), configured);
        const backendCandidate = path.resolve(process.cwd(), 'backend', configured);
        const serviceDirCandidate = path.resolve(process.cwd(), 'assets', path.basename(configured));
        const candidates = [cwdCandidate, backendCandidate, serviceDirCandidate];

        for (const candidate of candidates) {
            if (fs.existsSync(candidate)) return candidate;
        }

        return cwdCandidate;
    }

    static drawWatermark(doc) {
        const watermarkPath = this.resolveWatermarkPath();
        if (!watermarkPath || !fs.existsSync(watermarkPath)) return;

        const opacityRaw = Number(config.pdf.watermarkOpacity);
        const opacity = Number.isFinite(opacityRaw) ? Math.max(0, Math.min(1, opacityRaw)) : 0.08;

        const pageWidth = doc.page.width;
        const pageHeight = doc.page.height;
        const maxWidth = Math.floor(pageWidth * 0.62);
        const maxHeight = Math.floor(pageHeight * 0.62);
        const x = Math.floor((pageWidth - maxWidth) / 2);
        const y = Math.floor((pageHeight - maxHeight) / 2);

        doc.save();
        doc.opacity(opacity);
        doc.image(watermarkPath, x, y, {
            fit: [maxWidth, maxHeight],
            align: 'center',
            valign: 'center',
        });
        doc.restore();
    }

    static fitHeadersToPage(doc, headers = [], options = {}) {
        const columnSpacing = 0;
        const minWidth = 45;
        const maxWidth = 220;
        const stretchToPrintable = options?.stretchToPrintable !== false;
        const printableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
        const totalSpacing = Math.max(0, headers.length - 1) * columnSpacing;
        const availableWidth = Math.max(120, printableWidth - totalSpacing);

        // Separate fixed-width columns (e.g. Woreda) from scalable columns.
        // Fixed columns are pinned at their declared width and excluded from proportional scaling.
        const fixedIndices = new Set(headers.map((h, i) => h.fixedWidth ? i : -1).filter(i => i >= 0));
        const fixedReserved = headers.reduce((sum, h, i) => sum + (fixedIndices.has(i) ? Math.max(minWidth, Math.min(maxWidth, Number(h.width) || 80)) : 0), 0);
        const scalableAvailable = Math.max(60, availableWidth - fixedReserved);

        const widths = headers.map((h, i) => {
            const base = Math.max(minWidth, Math.min(maxWidth, Number(h.width) || 80));
            return fixedIndices.has(i) ? base : base; // will scale scalable ones below
        });

        // Collect scalable indices and their base widths
        const scalableIndices = headers.map((_, i) => i).filter(i => !fixedIndices.has(i));
        const scalableBase = scalableIndices.reduce((sum, i) => sum + widths[i], 0);

        if (scalableIndices.length > 0 && scalableBase > 0) {
            if (stretchToPrintable) {
                const ratio = scalableAvailable / scalableBase;
                scalableIndices.forEach(i => {
                    widths[i] = Math.max(minWidth, Math.min(maxWidth, Math.floor(widths[i] * ratio)));
                });
            } else if (scalableBase > scalableAvailable) {
                const ratio = scalableAvailable / scalableBase;
                scalableIndices.forEach(i => {
                    widths[i] = Math.max(minWidth, Math.min(maxWidth, Math.floor(widths[i] * ratio)));
                });
            }
        }

        let currentTotal = widths.reduce((sum, w) => sum + w, 0);
        let diff = availableWidth - currentTotal;
        let pointer = 0;

        if (stretchToPrintable) {
            // Add remaining pixels so width matches printable area exactly.
            while (diff > 0 && widths.length > 0) {
                const idx = pointer % widths.length;
                if (widths[idx] < maxWidth) {
                    widths[idx] += 1;
                    diff -= 1;
                }
                pointer += 1;
                if (pointer > widths.length * 500) break;
            }
        }

        // If somehow over, shrink while respecting min width.
        pointer = 0;
        while (diff < 0 && widths.length > 0) {
            const idx = pointer % widths.length;
            if (widths[idx] > minWidth) {
                widths[idx] -= 1;
                diff += 1;
            }
            pointer += 1;
            if (pointer > widths.length * 500) break;
        }

        return headers.map((h, idx) => ({ ...h, width: widths[idx] || minWidth }));
    }

    static drawGroupedParentHeader(doc, headers = [], startX = null, fonts = { regular: 'Helvetica', bold: 'Helvetica-Bold' }) {
        if (!Array.isArray(headers) || headers.length === 0) return false;
        const hasGrouped = headers.some((h) => h?.parent);
        if (!hasGrouped) return false;

        const headerStartX = startX ?? doc.page.margins.left;
        const y = doc.y;
        const rowHeight = 42;

        let cursorX = headerStartX;
        let idx = 0;
        while (idx < headers.length) {
            const current = headers[idx];
            const parent = current?.parent || null;
            let end = idx;
            let width = Number(current?.width || 80);

            if (parent) {
                while (end + 1 < headers.length && (headers[end + 1]?.parent || null) === parent) {
                    end += 1;
                    width += Number(headers[end]?.width || 80);
                }
            }

            doc.save();
            doc.fillColor('#1e3a8a').rect(cursorX, y, width, rowHeight).fill();
            doc.restore();

            doc
                .fontSize(8)
                .font(fonts.bold)
                .fillColor('#FFFFFF')
                .text(parent || current?.topLabel || current?.label || '', cursorX + 4, y + 4, { width: Math.max(10, width - 8), align: 'center', lineBreak: true });

            doc
                .lineWidth(1)
                .strokeColor('#FFFFFF')
                .moveTo(cursorX + width, y)
                .lineTo(cursorX + width, y + rowHeight)
                .stroke();

            cursorX += width;
            idx = end + 1;
        }

        // Pin doc.y to the exact bottom of the drawn rect so pdfkit-table starts flush with no gap
        doc.y = y + rowHeight;
        return true;
    }

    static getSemanticTextColor(value) {
        if (value === null || value === undefined) return null;
        const text = String(value).trim().toUpperCase();
        if (!text || text === '-') return null;
        if (['APPROVED', 'ACTIVE', 'COMPLETED', 'HIGH TRUST', 'LOCKED'].includes(text) || text.includes('CREATE') || text.includes('REGISTER')) {
            return '#059669';
        }
        if (['PENDING', 'PARTIALLY_APPROVED', 'PARTIALLY APPROVED', 'IN_PROGRESS', 'MODERATE', 'DRAFT'].includes(text)) {
            return '#D97706';
        }
        if (['REJECTED', 'INACTIVE', 'CRITICAL', 'RISK'].includes(text) || text.includes('DELETE')) {
            return '#DC2626';
        }
        return null;
    }

    static drawExecutiveHeader(doc, tableConfig, tableIndex, rowCount, fonts) {
        const left = doc.page.margins.left;
        const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
        const top = doc.y;

        const hasHeaderLines = Array.isArray(tableConfig.headerLines) && tableConfig.headerLines.length > 0;
        const subtitleCount = hasHeaderLines
            ? tableConfig.headerLines.filter((l) => l?.text).length
            : tableConfig.subtitle ? 1 : 0;
        const boxHeight = Math.max(58, 42 + subtitleCount * 14);

        // Soft tinted header card + top primary accent bar
        doc.save();
        doc.roundedRect(left, top, width, boxHeight, 8).fill('#F8FAFC');
        doc.roundedRect(left, top, width, boxHeight, 8).lineWidth(0.75).stroke('#CBD5E1');
        doc.rect(left, top, width, 4).fill('#2563EB');
        doc.restore();

        // Title
        const titleX = left + 14;
        const titleWidth = width - 190;
        if (tableConfig.title) {
            doc
                .fontSize(16)
                .font(fonts.bold)
                .fillColor('#0F172A')
                .text(tableConfig.title, titleX, top + 12, { width: titleWidth, align: 'left' });
        }

        // Subtitle / headerLines
        let metaY = top + 34;
        if (hasHeaderLines) {
            tableConfig.headerLines.forEach((line) => {
                if (!line?.text) return;
                const fontAlias = String(line.font || '').toLowerCase().includes('bold') ? fonts.bold : fonts.regular;
                doc
                    .fontSize(Math.min(10, line.size || 9.5))
                    .font(fontAlias)
                    .fillColor(line.color || '#475569')
                    .text(line.text, titleX, metaY, { width: titleWidth, align: 'left' });
                metaY += 13;
            });
        } else if (tableConfig.subtitle) {
            doc
                .fontSize(9.5)
                .font(fonts.regular)
                .fillColor('#475569')
                .text(tableConfig.subtitle, titleX, metaY, { width: titleWidth, align: 'left' });
        }

        // Right-side metadata pill & timestamp
        const pillW = 148;
        const pillX = left + width - pillW - 14;
        doc.save();
        doc.roundedRect(pillX, top + 12, pillW, 20, 10).fill('#EFF6FF');
        doc.roundedRect(pillX, top + 12, pillW, 20, 10).lineWidth(0.6).stroke('#BFDBFE');
        doc.restore();
        doc
            .fontSize(8.5)
            .font(fonts.bold)
            .fillColor('#1D4ED8')
            .text(`Records: ${rowCount}`, pillX, top + 17, { width: pillW, align: 'center' });

        if (tableIndex === 0) {
            doc
                .fontSize(7.5)
                .font(fonts.regular)
                .fillColor('#64748B')
                .text(`Generated: ${new Date().toLocaleString()}`, pillX - 20, top + 38, { width: pillW + 20, align: 'right' });
        }

        doc.y = top + boxHeight + 10;
    }

    static drawSummaryAndBarChart(doc, headers = [], data = [], fonts = { regular: 'Helvetica', bold: 'Helvetica-Bold' }) {
        if (!Array.isArray(data) || data.length === 0 || !Array.isArray(headers) || headers.length === 0) return;

        const left = doc.page.margins.left;
        const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

        // Detect categorical breakdown column (status, action, role, woreda, template, group)
        const preferredCols = ['audit_status', 'auditStatus', 'status', 'action', 'role', 'woreda_name', 'woredaName', 'template_name', 'templateName', 'group_name'];
        const categoryHeader =
            headers.find((h) => preferredCols.includes(h.property)) ||
            headers.find((h) => {
                const p = String(h.property || '').toLowerCase();
                return p.includes('status') || p.includes('action') || p.includes('woreda') || p.includes('group');
            });

        // Count statuses for KPI strip
        let approvedCount = 0;
        let pendingCount = 0;
        let rejectedCount = 0;
        const categoryCounts = new Map();

        data.forEach((row) => {
            if (!row || typeof row !== 'object') return;
            Object.values(row).forEach((val) => {
                const text = String(val ?? '').trim().toUpperCase();
                if (text === 'APPROVED' || text === 'ACTIVE' || text === 'COMPLETED') approvedCount += 1;
                else if (text === 'PENDING' || text === 'PARTIALLY_APPROVED' || text === 'PARTIALLY APPROVED') pendingCount += 1;
                else if (text === 'REJECTED' || text === 'INACTIVE') rejectedCount += 1;
            });

            if (categoryHeader) {
                const raw = String(row[categoryHeader.property] ?? '').trim();
                if (raw && raw !== '-') {
                    categoryCounts.set(raw, (categoryCounts.get(raw) || 0) + 1);
                }
            }
        });

        // Draw compact 4-card KPI Indicator Strip
        const kpiCards = [
            { label: 'Total Records', value: String(data.length), color: '#2563EB', bg: '#EFF6FF' },
            { label: 'Columns', value: String(headers.length), color: '#1E3A8A', bg: '#F8FAFC' },
            { label: 'Approved / Active', value: String(approvedCount), color: '#059669', bg: '#ECFDF5' },
            { label: pendingCount >= rejectedCount ? 'Pending' : 'Rejected / Inactive', value: String(pendingCount >= rejectedCount ? pendingCount : rejectedCount), color: pendingCount >= rejectedCount ? '#D97706' : '#DC2626', bg: pendingCount >= rejectedCount ? '#FFFBEB' : '#FEF2F2' },
        ];

        const gap = 8;
        const cardW = (width - gap * 3) / 4;
        const cardH = 38;
        const kpiY = doc.y;

        kpiCards.forEach((card, i) => {
            const x = left + i * (cardW + gap);
            doc.save();
            doc.roundedRect(x, kpiY, cardW, cardH, 6).fill(card.bg);
            doc.roundedRect(x, kpiY, cardW, cardH, 6).lineWidth(0.5).stroke('#E2E8F0');
            doc.rect(x, kpiY + 6, 3, cardH - 12).fill(card.color);
            doc.restore();

            doc.fontSize(7.5).font(fonts.regular).fillColor('#64748B').text(card.label, x + 10, kpiY + 7, { width: cardW - 14 });
            doc.fontSize(12).font(fonts.bold).fillColor('#0F172A').text(card.value, x + 10, kpiY + 19, { width: cardW - 14 });
        });

        doc.y = kpiY + cardH + 10;

        // Draft horizontal Bar Chart for top categories when meaningful (>= 2 distinct values)
        const sortedCategories = Array.from(categoryCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5);

        if (sortedCategories.length >= 2) {
            const barColors = ['#2563EB', '#10B981', '#F59E0B', '#EC4899', '#6366F1'];
            const maxCount = Math.max(1, ...sortedCategories.map(([, c]) => c));
            const chartTop = doc.y;
            const rowH = 14;
            const chartH = 26 + sortedCategories.length * rowH;

            doc.save();
            doc.roundedRect(left, chartTop, width, chartH, 6).fill('#FFFFFF');
            doc.roundedRect(left, chartTop, width, chartH, 6).lineWidth(0.6).stroke('#E2E8F0');
            doc.restore();

            doc
                .fontSize(8)
                .font(fonts.bold)
                .fillColor('#1E293B')
                .text(`Distribution by ${categoryHeader.label || categoryHeader.property}`, left + 10, chartTop + 7);

            const labelW = 140;
            const countW = 48;
            const trackX = left + labelW + 12;
            const trackW = Math.max(80, width - labelW - countW - 28);

            sortedCategories.forEach(([cat, count], idx) => {
                const ry = chartTop + 22 + idx * rowH;
                const barColor = this.getSemanticTextColor(cat) || barColors[idx % barColors.length];
                const barW = Math.max(6, Math.round((count / maxCount) * trackW));
                const pct = Math.round((count / data.length) * 100);

                doc.fontSize(7.5).font(fonts.regular).fillColor('#334155').text(cat, left + 10, ry + 1, {
                    width: labelW,
                    ellipsis: true,
                    lineBreak: false,
                });

                doc.save();
                doc.roundedRect(trackX, ry + 1, trackW, 8, 4).fill('#F1F5F9');
                doc.roundedRect(trackX, ry + 1, barW, 8, 4).fill(barColor);
                doc.restore();

                doc.fontSize(7.5).font(fonts.bold).fillColor('#0F172A').text(`${count} (${pct}%)`, trackX + trackW + 6, ry + 1, {
                    width: countW,
                    align: 'right',
                });
            });

            doc.y = chartTop + chartH + 10;
        }
    }

    /**
     * Generate a professional PDF report with a table
     * @param {Object} options 
     * @param {string} options.title - Main report title
     * @param {string} options.subtitle - Optional subtitle (e.g., filters applied)
     * @param {Array} options.headers - Column definitions [{ label, property, width }]
     * @param {Array} options.data - Array of objects with data matching headers
     * @returns {Promise<Buffer>} - Resovles to PDF Buffer
     */
    static async generateTableReport(options) {
        return new Promise((resolve, reject) => {
            try {
                const doc = new PDFDocument({ margin: 30, size: 'LETTER', layout: 'landscape', bufferPages: true });
                const fonts = this.registerUnicodeFonts(doc);
                const needsUnicodeFont = this.hasNonLatinContent(options);
                if (needsUnicodeFont && !fonts.unicodeCapable) {
                    throw new AppError(
                        'PDF export requires a Unicode font for non-Latin text. Configure PDF_FONT_PATH/PDF_FONT_BOLD_PATH or add fonts under backend/assets/fonts.',
                        500
                    );
                }
                const chunks = [];

                doc.on('data', (chunk) => chunks.push(chunk));
                doc.on('end', () => resolve(Buffer.concat(chunks)));
                doc.on('error', (err) => reject(err));
                doc.on('pageAdded', () => this.drawWatermark(doc));

                // Draw watermark on first page too.
                this.drawWatermark(doc);

                // Normalize input: tables array or single table properties
                const tables = options.tables || [{
                    title: options.title,
                    subtitle: options.subtitle,
                    headers: options.headers,
                    data: options.data
                }];

                tables.forEach((tableConfig, tableIndex) => {
                    if (tableIndex > 0) {
                        doc.addPage();
                    }

                    const rawRows = Array.isArray(tableConfig.data) ? tableConfig.data : [];
                    this.drawExecutiveHeader(doc, tableConfig, tableIndex, rawRows.length, fonts);

                    const safeHeaders = (Array.isArray(tableConfig.headers) ? tableConfig.headers : [])
                        .filter((h) => h && typeof h === 'object')
                        .map((h, idx) => {
                            const property = h.property || `column_${idx + 1}`;
                            return {
                                label: h.label ?? property,
                                topLabel: h.topLabel ?? h.label ?? property,
                                property,
                                parent: h.parent || null,
                                width: h.width || 80,
                            };
                        });
                    const isCenteredTable = Boolean(tableConfig.centerTable);
                    let fittedHeaders = this.fitHeadersToPage(doc, safeHeaders, { stretchToPrintable: !isCenteredTable });

                    if (fittedHeaders.length === 0) {
                        doc.fontSize(11).font(fonts.regular).fillColor('#0F172A').text('No columns available for this section.');
                        return;
                    }

                    const safeData = rawRows.map((row) => {
                        const normalized = {};
                        fittedHeaders.forEach(({ property }) => {
                            const value = row && typeof row === 'object' ? row[property] : undefined;
                            normalized[property] = value === null || value === undefined || value === '' ? '-' : value;
                        });
                        return normalized;
                    });

                    // Draw KPI strip & distribution bar chart
                    this.drawSummaryAndBarChart(doc, fittedHeaders, safeData, fonts);

                    const columnSpacing = 0;
                    const printableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
                    const baseTableWidth = fittedHeaders.reduce((sum, h) => sum + (h.width || 80), 0)
                        + Math.max(0, fittedHeaders.length - 1) * columnSpacing;
                    if (isCenteredTable) {
                        const targetWidth = Math.min(printableWidth, Math.max(baseTableWidth, Math.floor(printableWidth * 0.82)));
                        if (baseTableWidth > 0 && targetWidth > baseTableWidth) {
                            const growRatio = targetWidth / baseTableWidth;
                            fittedHeaders = fittedHeaders.map((h) => ({
                                ...h,
                                width: Math.max(45, Math.floor((h.width || 80) * growRatio)),
                            }));
                        }
                    }
                    const tableWidth = fittedHeaders.reduce((sum, h) => sum + (h.width || 80), 0)
                        + Math.max(0, fittedHeaders.length - 1) * columnSpacing;
                    const tableStartX = isCenteredTable
                        ? doc.page.margins.left + Math.max(0, (printableWidth - tableWidth) / 2)
                        : doc.page.margins.left;

                    this.drawGroupedParentHeader(doc, fittedHeaders, tableStartX, fonts);
                    doc.x = tableStartX;

                    // Define table structure
                    const table = {
                        headers: fittedHeaders.map(h => ({
                            label: h.label,
                            property: h.property,
                            width: h.width || 80,
                            headerColor: '#1E3A8A',
                            headerOpacity: 1,
                            align: 'left',
                        })),
                        datas: safeData,
                    };

                    // Draw modern table: flush columns, soft zebra tint, subtle horizontal rules, semantic status pills
                    doc.table(table, {
                        x: tableStartX,
                        prepareRow: (row, indexColumn, indexRow, rectRow, rectCell) => {
                            if (indexColumn === 0 && indexRow % 2 === 1) {
                                doc.save();
                                doc.opacity(0.65).fillColor('#F8FAFC').rect(rectRow.x, rectRow.y, rectRow.width, rectRow.height).fill();
                                doc.restore();
                            }

                            const headerProp = fittedHeaders[indexColumn]?.property;
                            const cellVal = headerProp && row ? row[headerProp] : undefined;
                            const semanticColor = this.getSemanticTextColor(cellVal);

                            if (semanticColor) {
                                const pillBg =
                                    semanticColor === '#059669' ? '#ECFDF5' :
                                    semanticColor === '#D97706' ? '#FFFBEB' : '#FEF2F2';
                                doc.save();
                                doc.roundedRect(
                                    rectCell.x + 2,
                                    rectCell.y + 2,
                                    Math.max(8, rectCell.width - 4),
                                    Math.max(8, rectCell.height - 4),
                                    4
                                ).fill(pillBg);
                                doc.restore();
                            }

                            doc.save();
                            doc.lineWidth(0.5).strokeColor('#E2E8F0').opacity(0.9);
                            doc
                                .moveTo(rectCell.x, rectCell.y + rectCell.height)
                                .lineTo(rectCell.x + rectCell.width, rectCell.y + rectCell.height)
                                .stroke();
                            if (indexColumn < fittedHeaders.length - 1) {
                                doc
                                    .opacity(0.45)
                                    .moveTo(rectCell.x + rectCell.width, rectCell.y + 3)
                                    .lineTo(rectCell.x + rectCell.width, rectCell.y + rectCell.height - 3)
                                    .stroke();
                            }
                            doc.restore();

                            doc
                                .opacity(1)
                                .font(semanticColor ? fonts.bold : fonts.regular)
                                .fontSize(8)
                                .fillColor(semanticColor || '#1E293B');
                        },
                        divider: {
                            header: { disabled: false, width: 1.5, opacity: 1 },
                            horizontal: { disabled: true },
                            vertical: { disabled: true }
                        },
                        prepareHeader: () => {
                            doc.font(fonts.bold).fontSize(8.5).fillColor('#FFFFFF');

                            let startX = tableStartX;
                            const startY = doc.y;
                            const headerHeight = 24;

                            doc.save();
                            doc.lineWidth(0.75).strokeColor('#3B82F6').opacity(0.75);
                            fittedHeaders.forEach((h, idx) => {
                                const width = h.width || 80;
                                if (idx < fittedHeaders.length - 1) {
                                    doc.moveTo(startX + width, startY - 3)
                                        .lineTo(startX + width, startY + headerHeight - 7)
                                        .stroke();
                                }
                                startX += width;
                            });
                            doc.restore();
                        },
                        padding: 6,
                        columnSpacing: 0
                    });
                });

                // Add Executive Footer
                const pages = doc.bufferedPageRange();
                for (let i = 0; i < pages.count; i++) {
                    doc.switchToPage(i);
                    const oldBottomMargin = doc.page.margins.bottom;
                    doc.page.margins.bottom = 0;
                    const footerY = doc.page.height - 26;
                    const left = doc.page.margins.left;
                    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

                    doc.save();
                    doc.lineWidth(0.6).strokeColor('#CBD5E1').moveTo(left, footerY - 5).lineTo(left + width, footerY - 5).stroke();
                    doc.restore();

                    doc
                        .fontSize(7.5)
                        .font(fonts.regular)
                        .fillColor('#64748B')
                        .text('Official System Report · Confidential', left, footerY, { width: width / 2, align: 'left' });

                    doc
                        .fontSize(7.5)
                        .font(fonts.bold)
                        .fillColor('#1E3A8A')
                        .text(`Page ${i + 1} of ${pages.count}`, left + width / 2, footerY, { width: width / 2, align: 'right' });

                    doc.page.margins.bottom = oldBottomMargin;
                }

                doc.end();
            } catch (error) {
                logger.error('Error generating PDF:', error);
                reject(new AppError('Failed to generate PDF report', 500));
            }
        });
    }
}

export default PdfService;
