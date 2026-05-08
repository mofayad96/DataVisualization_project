const state = {
  rawRows: [],
  rows: [],
  listenersBound: false,
  filters: {
    region: 'all',
    category: 'all',
    customerType: 'all',
    paymentMethod: 'all',
  },
};

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
});

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const elements = {
  statusChip: document.getElementById('statusChip'),
  reloadSample: document.getElementById('reloadSample'),
  csvInput: document.getElementById('csvInput'),
  regionFilter: document.getElementById('regionFilter'),
  categoryFilter: document.getElementById('categoryFilter'),
  customerFilter: document.getElementById('customerFilter'),
  paymentFilter: document.getElementById('paymentFilter'),
  kpiGrid: document.getElementById('kpiGrid'),
  regionChart: document.getElementById('regionChart'),
  categoryChart: document.getElementById('categoryChart'),
  trendChart: document.getElementById('trendChart'),
  customerDistribution: document.getElementById('customerDistribution'),
  paymentDistribution: document.getElementById('paymentDistribution'),
  tableBody: document.getElementById('tableBody'),
  regionKicker: document.getElementById('regionKicker'),
  categoryKicker: document.getElementById('categoryKicker'),
  trendKicker: document.getElementById('trendKicker'),
  tableKicker: document.getElementById('tableKicker'),
};

function parseCSV(text) {
  const rows = [];
  const lines = [];
  let current = '';
  let row = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === '"') {
      if (inQuotes && text[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (character === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
      continue;
    }

    if ((character === '\n' || character === '\r') && !inQuotes) {
      if (character === '\r' && text[index + 1] === '\n') {
        index += 1;
      }
      row.push(current.trim());
      current = '';
      if (row.some((value) => value !== '')) {
        lines.push(row);
      }
      row = [];
      continue;
    }

    current += character;
  }

  if (current.length || row.length) {
    row.push(current.trim());
    if (row.some((value) => value !== '')) {
      lines.push(row);
    }
  }

  if (!lines.length) {
    return [];
  }

  const headers = lines[0];
  for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
    const values = lines[lineIndex];
    const record = {};

    headers.forEach((header, headerIndex) => {
      record[header] = values[headerIndex] ?? '';
    });

    rows.push(record);
  }

  return rows;
}

function toNumber(value) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeRows(rows) {
  return rows.map((row) => {
    const saleDate = row.Sale_Date ? new Date(row.Sale_Date) : null;
    const quantity = toNumber(row.Quantity_Sold);
    const unitCost = toNumber(row.Unit_Cost);
    const unitPrice = toNumber(row.Unit_Price);
    const discount = toNumber(row.Discount);
    const salesAmount = toNumber(row.Sales_Amount);
    const revenueRaw = unitPrice * quantity;
    const revenueAfter = revenueRaw * (1 - discount);
    const profit = (unitPrice - unitCost) * quantity;

    return {
      ...row,
      Sale_Date: saleDate && !Number.isNaN(saleDate.getTime()) ? saleDate : null,
      Quantity_Sold: quantity,
      Unit_Cost: unitCost,
      Unit_Price: unitPrice,
      Discount: discount,
      Sales_Amount: salesAmount,
      revenueRaw,
      revenueAfter,
      profit,
      normalizedSalesAmount: salesAmount > 0 ? salesAmount : revenueAfter,
    };
  });
}

function uniqueValues(rows, field) {
  return [...new Set(rows.map((row) => row[field]).filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

function buildOptions(selectElement, values) {
  const currentValue = selectElement.value || 'all';
  selectElement.innerHTML = '';

  const options = [
    { label: 'All', value: 'all' },
    ...values.map((value) => ({ label: value, value })),
  ];

  for (const option of options) {
    const optionElement = document.createElement('option');
    optionElement.value = option.value;
    optionElement.textContent = option.label;
    selectElement.appendChild(optionElement);
  }

  selectElement.value = options.some((option) => option.value === currentValue) ? currentValue : 'all';
}

function filterRows(rows) {
  return rows.filter((row) => {
    const { region, category, customerType, paymentMethod } = state.filters;
    return (
      (region === 'all' || row.Region === region) &&
      (category === 'all' || row.Product_Category === category) &&
      (customerType === 'all' || row.Customer_Type === customerType) &&
      (paymentMethod === 'all' || row.Payment_Method === paymentMethod)
    );
  });
}

function groupBy(rows, key, valueKey = 'normalizedSalesAmount') {
  const buckets = new Map();

  for (const row of rows) {
    const bucket = row[key] || 'Unknown';
    buckets.set(bucket, (buckets.get(bucket) || 0) + (row[valueKey] || 0));
  }

  return [...buckets.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((left, right) => right.value - left.value);
}

function formatCurrency(value) {
  return currencyFormatter.format(value || 0);
}

function formatValueForKpi(value) {
  if (Math.abs(value) >= 1000000) {
    return `${(value / 1000000).toFixed(1)}M`;
  }

  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toFixed(1)}K`;
  }

  return numberFormatter.format(value);
}

function createKpiCard(label, value, note, accent) {
  const card = document.createElement('article');
  card.className = 'card kpi-card';
  card.innerHTML = `
    <div class="kpi-label">${label}</div>
    <div class="kpi-value" style="color:${accent}">${value}</div>
    <div class="kpi-note">${note}</div>
  `;
  return card;
}

function renderKpis(rows) {
  const totalOrders = rows.length;
  const totalRaw = rows.reduce((sum, row) => sum + row.revenueRaw, 0);
  const totalAfter = rows.reduce((sum, row) => sum + row.revenueAfter, 0);
  const totalProfit = rows.reduce((sum, row) => sum + row.profit, 0);
  const averageSales = totalOrders ? totalAfter / totalOrders : 0;

  const cards = [
    createKpiCard('Orders', formatValueForKpi(totalOrders), 'Total transactions currently in view.', 'var(--accent-2)'),
    createKpiCard('Revenue', formatCurrency(totalAfter), `Raw sales: ${formatCurrency(totalRaw)}.`, 'var(--accent)'),
    createKpiCard('Profit', formatCurrency(totalProfit), 'Based on unit margin multiplied by quantity.', 'var(--accent-4)'),
    createKpiCard('Avg transaction', formatCurrency(averageSales), 'Average sales after discounts.', 'var(--accent-3)'),
  ];

  elements.kpiGrid.replaceChildren(...cards);
}

function createSvg(width, height) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Sales chart');
  return svg;
}

function ensureGradientDefs(svg, primary, secondary) {
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');

  const gradientA = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  gradientA.setAttribute('id', 'grad-0');
  gradientA.setAttribute('x1', '0%');
  gradientA.setAttribute('x2', '100%');
  gradientA.setAttribute('y1', '0%');
  gradientA.setAttribute('y2', '0%');
  const stopA1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stopA1.setAttribute('offset', '0%');
  stopA1.setAttribute('stop-color', primary);
  const stopA2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stopA2.setAttribute('offset', '100%');
  stopA2.setAttribute('stop-color', secondary);
  gradientA.append(stopA1, stopA2);

  const gradientB = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  gradientB.setAttribute('id', 'grad-1');
  gradientB.setAttribute('x1', '0%');
  gradientB.setAttribute('x2', '100%');
  gradientB.setAttribute('y1', '0%');
  gradientB.setAttribute('y2', '0%');
  const stopB1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stopB1.setAttribute('offset', '0%');
  stopB1.setAttribute('stop-color', '#ffb347');
  const stopB2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stopB2.setAttribute('offset', '100%');
  stopB2.setAttribute('stop-color', '#e8648e');
  gradientB.append(stopB1, stopB2);

  defs.append(gradientA, gradientB);
  svg.appendChild(defs);
}

function renderBarChart(container, items, { primary = '#49d3c2', secondary = '#79a7ff', caption = '' } = {}) {
  container.innerHTML = '';

  if (!items.length) {
    container.innerHTML = '<div class="empty-state">No data matches the current filters.</div>';
    return;
  }

  const width = 640;
  const barHeight = 42;
  const rowGap = 16;
  const topPadding = caption ? 42 : 24;
  const bottomPadding = 30;
  const leftPadding = 130;
  const rightPadding = 34;
  const chartWidth = width - leftPadding - rightPadding;
  const height = topPadding + bottomPadding + items.length * barHeight + (items.length - 1) * rowGap;
  const maxValue = Math.max(...items.map((item) => item.value), 1);

  const svg = createSvg(width, height);
  ensureGradientDefs(svg, primary, secondary);

  if (caption) {
    const captionText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    captionText.setAttribute('x', leftPadding);
    captionText.setAttribute('y', 24);
    captionText.setAttribute('class', 'chart-subtitle');
    captionText.textContent = caption;
    svg.appendChild(captionText);
  }

  items.forEach((item, index) => {
    const y = topPadding + index * (barHeight + rowGap);
    const barWidth = (item.value / maxValue) * chartWidth;

    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', 0);
    label.setAttribute('y', y + 26);
    label.setAttribute('class', 'bar-label');
    label.textContent = item.label;
    svg.appendChild(label);

    const track = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    track.setAttribute('x', leftPadding);
    track.setAttribute('y', y);
    track.setAttribute('width', chartWidth);
    track.setAttribute('height', barHeight);
    track.setAttribute('rx', '14');
    track.setAttribute('fill', 'rgba(255,255,255,0.06)');
    svg.appendChild(track);

    const bar = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bar.setAttribute('x', leftPadding);
    bar.setAttribute('y', y);
    bar.setAttribute('width', Math.max(barWidth, 6));
    bar.setAttribute('height', barHeight);
    bar.setAttribute('rx', '14');
    bar.setAttribute('fill', `url(#grad-${index % 2})`);
    svg.appendChild(bar);

    const valueLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    valueLabel.setAttribute('x', leftPadding + Math.max(barWidth, 6) + 10);
    valueLabel.setAttribute('y', y + 26);
    valueLabel.setAttribute('class', 'axis-label');
    valueLabel.textContent = formatCurrency(item.value);
    svg.appendChild(valueLabel);
  });

  container.appendChild(svg);
}

function renderDistribution(container, items, colors) {
  container.innerHTML = '';

  if (!items.length) {
    container.innerHTML = '<div class="empty-state">No data matches the current filters.</div>';
    return;
  }

  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;

  items.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'dist-row';
    row.innerHTML = `
      <div class="dist-label">
        <span>${item.label}</span>
        <strong>${Math.round((item.value / total) * 100)}%</strong>
      </div>
      <div class="dist-track"><div class="dist-fill"></div></div>
    `;
    const fill = row.querySelector('.dist-fill');
    fill.style.width = `${(item.value / total) * 100}%`;
    fill.style.background = colors[index % colors.length];
    container.appendChild(row);
  });
}

function renderTable(rows) {
  elements.tableBody.innerHTML = '';

  if (!rows.length) {
    const emptyRow = document.createElement('tr');
    emptyRow.innerHTML = '<td colspan="8" class="empty-state">No rows available for the current filters.</td>';
    elements.tableBody.appendChild(emptyRow);
    return;
  }

  rows
    .slice()
    .sort((left, right) => {
      const leftDate = left.Sale_Date ? left.Sale_Date.getTime() : 0;
      const rightDate = right.Sale_Date ? right.Sale_Date.getTime() : 0;
      return rightDate - leftDate;
    })
    .slice(0, 12)
    .forEach((row) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${row.Sale_Date ? dateFormatter.format(row.Sale_Date) : 'Unknown'}</td>
        <td>${row.Sales_Rep || 'Unknown'}</td>
        <td>${row.Region || 'Unknown'}</td>
        <td>${row.Product_Category || 'Unknown'}</td>
        <td>${row.Customer_Type || 'Unknown'}</td>
        <td>${row.Payment_Method || 'Unknown'}</td>
        <td class="num">${row.Quantity_Sold}</td>
        <td class="num">${formatCurrency(row.normalizedSalesAmount)}</td>
      `;
      elements.tableBody.appendChild(tr);
    });
}

function renderDashboard() {
  const filteredRows = filterRows(state.rows);
  const regionData = groupBy(filteredRows, 'Region');
  const categoryData = groupBy(filteredRows, 'Product_Category');
  const customerData = groupBy(filteredRows, 'Customer_Type');
  const paymentData = groupBy(filteredRows, 'Payment_Method');
  const monthlyData = groupBy(
    filteredRows.map((row) => ({
      ...row,
      monthKey: row.Sale_Date
        ? `${row.Sale_Date.getFullYear()}-${String(row.Sale_Date.getMonth() + 1).padStart(2, '0')}`
        : 'Unknown',
    })),
    'monthKey'
  );

  renderKpis(filteredRows);
  renderBarChart(elements.regionChart, regionData, {
    primary: '#49d3c2',
    secondary: '#79a7ff',
    caption: 'Revenue grouped by region',
  });
  renderBarChart(elements.categoryChart, categoryData, {
    primary: '#ffb347',
    secondary: '#e8648e',
    caption: 'Revenue grouped by category',
  });

  const monthSorted = monthlyData
    .filter((item) => item.label !== 'Unknown')
    .sort((left, right) => left.label.localeCompare(right.label));
  renderBarChart(elements.trendChart, monthSorted, {
    primary: '#79a7ff',
    secondary: '#49d3c2',
    caption: 'Monthly revenue after discounts',
  });

  renderDistribution(elements.customerDistribution, customerData, ['linear-gradient(90deg, #49d3c2, #79a7ff)', 'linear-gradient(90deg, #ffb347, #e8648e)']);
  renderDistribution(elements.paymentDistribution, paymentData, ['linear-gradient(90deg, #e8648e, #ffb347)', 'linear-gradient(90deg, #49d3c2, #79a7ff)']);
  renderTable(filteredRows);

  const totalOrders = filteredRows.length;
  const topRegion = regionData[0]?.label || 'N/A';
  const topCategory = categoryData[0]?.label || 'N/A';
  const topMonth = monthSorted[monthSorted.length - 1]?.label || 'N/A';

  elements.regionKicker.textContent = `${regionData.length} regions`;
  elements.categoryKicker.textContent = `${categoryData.length} categories`;
  elements.trendKicker.textContent = `${monthSorted.length} active months`;
  elements.tableKicker.textContent = `${totalOrders} matching orders`;
  elements.statusChip.textContent = `Showing ${totalOrders} rows · Top region ${topRegion} · Top category ${topCategory} · Latest month ${topMonth}`;
}

function syncFilters() {
  state.filters.region = elements.regionFilter.value;
  state.filters.category = elements.categoryFilter.value;
  state.filters.customerType = elements.customerFilter.value;
  state.filters.paymentMethod = elements.paymentFilter.value;
  renderDashboard();
}

function setupFilterListeners() {
  if (state.listenersBound) {
    return;
  }

  elements.regionFilter.addEventListener('change', syncFilters);
  elements.categoryFilter.addEventListener('change', syncFilters);
  elements.customerFilter.addEventListener('change', syncFilters);
  elements.paymentFilter.addEventListener('change', syncFilters);
  state.listenersBound = true;
}

async function loadSampleData() {
  try {
    elements.statusChip.textContent = 'Loading sales_data.csv...';
    const response = await fetch('sales_data.csv', { cache: 'no-store' });

    if (!response.ok) {
      throw new Error(`Unable to fetch CSV (${response.status})`);
    }

    const text = await response.text();
    loadRows(text, 'Sample dataset loaded from sales_data.csv.');
  } catch (error) {
    elements.statusChip.textContent = 'Auto-load failed. Upload the CSV to continue.';
  }
}

function loadRows(text, successMessage) {
  const parsedRows = parseCSV(text);
  state.rawRows = parsedRows;
  state.rows = normalizeRows(parsedRows);

  buildOptions(elements.regionFilter, uniqueValues(state.rows, 'Region'));
  buildOptions(elements.categoryFilter, uniqueValues(state.rows, 'Product_Category'));
  buildOptions(elements.customerFilter, uniqueValues(state.rows, 'Customer_Type'));
  buildOptions(elements.paymentFilter, uniqueValues(state.rows, 'Payment_Method'));

  state.filters.region = elements.regionFilter.value;
  state.filters.category = elements.categoryFilter.value;
  state.filters.customerType = elements.customerFilter.value;
  state.filters.paymentMethod = elements.paymentFilter.value;

  setupFilterListeners();
  renderDashboard();
  elements.statusChip.textContent = `${successMessage} ${state.rows.length} records available.`;
}

elements.reloadSample.addEventListener('click', loadSampleData);
elements.csvInput.addEventListener('change', async (event) => {
  const [file] = event.target.files || [];
  if (!file) {
    return;
  }

  const text = await file.text();
  loadRows(text, `Loaded ${file.name}.`);
});

loadSampleData();