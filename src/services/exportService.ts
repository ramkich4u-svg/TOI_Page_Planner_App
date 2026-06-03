import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { PageLayout, Project, Ad } from '../types';

// Robust helper to get the active html2canvas constructor
const getHtml2Canvas = (): any => {
  if (typeof html2canvas === 'function') {
    return html2canvas;
  }
  if (html2canvas && typeof (html2canvas as any).default === 'function') {
    return (html2canvas as any).default;
  }
  if (typeof window !== 'undefined' && (window as any).html2canvas) {
    return (window as any).html2canvas;
  }
  return html2canvas;
};

// Robust helper to get the active jsPDF constructor
const getJsPDF = (): any => {
  if (typeof jsPDF === 'function') {
    return jsPDF;
  }
  if (jsPDF && typeof (jsPDF as any).default === 'function') {
    return (jsPDF as any).default;
  }
  if (typeof window !== 'undefined' && (window as any).jsPDF) {
    return (window as any).jsPDF;
  }
  return jsPDF;
};

const formatDate = (dateStr: string | Date | undefined): string => {
  if (!dateStr) return 'N/A';
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (isNaN(d.getTime())) return String(dateStr);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};

export const exportService = {
  // Color RGB utility helper
  hexToRgb(hex: string): string {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `${r}, ${g}, ${b}`;
  },

  // Compiles and downloads a print-ready High-Resolution PDF containing all planned pages
  async exportProjectToPdf(project: Project, onProgress?: (percent: number) => void): Promise<void> {
    const pages = project.pages || [];
    if (pages.length === 0) {
      throw new Error("No planned pages found inside this project to export.");
    }

    const JsPdfClass = getJsPDF();

    // Start with Landscape A4 format
    const doc = new JsPdfClass({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    // Helper to format date
    const formatDateStr = (dateStr: string | Date | undefined): string => {
      if (!dateStr) return 'N/A';
      const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
      if (isNaN(d.getTime())) return String(dateStr);
      const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
    };

    const uppercaseProjectName = project.name.toUpperCase();
    const issueDateFormatted = formatDateStr(project.date);
    const printedDateFormatted = formatDateStr(new Date());

    // Custom split of project name for Red styling
    let redTitleText = uppercaseProjectName;
    let slateTitleText = "";
    if (uppercaseProjectName.endsWith("DUMMY LAYOUT")) {
      redTitleText = uppercaseProjectName.substring(0, uppercaseProjectName.lastIndexOf("DUMMY LAYOUT")).trim();
      slateTitleText = "DUMMY LAYOUT";
    } else if (uppercaseProjectName.endsWith("LAYOUT")) {
      redTitleText = uppercaseProjectName.substring(0, uppercaseProjectName.lastIndexOf("LAYOUT")).trim();
      slateTitleText = "LAYOUT";
    } else {
      const spaceIdx = uppercaseProjectName.lastIndexOf(" ");
      if (spaceIdx > 0) {
        redTitleText = uppercaseProjectName.substring(0, spaceIdx).trim();
        slateTitleText = uppercaseProjectName.substring(spaceIdx).trim();
      }
    }

    // Colors
    const COLOR_RED = [153, 27, 27]; // #991b1b
    const COLOR_SLATE_DARK = [15, 23, 42]; // #0f172a
    const COLOR_SLATE_GRAY = [71, 85, 105]; // #475569
    const COLOR_GREEN_TEXT = [21, 128, 61]; // #15803d
    const COLOR_GREEN_UI = [5, 150, 105]; // #059669
    const COLOR_BLUE_UI = [30, 64, 175]; // #1e40af
    const COLOR_BORDER_GRAY = [203, 213, 225]; // #cbd5e1
    const COLOR_LIGHT_BLUE_BG = [239, 246, 255]; // #eff6ff
    const COLOR_TEXT_MUTED = [100, 116, 139]; // #64748b

    // Precalculate statistics for the top metadata bar
    let totalRevenue = 0;
    let totalAdArea = 0;
    let totalPageArea = 0;
    let totalBookedAdCount = 0;

    pages.forEach(p => {
      totalPageArea += p.width * p.height;
      const pageAds = p.ads || [];
      pageAds.forEach(ad => {
        totalRevenue += ad.revenue || 0;
        totalAdArea += ad.width * ad.height;
        totalBookedAdCount++;
      });
    });

    const totalPageAreaVolumeSqcm = totalPageArea / 100;
    const averageOccupancyPercentage = totalPageArea > 0 ? Math.min(100, Math.round((totalAdArea / totalPageArea) * 100)) : 0;

    // Drawing helper: Main landscape page header band
    const drawLandscapeHeader = (subtitleSuffix: string) => {
      // Title
      doc.setFont("helvetica", "bold");
      doc.setFontSize(16);
      doc.setTextColor(COLOR_RED[0], COLOR_RED[1], COLOR_RED[2]);
      doc.text(redTitleText, 15, 16);

      const redWidth = doc.getTextWidth(redTitleText);
      const slateSuffix = slateTitleText ? `${slateTitleText} ${subtitleSuffix}` : subtitleSuffix;
      doc.setTextColor(COLOR_SLATE_DARK[0], COLOR_SLATE_DARK[1], COLOR_SLATE_DARK[2]);
      doc.text(slateSuffix, 15 + redWidth + 2.5, 16);

      // Issue date
      doc.setFontSize(8.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(COLOR_SLATE_GRAY[0], COLOR_SLATE_GRAY[1], COLOR_SLATE_GRAY[2]);
      doc.text("ISSUE DATE: ", 15, 21.5);

      const issueLabelW = doc.getTextWidth("ISSUE DATE: ");
      doc.setTextColor(COLOR_GREEN_UI[0], COLOR_GREEN_UI[1], COLOR_GREEN_UI[2]);
      doc.text(issueDateFormatted, 15 + issueLabelW, 21.5);

      // Printed Date
      doc.setFont("helvetica", "bold");
      doc.setTextColor(COLOR_SLATE_GRAY[0], COLOR_SLATE_GRAY[1], COLOR_SLATE_GRAY[2]);
      doc.text(`Printed: ${printedDateFormatted}`, 282, 21.5, { align: "right" });

      // Thick horizontal bar
      doc.setDrawColor(COLOR_SLATE_DARK[0], COLOR_SLATE_DARK[1], COLOR_SLATE_DARK[2]);
      doc.setLineWidth(0.8);
      doc.line(15, 24, 282, 24);
    };

    // 1. GENERATE EXQUISITE FLATPLAN OVERVIEW SHEETS
    const cardsPerPage = 4;
    const totalOverviewPages = Math.ceil(pages.length / cardsPerPage);

    for (let i = 0; i < totalOverviewPages; i++) {
      if (onProgress) {
        onProgress(Math.round((i / totalOverviewPages) * 75));
      }

      if (i > 0) {
        doc.addPage('a4', 'landscape');
      }

      drawLandscapeHeader("FLATPLAN OVERVIEW");

      // Draw premium stats box grid on Page 1
      let cardsStartY = 32;
      if (i === 0) {
        cardsStartY = 50;

        doc.setDrawColor(COLOR_BORDER_GRAY[0], COLOR_BORDER_GRAY[1], COLOR_BORDER_GRAY[2]);
        doc.setLineWidth(0.35);
        doc.setFillColor(248, 250, 252); // #f8fafc
        doc.rect(15, 28, 267, 18, 'FD');

        // Column division lines
        const colW = 267 / 4;
        doc.line(15 + colW, 28, 15 + colW, 46);
        doc.line(15 + colW * 2, 28, 15 + colW * 2, 46);
        doc.line(15 + colW * 3, 28, 15 + colW * 3, 46);

        // Cell contents
        const drawStatCell = (idx: number, label: string, val: string, valueColor: number[]) => {
          const startX = 15 + colW * idx;
          doc.setFont("helvetica", "bold");
          doc.setFontSize(6.5);
          doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
          doc.text(label, startX + 4, 33);

          doc.setFontSize(11);
          doc.setFont("helvetica", "bold");
          doc.setTextColor(valueColor[0], valueColor[1], valueColor[2]);
          doc.text(val, startX + 4, 41.5);
        };

        drawStatCell(0, "TOTAL PAGINATION PAGES", `${pages.length} Pages`, COLOR_SLATE_DARK);
        drawStatCell(1, "TOTAL BOOKED ADVT", `${totalBookedAdCount} Advertisements`, [22, 163, 74]);
        drawStatCell(2, "AVERAGE FILL DENSITY", `${averageOccupancyPercentage}% Space Filled`, COLOR_BLUE_UI);
        
        const spaceStr = `${totalPageAreaVolumeSqcm.toLocaleString(undefined, {minimumFractionDigits: 1, maximumFractionDigits: 1})} Sqcm`;
        drawStatCell(3, "TOTAL PAGE SPACE (ADVT + EDIT)", spaceStr, COLOR_BLUE_UI);
      }

      // Draw Grid of page miniature cards
      const pageSlice = pages.slice(i * cardsPerPage, (i + 1) * cardsPerPage);
      const cardWidth = 62.25;
      const cardGap = 6;
      const cardHeight = 135;

      pageSlice.forEach((page, sliceIdx) => {
        const cardX = 15 + sliceIdx * (cardWidth + cardGap);
        const cardY = cardsStartY;

        // Card Border
        doc.setDrawColor(COLOR_BORDER_GRAY[0], COLOR_BORDER_GRAY[1], COLOR_BORDER_GRAY[2]);
        doc.setLineWidth(0.3);
        doc.setFillColor(255, 255, 255);
        doc.rect(cardX, cardY, cardWidth, cardHeight, 'FD');

        // "PAGE X" title
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        doc.text(`PAGE ${page.pageNumber}`, cardX + cardWidth / 2, cardY + 7, { align: "center" });

        // Dimension text
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
        doc.text(`${page.width} x ${page.height} mm`, cardX + cardWidth / 2, cardY + 11.5, { align: "center" });

        // Badge area in sqcm
        const pageAreaSqcm = (page.width * page.height) / 100;
        doc.setFillColor(COLOR_LIGHT_BLUE_BG[0], COLOR_LIGHT_BLUE_BG[1], COLOR_LIGHT_BLUE_BG[2]);
        doc.setDrawColor(191, 219, 254); // blue badge border
        doc.rect(cardX + (cardWidth - 32) / 2, cardY + 14.5, 32, 4.5, 'FD');

        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(37, 99, 235); // blue text
        const badgeStr = `${pageAreaSqcm.toLocaleString(undefined, {minimumFractionDigits: 1, maximumFractionDigits: 1})} Sqcm`;
        doc.text(badgeStr, cardX + cardWidth / 2, cardY + 17.8, { align: "center" });

        // Canvas element box (nested viewport representing page)
        const canvasW = 54;
        const pageRatio = page.height / page.width;
        const canvasH = Math.min(85, canvasW * pageRatio);
        const canvasX = cardX + (cardWidth - canvasW) / 2;
        const canvasY = cardY + 23;

        doc.setDrawColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
        doc.setFillColor(255, 255, 255);
        doc.rect(canvasX, canvasY, canvasW, canvasH, 'FD');

        // Draw newspaper columns guide lines (8 columns)
        doc.setDrawColor(241, 245, 249);
        doc.setLineWidth(0.15);
        doc.setLineDashPattern([0.8, 0.8], 0);

        const colStep = page.width / 8;
        for (let k = 1; k <= 7; k++) {
          const lineX = canvasX + (k * colStep / page.width) * canvasW;
          doc.line(lineX, canvasY, lineX, canvasY + canvasH);
        }

        // Restore solid lines pattern
        doc.setLineDashPattern([], 0);

        // Render placed advertisement rectangles
        const pageAds = page.ads || [];
        pageAds.forEach(ad => {
          const adLeft = canvasX + (ad.x / page.width) * canvasW;
          const adTop = canvasY + (ad.y / page.height) * canvasH;
          const adW = (ad.width / page.width) * canvasW;
          const adH = (ad.height / page.height) * canvasH;

          // Colors mapped to category matching backend
          let fillCol = [239, 246, 255]; // light-blue default
          let strokeCol = [59, 130, 246]; // blue default

          const cat = (ad.category || '').toLowerCase();
          if (cat === 'retail') {
            fillCol = [239, 246, 255];
            strokeCol = [59, 130, 246];
          } else if (cat === 'classified') {
            fillCol = [240, 253, 250];
            strokeCol = [16, 185, 129];
          } else if (cat === 'editorial') {
            fillCol = [255, 251, 235];
            strokeCol = [245, 158, 11];
          } else if (cat === 'political') {
            fillCol = [255, 241, 242];
            strokeCol = [244, 63, 94];
          } else if (cat === 'finance') {
            fillCol = [245, 243, 255];
            strokeCol = [99, 102, 241];
          } else if (cat === 'special') {
            fillCol = [250, 245, 255];
            strokeCol = [139, 92, 246];
          }

          doc.setFillColor(fillCol[0], fillCol[1], fillCol[2]);
          doc.setDrawColor(strokeCol[0], strokeCol[1], strokeCol[2]);
          doc.setLineWidth(0.2);
          doc.rect(adLeft, adTop, adW, adH, 'FD');

          // Print label inside if it fits
          if (adW > 8 && adH > 4) {
            // Client text centered
            doc.setFont("helvetica", "bold");
            doc.setFontSize(4.8);
            doc.setTextColor(15, 23, 42);

            const labelMaxWAvailable = adW - 1.5;
            let displayClient = ad.client;
            let currentWidth = doc.getTextWidth(displayClient);
            if (currentWidth > labelMaxWAvailable) {
              while (displayClient.length > 2 && currentWidth > labelMaxWAvailable) {
                displayClient = displayClient.substring(0, displayClient.length - 1);
                currentWidth = doc.getTextWidth(displayClient + "..");
              }
              displayClient = displayClient + "..";
            }
            doc.text(displayClient, adLeft + adW / 2, adTop + adH / 2 + 0.8, { align: "center" });

            // Small dimension text in bottom right
            if (adW > 12 && adH > 7) {
              doc.setFont("helvetica", "normal");
              doc.setFontSize(3.8);
              doc.setTextColor(100, 116, 139);
              const geoStr = `${ad.width}x${ad.height}`;
              doc.text(geoStr, adLeft + adW - 0.8, adTop + adH - 0.6, { align: "right" });
            }
          }
        });

        // Fill rate calculations for card footer
        const totalPageCapacity = page.width * page.height;
        let occupiedCap = 0;
        pageAds.forEach(a => occupiedCap += a.width * a.height);
        const fillPercent = totalPageCapacity > 0 ? Math.min(100, Math.round((occupiedCap / totalPageCapacity) * 100)) : 0;

        const footerY = cardY + 23 + canvasH + 6;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
        doc.text(`${pageAds.length} ${pageAds.length === 1 ? 'Advt' : 'Advts'}`, cardX + 5, footerY);

        doc.setFont("helvetica", "bold");
        doc.setTextColor(37, 99, 235);
        doc.text(`${fillPercent}%`, cardX + cardWidth - 5, footerY, { align: "right" });
      });

      // Bottom footer signature
      doc.setFont("courier", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text("NEWSPAPER PLANNERS SYSTEM • REPORT ENGINE V1.2", 15, 201);

      doc.setFont("helvetica", "bold");
      doc.text(`OVERVIEW FLATPLAN • PAGE ${i + 1} OF ${totalOverviewPages}`, 282, 201, { align: "right" });
    }

    // 2. GENERATE LANDSCAPE AD INDEX PAGES (MATCHING REFERENCE IMAGE)
    if (onProgress) {
      onProgress(80);
    }

    interface TableRowItem {
      type: 'page-header' | 'ad';
      pageNum: number;
      ad?: Ad;
      indexOnPage?: number;
    }

    const tableRows: TableRowItem[] = [];
    pages.forEach(page => {
      const pageAds = page.ads || [];
      if (pageAds.length > 0) {
        tableRows.push({ type: 'page-header', pageNum: page.pageNumber });
        pageAds.forEach((ad, idx) => {
          tableRows.push({ type: 'ad', pageNum: page.pageNumber, ad, indexOnPage: idx + 1 });
        });
      }
    });

    if (tableRows.length === 0) {
      tableRows.push({ type: 'page-header', pageNum: 1 });
    }

    const rowsPerPage = 14;
    const totalIndexPages = Math.ceil(tableRows.length / rowsPerPage);

    const mapCategoryLabel = (cat: string): string => {
      const norm = (cat || '').toLowerCase();
      if (norm === 'retail') return 'Retail';
      if (norm === 'classified') return 'Classified';
      if (norm === 'editorial') return 'Real Estate';
      if (norm === 'political') return 'Education';
      if (norm === 'finance') return 'B2B';
      if (norm === 'special') return 'Government';
      return cat ? (cat.charAt(0).toUpperCase() + cat.slice(1)) : 'N/A';
    };

    for (let j = 0; j < totalIndexPages; j++) {
      if (onProgress) {
        onProgress(Math.round(80 + (j / totalIndexPages) * 20));
      }

      // Add a landscape page for this layout portion
      doc.addPage('a4', 'landscape');

      drawLandscapeHeader("AD INDEX");

      const rowSlice = tableRows.slice(j * rowsPerPage, (j + 1) * rowsPerPage);

      // Card bounding container matching screenshot borders
      const tableTopY = 30;
      const tableWidth = 267;
      const col1_X = 15; // Page Number
      const col2_X = 53; // Client Name
      const col3_X = 121; // Size (W x H)
      const col4_X = 165; // Volume (Sqcm)
      const col5_X = 204; // Ad Revenue
      const col6_X = 243; // Ad Category
      const colRightEdge = 282;

      // Render Table Header background and columns
      const rowHeight = 9.5;
      const tHeaderH = 10;
      
      // Header rect backdrop
      doc.setFillColor(239, 246, 255); // #eff6ff
      doc.setDrawColor(COLOR_BORDER_GRAY[0], COLOR_BORDER_GRAY[1], COLOR_BORDER_GRAY[2]);
      doc.setLineWidth(0.35);
      doc.rect(15, tableTopY, tableWidth, tHeaderH, 'FD');

      // Draw header row text labels
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(30, 64, 175); // Blue label colors

      doc.text("PAGE NUMBER", (col1_X + col2_X) / 2, tableTopY + 6.3, { align: "center" });
      doc.text("CLIENT NAME", col2_X + 5, tableTopY + 6.3, { align: "left" });
      doc.text("SIZE (W X H)", (col3_X + col4_X) / 2, tableTopY + 6.3, { align: "center" });
      doc.text("VOLUME (SQCM)", (col4_X + col5_X) / 2, tableTopY + 6.3, { align: "center" });
      doc.text("AD REVENUE", (col5_X + col6_X) / 2, tableTopY + 6.3, { align: "center" });
      doc.text("AD CATEGORY", (col6_X + colRightEdge) / 2, tableTopY + 6.3, { align: "center" });

      // Draw vertical divider lines inside table headers
      const drawHeaderDividers = () => {
        doc.line(col2_X, tableTopY, col2_X, tableTopY + tHeaderH);
        doc.line(col3_X, tableTopY, col3_X, tableTopY + tHeaderH);
        doc.line(col4_X, tableTopY, col4_X, tableTopY + tHeaderH);
        doc.line(col5_X, tableTopY, col5_X, tableTopY + tHeaderH);
        doc.line(col6_X, tableTopY, col6_X, tableTopY + tHeaderH);
      };
      drawHeaderDividers();

      // Render table rows
      let rowY = tableTopY + tHeaderH;

      rowSlice.forEach((row) => {
        if (row.type === 'page-header') {
          // Soft blue separator bar
          doc.setFillColor(239, 246, 255); // matching exactly
          doc.rect(15, rowY, tableWidth, rowHeight, 'F');

          // PAGE - X label
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9);
          doc.setTextColor(153, 27, 27); // Deep red #991b1b
          doc.text(`PAGE - ${row.pageNum}`, 20, rowY + 6.1);
        } else {
          const ad = row.ad!;
          const volStr = ad.width && ad.height ? `${((ad.width * ad.height) / 100).toFixed(1)} Sqcm` : '0.0 Sqcm';
          const revenueStr = typeof ad.revenue === 'number' ? ad.revenue.toLocaleString() : '0';

          // Body cells text
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8.5);
          doc.setTextColor(15, 23, 42); // slate dark font #0f172a

          // Page Number placement
          doc.text(String(row.indexOnPage), (col1_X + col2_X) / 2, rowY + 6.1, { align: "center" });

          // Client name text
          doc.text(ad.client, col2_X + 5, rowY + 6.1, { align: "left" });

          // Size (W x H) placement
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139); // slate-muted
          
          const sizeString = `${ad.width} x ${ad.height}`;
          doc.text(sizeString, (col3_X + col4_X) / 2 - 2, rowY + 6.1, { align: "center" });
          const sizeStrW = doc.getTextWidth(sizeString);
          
          doc.setFontSize(6.5);
          doc.setFont("helvetica", "normal");
          doc.setTextColor(148, 163, 184);
          doc.text("mm", (col3_X + col4_X) / 2 + sizeStrW / 2 + 1, rowY + 6.1);

          // Volume placement
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8.5);
          doc.setTextColor(29, 78, 216); // blue code color #1d4ed8
          doc.text(volStr, (col4_X + col5_X) / 2, rowY + 6.1, { align: "center" });

          // Ad revenue placement (Green)
          doc.setTextColor(21, 128, 61); // green code color #15803d
          doc.text(revenueStr, (col5_X + col6_X) / 2, rowY + 6.1, { align: "center" });

          // Ad Category placement
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.5);
          doc.setTextColor(71, 85, 105);
          doc.text(mapCategoryLabel(ad.category), (col6_X + colRightEdge) / 2, rowY + 6.1, { align: "center" });

          // Draw item cells dividers (ONLY inner column borders, satisfying visual design rules)
          doc.setDrawColor(COLOR_BORDER_GRAY[0], COLOR_BORDER_GRAY[1], COLOR_BORDER_GRAY[2]);
          doc.setLineWidth(0.3);
          doc.line(col2_X, rowY, col2_X, rowY + rowHeight);
          doc.line(col3_X, rowY, col3_X, rowY + rowHeight);
          doc.line(col4_X, rowY, col4_X, rowY + rowHeight);
          doc.line(col5_X, rowY, col5_X, rowY + rowHeight);
          doc.line(col6_X, rowY, col6_X, rowY + rowHeight);
        }

        // Row horizontal border line
        doc.setDrawColor(COLOR_BORDER_GRAY[0], COLOR_BORDER_GRAY[1], COLOR_BORDER_GRAY[2]);
        doc.setLineWidth(0.35);
        doc.line(15, rowY + rowHeight, colRightEdge, rowY + rowHeight);

        // Draw left & right boundary lines to keep card neat
        doc.line(15, rowY, 15, rowY + rowHeight);
        doc.line(colRightEdge, rowY, colRightEdge, rowY + rowHeight);

        rowY += rowHeight;
      });

      // Bottom footer signature
      doc.setFont("courier", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text("NEWSPAPER PLANNERS SYSTEM • INDEX ENGINE V1.2", 15, 201);

      doc.setFont("helvetica", "bold");
      doc.text(`AD INDEX • PAGE ${j + 1} OF ${totalIndexPages}`, 282, 201, { align: "right" });
    }

    if (onProgress) {
      onProgress(100);
    }

    // Save document cleanly
    const santTitle = project.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    doc.save(`AdPlanner_${santTitle}_Issue_${project.date}.pdf`);
  }
};
