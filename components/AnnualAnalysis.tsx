import React, { useState, useEffect, useMemo } from 'react';
import { formatCurrency, getMonthName } from '../services/supabase';
import {
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  ArrowDownRight,
  Table2,
  FileDown,
  Minimize2,
  Maximize2,
  Wallet,
  Landmark,
} from 'lucide-react';
import YearSelector from './YearSelector';
import AccountSelector from './AccountSelector';
import CompensarToggle from './CompensarToggle';
import { MovementDrawerFilter } from './MovementDrawer';
import { useFinanceData } from '../contexts/FinanceDataContext';
import {
  ZERO_EPS,
  clasificarFlujo,
  isZeroAmount,
  normalizarOrigen,
  round2,
} from '../utils/financeNetting';
import { CATEGORY_CHART_RGB } from '../utils/chartColors';

interface AnnualAnalysisProps {
  selectedAccountId: string | null;
  onAccountChange: (accountId: string | null) => void;
  onInspectMovements: (filter: MovementDrawerFilter) => void;
  onError: (msg: string) => void;
}

interface BreakdownRow {
  originKey: string;
  originalName: string;
  months: number[];
  total: number;
}

interface ConceptRow {
  name: string;
  months: number[];
  total: number;
  hasMultipleOrigins: boolean;
  breakdown: BreakdownRow[];
}

interface CategoryGroup {
  name: string;
  rows: ConceptRow[];
  monthlyTotals: number[];
  grandTotal: number;
}

interface FinancialData {
  income: CategoryGroup[];
  expenses: CategoryGroup[];
  totalIncomeByMonth: number[];
  totalIncomeYear: number;
  totalExpenseByMonth: number[];
  totalExpenseYear: number;
  mesesParaMedia: number;
}

const AnnualAnalysis: React.FC<AnnualAnalysisProps> = ({
  selectedAccountId,
  onAccountChange,
  onInspectMovements,
  onError,
}) => {
  const { movimientos, cuentas, resumenCuentas, loading, error, compensarDevoluciones } =
    useFinanceData();
  const [year, setYear] = useState(new Date().getFullYear());
  const [isReducedView, setIsReducedView] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (error) onError(error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  useEffect(() => {
    setExpandedKeys(new Set());
  }, [year, selectedAccountId, compensarDevoluciones]);

  const data = useMemo<FinancialData>(() => {
    const raw = movimientos.filter(
      (m) => m.anyo === year && (!selectedAccountId || m.cuenta_id === selectedAccountId)
    );

    const incomeItems: Array<{ row: (typeof raw)[number]; aporte: number }> = [];
    const expenseItems: Array<{ row: (typeof raw)[number]; aporte: number }> = [];
    let minMonth = 13;
    let maxMonth = 0;

    for (const m of raw) {
      const mesNum = Number(m.mes) || 0;
      if (mesNum >= 1 && mesNum <= 12) {
        if (mesNum < minMonth) minMonth = mesNum;
        if (mesNum > maxMonth) maxMonth = mesNum;
      }
      const { tipo, aporte } = clasificarFlujo(m, compensarDevoluciones);
      if (tipo === 'income') incomeItems.push({ row: m, aporte });
      else expenseItems.push({ row: m, aporte });
    }
    const mesesParaMedia = minMonth <= maxMonth ? maxMonth - minMonth + 1 : 12;

    const buildMatrix = (items: Array<{ row: (typeof raw)[number]; aporte: number }>) => {
      const categories: Record<
        string,
        Record<
          string,
          {
            months: number[];
            breakdownMap: Record<string, { label: string; months: number[] }>;
          }
        >
      > = {};

      items.forEach(({ row, aporte }) => {
        const cat = row.categoria || 'Sin clasificar';
        const concept = row.concepto_reducido || row.movimiento || 'Varios';
        const monthIdx = (Number(row.mes) || 0) - 1;

        if (monthIdx < 0 || monthIdx > 11) return;

        if (!categories[cat]) categories[cat] = {};
        if (!categories[cat][concept]) {
          categories[cat][concept] = {
            months: Array(12).fill(0),
            breakdownMap: {},
          };
        }

        categories[cat][concept].months[monthIdx] += aporte;

        const { key: originKey, label: cleanOrigin } = normalizarOrigen(row.movimiento);
        if (!categories[cat][concept].breakdownMap[originKey]) {
          categories[cat][concept].breakdownMap[originKey] = {
            label: cleanOrigin,
            months: Array(12).fill(0),
          };
        }
        categories[cat][concept].breakdownMap[originKey].months[monthIdx] += aporte;
      });

      return Object.keys(categories)
        .map((catName) => {
          const conceptsObj = categories[catName];
          const rowsArr: ConceptRow[] = Object.keys(conceptsObj)
            .map((conceptName) => {
              const { months: rawMonths, breakdownMap } = conceptsObj[conceptName];
              const months = rawMonths.map(round2);
              const total = round2(months.reduce((a, b) => a + b, 0));

              const breakdown = Object.entries(breakdownMap)
                .map(([originKey, entry]) => {
                  const cleanMonths = entry.months.map(round2);
                  return {
                    originKey,
                    originalName: entry.label,
                    months: cleanMonths,
                    total: round2(cleanMonths.reduce((a, b) => a + b, 0)),
                  };
                })
                .filter((b) => !compensarDevoluciones || !b.months.every(isZeroAmount))
                .sort((a, b) => b.total - a.total);

              return {
                name: conceptName,
                months,
                total,
                hasMultipleOrigins: breakdown.length > 1,
                breakdown,
              };
            })
            .filter((r) => !compensarDevoluciones || !r.months.every(isZeroAmount))
            .sort((a, b) => b.total - a.total);

          const monthlyTotals = Array(12).fill(0);
          let grandTotal = 0;

          rowsArr.forEach((r) => {
            r.months.forEach((val, idx) => (monthlyTotals[idx] += val));
            grandTotal += r.total;
          });

          return {
            name: catName,
            rows: rowsArr,
            monthlyTotals: monthlyTotals.map(round2),
            grandTotal: round2(grandTotal),
          };
        })
        .filter((g) => g.rows.length > 0)
        .sort((a, b) => b.grandTotal - a.grandTotal);
    };

    const incomeGroups = buildMatrix(incomeItems);
    const expenseGroups = buildMatrix(expenseItems);

    const totalIncomeByMonth = Array(12).fill(0);
    let totalIncomeYear = 0;
    incomeGroups.forEach((g) => {
      g.monthlyTotals.forEach((val, idx) => (totalIncomeByMonth[idx] += val));
      totalIncomeYear += g.grandTotal;
    });

    const totalExpenseByMonth = Array(12).fill(0);
    let totalExpenseYear = 0;
    expenseGroups.forEach((g) => {
      g.monthlyTotals.forEach((val, idx) => (totalExpenseByMonth[idx] += val));
      totalExpenseYear += g.grandTotal;
    });

    return {
      income: incomeGroups,
      expenses: expenseGroups,
      totalIncomeByMonth: totalIncomeByMonth.map(round2),
      totalIncomeYear: round2(totalIncomeYear),
      totalExpenseByMonth: totalExpenseByMonth.map(round2),
      totalExpenseYear: round2(totalExpenseYear),
      mesesParaMedia,
    };
  }, [movimientos, year, selectedAccountId, compensarDevoluciones]);

  const toggleRow = (type: 'income' | 'expense', category: string, concept: string) => {
    const key = `${type}|${category}|${concept}`;
    const newExpanded = new Set(expandedKeys);
    if (newExpanded.has(key)) newExpanded.delete(key);
    else newExpanded.add(key);
    setExpandedKeys(newExpanded);
  };

  const selectedAccountAlias = selectedAccountId
    ? cuentas.find((c) => c.id === selectedAccountId)?.alias ?? null
    : null;

  const { patrimonio, patrimonioLabel } = useMemo(() => {
    if (selectedAccountId) {
      const cuenta = resumenCuentas.cuentas.find((c) => c.id === selectedAccountId);
      return {
        patrimonio: cuenta ? cuenta.saldo : null,
        patrimonioLabel: cuenta ? `Saldo · ${cuenta.alias}` : 'Saldo Cuenta',
      };
    }
    return {
      patrimonio: resumenCuentas.patrimonio,
      patrimonioLabel: 'Patrimonio',
    };
  }, [resumenCuentas, selectedAccountId]);

  const generatePDF = async () => {
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    doc.setFillColor(250, 250, 250);
    doc.rect(0, 0, 297, 210, 'F');

    const colorIncome: [number, number, number] = [16, 185, 129];
    const colorExpense: [number, number, number] = [37, 99, 235];
    const colorNet: [number, number, number] = [24, 24, 27];
    const colorText = [24, 24, 27];
    const colorLightText = [113, 113, 122];

    const formatCurrencySimple = (val: number) =>
      val.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + ' €';
    const formatVal = (val: number) =>
      val !== 0
        ? val.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
        : '-';

    doc.setFontSize(18);
    doc.setTextColor(colorText[0], colorText[1], colorText[2]);
    doc.text(`Análisis Anual - ${year}`, 14, 15);
    doc.setFontSize(10);
    doc.setTextColor(colorLightText[0], colorLightText[1], colorLightText[2]);
    doc.text(
      selectedAccountAlias
        ? `Resumen Financiero — ${selectedAccountAlias}`
        : 'Resumen Financiero Global',
      14,
      20
    );

    const drawCard = (x: number, y: number, title: string, value: number, color: number[]) => {
      doc.setDrawColor(228, 228, 231);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x, y, 60, 20, 2, 2, 'FD');

      doc.setFontSize(9);
      doc.setTextColor(colorLightText[0], colorLightText[1], colorLightText[2]);
      doc.setFont('helvetica', 'normal');
      doc.text(title, x + 3, y + 6);

      doc.setFontSize(14);
      doc.setTextColor(colorText[0], colorText[1], colorText[2]);
      doc.setFont('helvetica', 'bold');
      doc.text(formatCurrencySimple(value), x + 3, y + 16);

      doc.setDrawColor(color[0], color[1], color[2]);
      doc.setLineWidth(0.4);
      const ax = x + 54;
      const ay = y + 7;
      doc.line(ax - 1.5, ay + 1.5, ax + 1.5, ay - 1.5);
      doc.line(ax + 1.5, ay - 1.5, ax - 0.5, ay - 1.5);
      doc.line(ax + 1.5, ay - 1.5, ax + 1.5, ay + 0.5);

      doc.setFontSize(8);
      doc.setTextColor(colorLightText[0], colorLightText[1], colorLightText[2]);
      doc.setFont('helvetica', 'normal');
      doc.text('Ene-Dic', x + 48, y + 16);
    };

    const netBalance = data.totalIncomeYear - data.totalExpenseYear;
    const netColor = netBalance >= 0 ? colorIncome : [225, 29, 72];
    drawCard(14, 25, 'Ingresos Totales', data.totalIncomeYear, colorIncome);
    drawCard(78, 25, 'Gastos Totales', data.totalExpenseYear, colorExpense);
    drawCard(142, 25, 'Balance Neto', netBalance, netColor);

    const chartX = 210;
    const chartY = 25;
    const chartW = 75;
    const chartH = 52;
    const chartPadding = 4;
    const titleHeight = 8;
    const xAxisHeight = 4;
    const yAxisWidth = 8;

    doc.setDrawColor(228, 228, 231);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(chartX, chartY, chartW, chartH, 2, 2, 'FD');

    doc.setFontSize(8);
    doc.setTextColor(24, 24, 27);
    doc.setFont('helvetica', 'bold');
    doc.text(`Ingresos vs Gastos (${year})`, chartX + chartW / 2, chartY + 6, { align: 'center' });

    const plotX = chartX + chartPadding + yAxisWidth;
    const plotY = chartY + titleHeight;
    const plotW = chartW - chartPadding * 2 - yAxisWidth;
    const plotH = chartH - titleHeight - chartPadding - xAxisHeight;
    const plotBottom = plotY + plotH;

    const maxVal = Math.max(...data.totalIncomeByMonth, ...data.totalExpenseByMonth, 1);
    const niceMax = Math.ceil(maxVal / 1000) * 1000 || 1000;

    doc.setFontSize(5);
    doc.setTextColor(150, 150, 150);
    doc.setFont('helvetica', 'normal');

    for (let i = 0; i <= 4; i++) {
      const val = (niceMax / 4) * i;
      const yPos = plotBottom - (val / niceMax) * plotH;
      doc.setDrawColor(240, 240, 240);
      doc.line(plotX, yPos, plotX + plotW, yPos);
      const label = val >= 1000 ? (val / 1000).toFixed(0) + 'k' : val.toString();
      doc.text(label, plotX - 1, yPos + 1, { align: 'right' });
    }

    const barGroupW = plotW / 12;
    const barW = barGroupW * 0.35;
    const barSpacing = barGroupW * 0.1;
    const monthInitials = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

    data.totalIncomeByMonth.forEach((inc, i) => {
      const exp = Math.max(0, data.totalExpenseByMonth[i]);
      const incSafe = Math.max(0, inc);
      const xCenter = plotX + i * barGroupW + barGroupW / 2;

      const incH = (incSafe / niceMax) * plotH;
      doc.setFillColor(colorIncome[0], colorIncome[1], colorIncome[2]);
      if (incSafe > 0) doc.rect(xCenter - barW - barSpacing / 2, plotBottom - incH, barW, incH, 'F');

      const expH = (exp / niceMax) * plotH;
      doc.setFillColor(colorExpense[0], colorExpense[1], colorExpense[2]);
      if (exp > 0) doc.rect(xCenter + barSpacing / 2, plotBottom - expH, barW, expH, 'F');

      doc.setTextColor(113, 113, 122);
      doc.text(monthInitials[i], xCenter, plotBottom + 3, { align: 'center' });
    });

    const allMonths = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const tableColStyles = {
      0: { halign: 'left', fontStyle: 'bold', cellWidth: 35 },
      1: { cellWidth: 11, halign: 'right' },
      2: { cellWidth: 11, halign: 'right' },
      3: { cellWidth: 11, halign: 'right' },
      4: { cellWidth: 11, halign: 'right' },
      5: { cellWidth: 11, halign: 'right' },
      6: { cellWidth: 11, halign: 'right' },
      7: { cellWidth: 11, halign: 'right' },
      8: { cellWidth: 11, halign: 'right' },
      9: { cellWidth: 11, halign: 'right' },
      10: { cellWidth: 11, halign: 'right' },
      11: { cellWidth: 11, halign: 'right' },
      12: { cellWidth: 11, halign: 'right' },
      13: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
    };

    const incomeBody = data.income.map((g) => [
      g.name,
      ...g.monthlyTotals.map((v) => formatVal(v)),
      formatCurrencySimple(g.grandTotal),
    ]);
    incomeBody.push([
      'TOTAL INGRESOS',
      ...data.totalIncomeByMonth.map((v) => formatVal(v)),
      formatCurrencySimple(data.totalIncomeYear),
    ]);

    autoTable(doc, {
      startY: 50,
      head: [['INGRESOS', ...allMonths, 'Total']],
      body: incomeBody,
      theme: 'grid',
      styles: { fontSize: 6, cellPadding: 1, halign: 'right' },
      headStyles: { fillColor: colorIncome, textColor: [255, 255, 255], halign: 'center', fontStyle: 'bold' },
      columnStyles: tableColStyles as any,
      margin: { left: 14, right: 90 },
      didParseCell: (cellData) => {
        if (cellData.row.index === incomeBody.length - 1) {
          cellData.cell.styles.fillColor = colorIncome;
          cellData.cell.styles.textColor = [255, 255, 255];
          cellData.cell.styles.fontStyle = 'bold';
        }
      },
    });

    const expenseBody = data.expenses.map((g) => [
      g.name,
      ...g.monthlyTotals.map((v) => formatVal(v)),
      formatCurrencySimple(g.grandTotal),
    ]);
    expenseBody.push([
      'TOTAL GASTOS',
      ...data.totalExpenseByMonth.map((v) => formatVal(v)),
      formatCurrencySimple(data.totalExpenseYear),
    ]);

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 5,
      head: [['GASTOS', ...allMonths, 'Total']],
      body: expenseBody,
      theme: 'grid',
      styles: { fontSize: 6, cellPadding: 1, halign: 'right' },
      headStyles: { fillColor: colorExpense, textColor: [255, 255, 255], halign: 'center', fontStyle: 'bold' },
      columnStyles: tableColStyles as any,
      margin: { left: 14, right: 90 },
      didParseCell: (cellData) => {
        if (cellData.row.index === expenseBody.length - 1) {
          cellData.cell.styles.fillColor = colorExpense;
          cellData.cell.styles.textColor = [255, 255, 255];
          cellData.cell.styles.fontStyle = 'bold';
        }
      },
    });

    const netByMonth = data.totalIncomeByMonth.map((inc, i) => inc - data.totalExpenseByMonth[i]);
    const netYearVal = data.totalIncomeYear - data.totalExpenseYear;

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 2,
      head: [],
      body: [['BALANCE NETO', ...netByMonth.map((v) => formatVal(v)), formatCurrencySimple(netYearVal)]],
      theme: 'grid',
      styles: {
        fontSize: 6,
        cellPadding: 1.5,
        halign: 'right',
        fillColor: colorNet,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: tableColStyles as any,
      margin: { left: 14, right: 90 },
      didParseCell: (cellData) => {
        if (cellData.column.index >= 1 && cellData.column.index <= 12) {
          const val = netByMonth[cellData.column.index - 1];
          if (val !== 0) {
            cellData.cell.styles.textColor = val < 0 ? [251, 113, 133] : [52, 211, 153];
          }
        } else if (cellData.column.index === 13) {
          cellData.cell.styles.textColor = netYearVal < 0 ? [251, 113, 133] : [52, 211, 153];
        }
      },
    });

    const donutX = 210;
    const donutY = 82;
    const donutW = 75;
    const tableBottom = Math.min(194, (doc as any).lastAutoTable.finalY || 165);
    const donutH = Math.max(78, tableBottom - donutY);

    doc.setDrawColor(228, 228, 231);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(donutX, donutY, donutW, donutH, 2, 2, 'FD');

    doc.setFontSize(8.5);
    doc.setTextColor(24, 24, 27);
    doc.setFont('helvetica', 'bold');
    doc.text(`Composición de Gastos (${year})`, donutX + donutW / 2, donutY + 6, { align: 'center' });

    const expenseCategories = data.expenses
      .filter((g) => g.grandTotal > 0)
      .map((g) => ({ name: g.name, total: g.grandTotal }))
      .sort((a, b) => b.total - a.total);
    const totalExpForChart = expenseCategories.reduce((acc, curr) => acc + curr.total, 0) || 1;

    const pieColors = CATEGORY_CHART_RGB;

    const nCats = Math.max(1, expenseCategories.length);
    const legendRows = Math.ceil(nCats / 2);
    const legendRowH = Math.max(3.6, Math.min(5, (donutH - 42) / Math.max(legendRows, 1)));
    const legendH = legendRows * legendRowH + 3;
    const donutBandH = Math.max(32, donutH - 10 - legendH);
    const outerRadius = Math.min(16, donutBandH * 0.42);
    const innerRadius = outerRadius * 0.56;
    const centerX = donutX + donutW / 2;
    const centerY = donutY + 9 + donutBandH / 2;

    let currentAngle = -Math.PI / 2;
    expenseCategories.forEach((item, index) => {
      const sliceFraction = item.total / totalExpForChart;
      const sliceAngle = sliceFraction * 2 * Math.PI;
      const endAngle = currentAngle + sliceAngle;
      const color = pieColors[index % pieColors.length];

      const points: { x: number; y: number }[] = [];
      const step = 0.08;
      for (let a = currentAngle; a < endAngle; a += step) {
        points.push({ x: centerX + outerRadius * Math.cos(a), y: centerY + outerRadius * Math.sin(a) });
      }
      points.push({ x: centerX + outerRadius * Math.cos(endAngle), y: centerY + outerRadius * Math.sin(endAngle) });
      for (let a = endAngle; a > currentAngle; a -= step) {
        points.push({ x: centerX + innerRadius * Math.cos(a), y: centerY + innerRadius * Math.sin(a) });
      }
      points.push({ x: centerX + innerRadius * Math.cos(currentAngle), y: centerY + innerRadius * Math.sin(currentAngle) });

      if (points.length > 1) {
        const lines: number[][] = [];
        for (let i = 1; i < points.length; i++) {
          lines.push([points[i].x - points[i - 1].x, points[i].y - points[i - 1].y]);
        }
        doc.setFillColor(color[0], color[1], color[2]);
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(0.35);
        doc.lines(lines, points[0].x, points[0].y, [1, 1], 'FD', true);
      }

      const col = Math.floor(index / legendRows);
      const row = index % legendRows;
      const colW = (donutW - 8) / 2;
      const lx = donutX + 4 + col * colW;
      const ly = donutY + 9 + donutBandH + row * legendRowH;
      doc.setFillColor(color[0], color[1], color[2]);
      doc.rect(lx, ly, 2.2, 2.2, 'F');
      doc.setFontSize(5.2);
      doc.setTextColor(63, 63, 70);
      doc.setFont('helvetica', 'normal');
      const percent = ((item.total / totalExpForChart) * 100).toFixed(1);
      const shortName = item.name.length > 13 ? item.name.substring(0, 12) + '…' : item.name;
      doc.text(`${shortName} (${percent}%)`, lx + 3.2, ly + 1.9);

      currentAngle = endAngle;
    });

    doc.setTextColor(113, 113, 122);
    doc.setFontSize(5.5);
    doc.text('Total', centerX, centerY - 1.5, { align: 'center' });
    doc.setTextColor(24, 24, 27);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text(formatCurrencySimple(totalExpForChart), centerX, centerY + 2.2, { align: 'center' });

    const pageCount = doc.getNumberOfPages();
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(150, 150, 150);
    doc.text(`Generado el: ${new Date().toLocaleDateString('es-ES')}`, 283, 202, { align: 'right' });
    doc.text(`1 de ${pageCount}`, 148, 202, { align: 'center' });

    const suffix = selectedAccountAlias ? `_${selectedAccountAlias.replace(/\s+/g, '_')}` : '';
    doc.save(`Analisis_Anual_${year}${suffix}.pdf`);
  };

  const monthLabels = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

  const getCellClass = (val: number, isSubRow = false, isExpense = false) => {
    if (isZeroAmount(val)) return 'text-zinc-300 dark:text-zinc-700';
    if (isExpense && val < -ZERO_EPS) {
      return isSubRow
        ? 'text-emerald-600/80 dark:text-emerald-400/80 font-normal'
        : 'text-emerald-600 dark:text-emerald-400 font-medium';
    }
    return isSubRow
      ? 'text-zinc-500 dark:text-zinc-400 font-normal'
      : 'text-zinc-700 dark:text-zinc-200 font-medium';
  };

  const netYear = data.totalIncomeYear - data.totalExpenseYear;
  const savingsRateYear =
    data.totalIncomeYear > ZERO_EPS ? (netYear / data.totalIncomeYear) * 100 : null;
  const avgDivisor = data.mesesParaMedia || 12;

  const formatAvg = (total: number) =>
    formatCurrency(round2(total / avgDivisor)).replace('€', '').trim();

  const inspectAnnual = (opts: {
    flowType?: 'income' | 'expense';
    category?: string;
    concept?: string;
    originKey?: string;
    originLabel?: string;
    month?: number;
  }) => {
    const periodLabel = opts.month
      ? `${getMonthName(opts.month).charAt(0).toUpperCase() + getMonthName(opts.month).slice(1)} ${year}`
      : `Año ${year}`;
    const title = opts.originLabel
      ? opts.originLabel
      : opts.concept
      ? `${opts.category} · ${opts.concept}`
      : opts.category ??
        (opts.flowType === 'income'
          ? 'Ingresos'
          : opts.flowType === 'expense'
          ? 'Gastos'
          : 'Movimientos');
    onInspectMovements({
      mode: 'drilldown',
      title,
      subtitle: selectedAccountAlias ? `${periodLabel} · ${selectedAccountAlias}` : periodLabel,
      accountId: selectedAccountId,
      year,
      month: opts.month,
      category: opts.category,
      concept: opts.concept,
      originKey: opts.originKey,
      flowType: opts.flowType,
      compensarDevoluciones,
    });
  };

  const RenderSection = ({
    groups,
    type,
  }: {
    groups: CategoryGroup[];
    type: 'income' | 'expense';
  }) => {
    const isIncome = type === 'income';
    const accentText = isIncome
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-zinc-900 dark:text-zinc-100';
    const borderLeft = isIncome ? 'border-l-emerald-500' : 'border-l-zinc-400 dark:border-l-zinc-600';

    return (
      <>
        {groups.map((group) => (
          <React.Fragment key={`${type}-${group.name}`}>
            <tr
              className={
                isReducedView
                  ? 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40 border-b border-zinc-100 dark:border-zinc-800/70'
                  : 'bg-zinc-50/90 dark:bg-zinc-800/40 border-b border-zinc-200/60 dark:border-zinc-800'
              }
            >
              <td
                onClick={() => inspectAnnual({ flowType: type, category: group.name })}
                title={`Ver apuntes de ${group.name} (${year})`}
                className={`sticky left-0 z-10 cursor-pointer hover:text-[#007AFF] dark:hover:text-[#4DA3FF] transition-colors ${
                  isReducedView
                    ? 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 font-medium'
                    : `bg-zinc-50 dark:bg-zinc-800/90 font-semibold ${accentText}`
                } px-4 py-2.5 text-left text-[13px] border-r border-zinc-200/70 dark:border-zinc-800 border-l-2 ${borderLeft}`}
              >
                {group.name}
              </td>
              {group.monthlyTotals.map((total, idx) => {
                const hasVal = !isZeroAmount(total);
                return (
                  <td
                    key={idx}
                    onClick={() =>
                      hasVal && inspectAnnual({ flowType: type, category: group.name, month: idx + 1 })
                    }
                    title={hasVal ? `Ver apuntes de ${group.name} en ${monthLabels[idx]} ${year}` : undefined}
                    className={`px-3 py-2.5 text-xs tabular-nums ${
                      hasVal ? 'cursor-pointer hover:bg-[#007AFF]/10 transition-colors' : ''
                    } ${
                      !isIncome && total < -ZERO_EPS
                        ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                        : isReducedView
                        ? 'text-zinc-700 dark:text-zinc-300'
                        : `font-semibold ${accentText}`
                    }`}
                  >
                    {hasVal ? formatCurrency(total).replace('€', '') : '—'}
                  </td>
                );
              })}
              <td
                className={`hidden 2xl:table-cell px-3 py-2.5 text-xs tabular-nums border-l border-zinc-200/60 dark:border-zinc-800 ${
                  !isIncome && group.grandTotal < -ZERO_EPS
                    ? 'text-emerald-600/80 dark:text-emerald-400/80'
                    : 'text-zinc-500 dark:text-zinc-400'
                } bg-zinc-50/60 dark:bg-zinc-900/40`}
                title={`Media sobre ${avgDivisor} meses`}
              >
                {formatAvg(group.grandTotal)}
              </td>
              <td
                onClick={() => inspectAnnual({ flowType: type, category: group.name })}
                title={`Media mensual: ${formatCurrency(round2(group.grandTotal / avgDivisor))}/mes · Clic para ver apuntes`}
                className={`px-4 py-2.5 text-[13px] tabular-nums font-semibold cursor-pointer hover:bg-[#007AFF]/10 transition-colors ${
                  !isIncome && group.grandTotal < -ZERO_EPS
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : accentText
                } bg-zinc-100/50 dark:bg-zinc-800/60`}
              >
                {formatCurrency(group.grandTotal)}
              </td>
            </tr>

            {!isReducedView &&
              group.name.toLowerCase() !== 'sin clasificar' &&
              group.rows.map((row) => {
                const rowKey = `${type}|${group.name}|${row.name}`;
                const isExpanded = expandedKeys.has(rowKey);
                const showDropdown = row.hasMultipleOrigins;

                return (
                  <React.Fragment key={rowKey}>
                    <tr
                      className={`hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors border-b border-zinc-100 dark:border-zinc-800/60 ${
                        isExpanded ? 'bg-zinc-50/80 dark:bg-zinc-800/30' : ''
                      }`}
                    >
                      <td className="sticky left-0 z-10 bg-white dark:bg-zinc-900 px-4 py-2 text-left text-[13px] border-r border-zinc-100 dark:border-zinc-800 pl-7">
                        <div
                          className="flex items-center gap-2 select-none cursor-pointer group"
                          onClick={() =>
                            showDropdown
                              ? toggleRow(type, group.name, row.name)
                              : inspectAnnual({
                                  flowType: type,
                                  category: group.name,
                                  concept: row.name,
                                })
                          }
                          title={
                            showDropdown
                              ? 'Expandir orígenes del concepto'
                              : `Ver apuntes de ${row.name} (${year})`
                          }
                        >
                          {showDropdown ? (
                            <span className="text-zinc-400">
                              {isExpanded ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </span>
                          ) : (
                            <span className="w-3" />
                          )}
                          <span
                            className={`group-hover:text-[#007AFF] dark:group-hover:text-[#4DA3FF] transition-colors ${
                              isExpanded
                                ? 'font-semibold text-zinc-900 dark:text-white'
                                : 'text-zinc-600 dark:text-zinc-300'
                            }`}
                          >
                            {row.name}
                          </span>
                        </div>
                      </td>
                      {row.months.map((val, mIdx) => {
                        const hasVal = !isZeroAmount(val);
                        return (
                          <td
                            key={mIdx}
                            onClick={() =>
                              hasVal &&
                              inspectAnnual({
                                flowType: type,
                                category: group.name,
                                concept: row.name,
                                month: mIdx + 1,
                              })
                            }
                            title={
                              hasVal
                                ? `Ver apuntes de ${row.name} en ${monthLabels[mIdx]} ${year}`
                                : undefined
                            }
                            className={`px-3 py-2 text-xs tabular-nums border-r border-dashed border-zinc-100 dark:border-zinc-800/60 ${
                              hasVal ? 'cursor-pointer hover:bg-[#007AFF]/10 transition-colors' : ''
                            } ${getCellClass(val, false, !isIncome)}`}
                          >
                            {hasVal
                              ? val.toLocaleString('es-ES', {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })
                              : ''}
                          </td>
                        );
                      })}
                      <td
                        className={`hidden 2xl:table-cell px-3 py-2 text-xs tabular-nums border-l border-zinc-200/60 dark:border-zinc-800 ${
                          !isIncome && row.total < -ZERO_EPS
                            ? 'text-emerald-600/80 dark:text-emerald-400/80'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                        title={`Media sobre ${avgDivisor} meses`}
                      >
                        {formatAvg(row.total)}
                      </td>
                      <td
                        onClick={() =>
                          inspectAnnual({
                            flowType: type,
                            category: group.name,
                            concept: row.name,
                          })
                        }
                        title={`Media mensual: ${formatCurrency(round2(row.total / avgDivisor))}/mes · Clic para ver apuntes`}
                        className={`px-4 py-2 text-[13px] tabular-nums font-medium cursor-pointer hover:bg-[#007AFF]/10 transition-colors ${
                          !isIncome && row.total < -ZERO_EPS
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-zinc-800 dark:text-zinc-200'
                        } bg-zinc-50/60 dark:bg-zinc-800/30 border-l border-zinc-200/70 dark:border-zinc-800`}
                      >
                        {formatCurrency(row.total)}
                      </td>
                    </tr>

                    {isExpanded &&
                      row.breakdown.map((detail, dIdx) => (
                        <tr
                          key={`${rowKey}-detail-${dIdx}`}
                          className="bg-zinc-50/40 dark:bg-zinc-950/30 border-b border-zinc-100/70 dark:border-zinc-800/40"
                        >
                          <td
                            onClick={() =>
                              inspectAnnual({
                                flowType: type,
                                category: group.name,
                                concept: row.name,
                                originKey: detail.originKey,
                                originLabel: detail.originalName,
                              })
                            }
                            className="sticky left-0 z-10 bg-zinc-50 dark:bg-zinc-900 px-4 py-1.5 text-left text-[11px] border-r border-zinc-100 dark:border-zinc-800 pl-12 text-zinc-500 hover:text-[#007AFF] dark:text-zinc-400 dark:hover:text-[#4DA3FF] font-mono truncate max-w-[240px] cursor-pointer transition-colors"
                            title={`${detail.originalName} · Clic para ver apuntes`}
                          >
                            {detail.originalName.toLowerCase()}
                          </td>
                          {detail.months.map((val, mIdx) => {
                            const hasVal = !isZeroAmount(val);
                            return (
                              <td
                                key={mIdx}
                                onClick={() =>
                                  hasVal &&
                                  inspectAnnual({
                                    flowType: type,
                                    category: group.name,
                                    concept: row.name,
                                    originKey: detail.originKey,
                                    originLabel: detail.originalName,
                                    month: mIdx + 1,
                                  })
                                }
                                title={
                                  hasVal
                                    ? `Ver apuntes de "${detail.originalName}" en ${monthLabels[mIdx]} ${year}`
                                    : undefined
                                }
                                className={`px-3 py-1.5 text-[11px] tabular-nums border-r border-dashed border-zinc-100 dark:border-zinc-800/50 ${
                                  hasVal ? 'cursor-pointer hover:bg-[#007AFF]/10 transition-colors' : ''
                                } ${getCellClass(val, true, !isIncome)}`}
                              >
                                {hasVal
                                  ? val.toLocaleString('es-ES', {
                                      minimumFractionDigits: 0,
                                      maximumFractionDigits: 2,
                                    })
                                  : ''}
                              </td>
                            );
                          })}
                          <td className="hidden 2xl:table-cell px-3 py-1.5 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500 border-l border-zinc-200/50 dark:border-zinc-800">
                            {formatAvg(detail.total)}
                          </td>
                          <td
                            onClick={() =>
                              inspectAnnual({
                                flowType: type,
                                category: group.name,
                                concept: row.name,
                                originKey: detail.originKey,
                                originLabel: detail.originalName,
                              })
                            }
                            title={`Media mensual: ${formatCurrency(round2(detail.total / avgDivisor))}/mes · Clic para ver apuntes`}
                            className={`px-4 py-1.5 text-[11px] tabular-nums cursor-pointer hover:bg-[#007AFF]/10 transition-colors ${
                              !isIncome && detail.total < -ZERO_EPS
                                ? 'text-emerald-600/80 dark:text-emerald-400/80'
                                : 'text-zinc-500 dark:text-zinc-400'
                            } bg-zinc-50/40 dark:bg-zinc-900/40 border-l border-zinc-200/60 dark:border-zinc-800`}
                          >
                            {formatCurrency(detail.total)}
                          </td>
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}
          </React.Fragment>
        ))}
      </>
    );
  };

  return (
    <div className="space-y-6 h-full flex flex-col">
      {/* Cabecera limpia */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Análisis Anual
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Matriz completa de ingresos y gastos de {year}
            {selectedAccountAlias ? ` · ${selectedAccountAlias}` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CompensarToggle />
          <button
            onClick={() => setIsReducedView(!isReducedView)}
            className="h-9 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            {isReducedView ? (
              <Maximize2 className="w-3.5 h-3.5 text-zinc-500" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5 text-zinc-500" />
            )}
            <span className="hidden sm:inline">
              {isReducedView ? 'Vista detallada' : 'Vista reducida'}
            </span>
          </button>
          <button
            onClick={generatePDF}
            className="h-9 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <FileDown className="w-3.5 h-3.5 text-zinc-500" />
            <span className="hidden sm:inline">Exportar PDF</span>
          </button>
          <AccountSelector
            selectedAccountId={selectedAccountId}
            onChange={onAccountChange}
            cuentas={cuentas}
          />
          <YearSelector
            selectedYear={year}
            selectedAccountId={selectedAccountId}
            onChange={setYear}
          />
        </div>
      </div>

      {/* KPIs anuales (mismo criterio que Análisis Mensual) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Ingresos ({year})
            </span>
            <span className="p-1.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400 mt-3">
            {loading ? '—' : formatCurrency(data.totalIncomeYear)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Gastos ({year})
            </span>
            <span className="p-1.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <ArrowDownRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50 mt-3">
            {loading ? '—' : formatCurrency(data.totalExpenseYear)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Balance neto ({year})
            </span>
            <span className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2 flex-wrap">
            <p
              className={`text-2xl font-semibold tracking-tight tabular-nums ${
                netYear >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {loading ? '—' : formatCurrency(netYear)}
            </p>
            {!loading && savingsRateYear !== null && (
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums ${
                  savingsRateYear >= 0
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                }`}
                title="Tasa de ahorro anual: (Ingresos − Gastos) / Ingresos"
              >
                {savingsRateYear >= 0 ? 'Ahorro' : 'Déficit'}{' '}
                {Math.abs(savingsRateYear).toLocaleString('es-ES', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
                %
              </span>
            )}
          </div>
        </div>

        <div className="bg-[#007AFF]/10 dark:bg-[#007AFF]/15 p-5 rounded-xl border border-[#007AFF]/30 dark:border-[#007AFF]/35 shadow-[0_1px_2px_rgba(0,122,255,0.06)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#007AFF] dark:text-[#4DA3FF] truncate">
              {patrimonioLabel}
            </span>
            <span className="p-1.5 rounded-md bg-[#007AFF]/15 dark:bg-[#007AFF]/20 text-[#007AFF] dark:text-[#4DA3FF] shrink-0">
              <Landmark className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0062CC] dark:text-[#66B2FF] mt-3">
            {loading || patrimonio === null ? '—' : formatCurrency(patrimonio)}
          </p>
        </div>
      </div>

      {/* Matriz anual */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex-1 overflow-hidden flex flex-col">
        {loading ? (
          <div className="p-8 space-y-4">
            <div className="h-9 bg-zinc-100 dark:bg-zinc-800 rounded-lg animate-pulse" />
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-6 bg-zinc-50 dark:bg-zinc-800/50 rounded animate-pulse" />
            ))}
          </div>
        ) : data.income.length === 0 && data.expenses.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-16">
            <Table2 className="w-10 h-10 text-zinc-300 dark:text-zinc-700 mb-3" />
            <h3 className="text-base font-semibold text-zinc-800 dark:text-zinc-200">Matriz vacía</h3>
            <p className="text-sm text-zinc-500 text-center max-w-sm mt-1">
              No hay movimientos registrados para el año {year}. Selecciona otro año o cambia de cuenta.
            </p>
          </div>
        ) : (
          <div className="overflow-auto flex-1">
            <table className="w-full text-right border-collapse">
              <thead className="bg-zinc-50 dark:bg-zinc-900 sticky top-0 z-20 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="text-left px-4 py-3 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider sticky left-0 z-10 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 min-w-[230px]">
                    {isReducedView ? 'Categoría' : 'Concepto'}
                  </th>
                  {monthLabels.map((m) => (
                    <th
                      key={m}
                      className="px-3 py-3 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase min-w-[78px]"
                    >
                      {m}
                    </th>
                  ))}
                  <th
                    className="hidden 2xl:table-cell px-3 py-3 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase min-w-[84px] border-l border-zinc-200/70 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900"
                    title={`Media mensual calculada sobre ${avgDivisor} meses con datos`}
                  >
                    Media/m
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 uppercase min-w-[105px] bg-zinc-100/80 dark:bg-zinc-800/80">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-emerald-500/8 border-b border-zinc-200/70 dark:border-zinc-800">
                  <td
                    colSpan={15}
                    className="sticky left-0 z-10 px-4 py-2 text-left text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider"
                  >
                    Ingresos
                  </td>
                </tr>
                {data.income.length > 0 ? (
                  <RenderSection groups={data.income} type="income" />
                ) : (
                  <tr>
                    <td colSpan={15} className="py-4 text-center text-zinc-400 text-xs">
                      Sin ingresos registrados
                    </td>
                  </tr>
                )}

                <tr className="bg-emerald-500/10 font-semibold border-t border-b border-emerald-500/20">
                  <td className="sticky left-0 z-10 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2.5 text-left text-emerald-800 dark:text-emerald-300 text-xs uppercase tracking-wider">
                    Total ingresos
                  </td>
                  {data.totalIncomeByMonth.map((val, idx) => (
                    <td key={idx} className="px-3 py-2.5 text-xs tabular-nums text-emerald-700 dark:text-emerald-300">
                      {!isZeroAmount(val) ? formatCurrency(val).replace('€', '') : '—'}
                    </td>
                  ))}
                  <td
                    className="hidden 2xl:table-cell px-3 py-2.5 text-xs tabular-nums text-emerald-700/80 dark:text-emerald-300/80 border-l border-emerald-500/20"
                    title={`Media mensual sobre ${avgDivisor} meses`}
                  >
                    {formatAvg(data.totalIncomeYear)}
                  </td>
                  <td
                    className="px-4 py-2.5 text-[13px] tabular-nums text-emerald-800 dark:text-emerald-200"
                    title={`Media mensual: ${formatCurrency(round2(data.totalIncomeYear / avgDivisor))}/mes`}
                  >
                    {formatCurrency(data.totalIncomeYear)}
                  </td>
                </tr>

                <tr>
                  <td colSpan={15} className="h-5 bg-zinc-50/70 dark:bg-zinc-950/40" />
                </tr>

                <tr className="bg-rose-500/8 border-b border-zinc-200/70 dark:border-zinc-800">
                  <td
                    colSpan={15}
                    className="sticky left-0 z-10 px-4 py-2 text-left text-[11px] font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider"
                  >
                    Gastos
                  </td>
                </tr>
                {data.expenses.length > 0 ? (
                  <RenderSection groups={data.expenses} type="expense" />
                ) : (
                  <tr>
                    <td colSpan={15} className="py-4 text-center text-zinc-400 text-xs">
                      Sin gastos registrados
                    </td>
                  </tr>
                )}

                <tr className="bg-zinc-100/90 dark:bg-zinc-800/70 font-semibold border-t border-b border-zinc-200 dark:border-zinc-700">
                  <td className="sticky left-0 z-10 bg-zinc-100 dark:bg-zinc-800 px-4 py-2.5 text-left text-zinc-900 dark:text-zinc-100 text-xs uppercase tracking-wider">
                    Total gastos
                  </td>
                  {data.totalExpenseByMonth.map((val, idx) => (
                    <td key={idx} className="px-3 py-2.5 text-xs tabular-nums text-zinc-800 dark:text-zinc-200">
                      {!isZeroAmount(val) ? formatCurrency(val).replace('€', '') : '—'}
                    </td>
                  ))}
                  <td
                    className="hidden 2xl:table-cell px-3 py-2.5 text-xs tabular-nums text-zinc-600 dark:text-zinc-400 border-l border-zinc-200 dark:border-zinc-700"
                    title={`Media mensual sobre ${avgDivisor} meses`}
                  >
                    {formatAvg(data.totalExpenseYear)}
                  </td>
                  <td
                    className="px-4 py-2.5 text-[13px] tabular-nums text-zinc-900 dark:text-white"
                    title={`Media mensual: ${formatCurrency(round2(data.totalExpenseYear / avgDivisor))}/mes`}
                  >
                    {formatCurrency(data.totalExpenseYear)}
                  </td>
                </tr>
              </tbody>

              <tfoot className="sticky bottom-0 z-20 bg-zinc-900 font-semibold border-t border-zinc-700">
                <tr>
                  <td className="sticky left-0 z-10 bg-zinc-900 px-4 py-3 text-left text-zinc-100 text-xs uppercase tracking-wider">
                    Balance neto
                  </td>
                  {monthLabels.map((_, idx) => {
                    const net = data.totalIncomeByMonth[idx] - data.totalExpenseByMonth[idx];
                    const colorClass =
                      net === 0 ? 'text-zinc-500' : net > 0 ? 'text-emerald-400' : 'text-rose-400';
                    return (
                      <td key={idx} className={`px-3 py-3 text-xs tabular-nums ${colorClass}`}>
                        {net !== 0 ? formatCurrency(net).replace('€', '') : '—'}
                      </td>
                    );
                  })}
                  <td
                    className={`hidden 2xl:table-cell px-3 py-3 text-xs tabular-nums border-l border-zinc-800 ${
                      netYear >= 0 ? 'text-emerald-400/80' : 'text-rose-400/80'
                    }`}
                    title={`Media mensual sobre ${avgDivisor} meses`}
                  >
                    {formatAvg(netYear)}
                  </td>
                  <td
                    className={`px-4 py-3 text-sm tabular-nums ${
                      netYear >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                    title={`Media mensual: ${formatCurrency(round2(netYear / avgDivisor))}/mes`}
                  >
                    {formatCurrency(netYear)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AnnualAnalysis;
