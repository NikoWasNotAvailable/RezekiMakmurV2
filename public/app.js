const state = { purchases: [], stores: [], products: [], stock: [] };
let editingPurchaseId = null;
let invoiceLines = [];
const invoiceDraftKey = 'makmur.invoiceDraft';
const $ = (selector) => document.querySelector(selector);
const rupiah = (value) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0);
const printRupiah = (value, width) => {
  const formatted = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value || 0);
  return `<span class="print-money" style="width:${width + 4}ch"><span class="print-currency">Rp</span><span>${formatted}</span></span>`;
};
const api = async (url, options) => {
  const requestOptions = { ...options };
  if (requestOptions.body) {
    requestOptions.headers = { 'Content-Type': 'application/json', ...(requestOptions.headers || {}) };
  }
  const response = await fetch(url, requestOptions);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
};

function renderStores() {
  if (!$('#storeFilter')) return;
  const options = state.stores.map((store) => `<option value="${store.id}">${escapeHtml(store.name)}</option>`).join('');
  $('#storeFilter').innerHTML = '<option value="">All stores</option>' + options;
}

function invoiceCustomers() {
  return state.stores.filter((store) => Number(store.is_customer) === 1);
}

function renderInvoiceAutocompleteOptions() {
  if (!$('#invoiceCustomerOptions')) return;
  const customers = invoiceCustomers();
  const name = $('#invoiceCustomer').value.trim().toLowerCase();
  const address = $('#invoiceAddress').value.trim().toLowerCase();
  const addressMatches = customers.filter((store) => !address || String(store.address || '').toLowerCase().includes(address));
  const nameMatches = customers.filter((store) => !name || store.name.toLowerCase().includes(name));
  $('#invoiceCustomerOptions').innerHTML = addressMatches.map((store) => `<option value="${escapeHtml(store.name)}" label="${escapeHtml(store.address || '')}"></option>`).join('');
  $('#invoiceAddressOptions').innerHTML = nameMatches.map((store) => `<option value="${escapeHtml(store.address || '')}" label="${escapeHtml(store.name)}"></option>`).join('');
}

function syncInvoiceAutocomplete(source) {
  const nameInput = $('#invoiceCustomer');
  const addressInput = $('#invoiceAddress');
  const customers = invoiceCustomers();
  const name = nameInput.value.trim().toLowerCase();
  const address = addressInput.value.trim().toLowerCase();

  if (source === 'customer') {
    const nameMatches = customers.filter((store) => store.name.toLowerCase() === name);
    if (!name) {
      addressInput.value = '';
    } else if (nameMatches.length === 1) {
      addressInput.value = nameMatches[0].address || '';
    } else if (nameMatches.length > 1) {
      const matchingPair = nameMatches.filter((store) => String(store.address || '').trim().toLowerCase() === address);
      if (matchingPair.length === 1) {
        nameInput.value = matchingPair[0].name;
        addressInput.value = matchingPair[0].address || '';
      } else if (address && matchingPair.length === 0) {
        addressInput.value = '';
      }
    } else {
      addressInput.value = '';
    }
  } else if (source === 'address' && address) {
    let addressMatches = customers.filter((store) => String(store.address || '').trim().toLowerCase() === address);
    if (name) addressMatches = addressMatches.filter((store) => store.name.toLowerCase() === name);
    if (addressMatches.length === 1) {
      nameInput.value = addressMatches[0].name;
      addressInput.value = addressMatches[0].address || '';
    }
  }
  renderInvoiceAutocompleteOptions();
}

function getVisiblePurchaseRows() {
  const search = $('#searchInput').value.toLowerCase().trim();
  const dateFrom = $('#dateFromFilter').value;
  const dateTo = $('#dateToFilter').value;
  const storeId = $('#storeFilter').value;
  return state.purchases.filter((purchase) => {
    if (purchase.qty_remaining <= 0) return false;
    const textMatch = !search || `${purchase.product_name} ${purchase.store_name}`.toLowerCase().includes(search);
    const dateMatch = (!dateFrom || purchase.purchase_date >= dateFrom)
      && (!dateTo || purchase.purchase_date <= dateTo);
    return textMatch && dateMatch && (!storeId || String(purchase.store_id) === storeId);
  });
}

function renderRows() {
  if (!$('#purchaseRows')) return;
  const rows = getVisiblePurchaseRows();
  $('#lotCount').textContent = rows.length;
  $('#unitsOnHand').textContent = rows.reduce((sum, row) => sum + row.qty_remaining, 0).toLocaleString('id-ID');
  $('#unpaidBalance').textContent = rupiah(rows.filter((row) => row.status !== 'paid').reduce((sum, row) => sum + row.balance, 0));
  $('#purchaseRows').innerHTML = rows.length ? rows.map((row) => `
    <tr>
      <td>${escapeHtml(row.store_name)}</td><td>${formatDate(row.purchase_date)}</td>
      <td><strong>${escapeHtml(row.product_name)}</strong></td><td>${row.qty_remaining} ${escapeHtml(row.unit)}</td>
      <td>${rupiah(row.unit_price)}</td><td>${rupiah(row.total_amount)}</td>
      <td><span class="status-badge ${row.status}">${row.status}</span></td>
      <td><div class="action-set"><button class="action-button edit-purchase" title="Edit item" type="button" data-id="${row.id}">✎</button><button class="action-button delete-purchase" title="Delete item" type="button" data-id="${row.id}">⌫</button></div></td>
    </tr>`).join('') : '<tr><td class="empty-state" colspan="8">No purchase lots found.</td></tr>';
}

function printProductsAsPdf() {
  const rows = getVisiblePurchaseRows();
  const products = new Map();
  rows.forEach((row) => {
    const name = String(row.product_name || '').trim();
    const key = name.toLowerCase();
    const product = products.get(key) || { name, unit: row.unit, quantity: 0, totalPrice: 0 };
    product.quantity += Number(row.qty_remaining) || 0;
    product.totalPrice += Number(row.total_amount) || 0;
    products.set(key, product);
  });
  const summary = [...products.values()];
  const totalQuantity = summary.reduce((sum, product) => sum + product.quantity, 0);
  const totalPrice = summary.reduce((sum, product) => sum + product.totalPrice, 0);
  const dateFrom = $('#dateFromFilter').value;
  const dateTo = $('#dateToFilter').value;
  const dateRange = dateFrom || dateTo
    ? `${dateFrom ? formatDate(dateFrom) : 'Any date'} - ${dateTo ? formatDate(dateTo) : 'Any date'}`
    : 'All dates';
  const storeName = $('#storeFilter').selectedOptions[0]?.textContent || 'All stores';
  const search = $('#searchInput').value.trim();
  const filters = [`Date: ${dateRange}`, `Store: ${storeName}`, ...(search ? [`Search: ${search}`] : [])].join(' | ');
  const printRoot = $('#productPrintRoot');
  printRoot.innerHTML = `
    <header class="product-print-heading">
      <div><h1>Product Inventory Summary</h1><p>${escapeHtml(filters)}</p></div>
      <p>Printed ${new Intl.DateTimeFormat('en-GB').format(new Date())}</p>
    </header>
    <table>
      <colgroup><col style="width:5%"><col style="width:48%"><col style="width:12%"><col style="width:12%"><col style="width:23%"></colgroup>
      <thead><tr><th>No.</th><th>Product</th><th>Unit</th><th>QTY</th><th>Total Price</th></tr></thead>
      <tbody>${summary.length ? summary.map((product, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(product.name)}</td><td>${escapeHtml(product.unit)}</td><td>${product.quantity.toLocaleString('id-ID')}</td><td>${rupiah(product.totalPrice)}</td></tr>`).join('') : '<tr><td colspan="5">No products match the selected filters.</td></tr>'}</tbody>
    </table>
    ${summary.length ? `<table class="product-print-total"><colgroup><col style="width:5%"><col style="width:48%"><col style="width:12%"><col style="width:12%"><col style="width:23%"></colgroup><tbody><tr><th colspan="3">Total</th><td>${totalQuantity.toLocaleString('id-ID')}</td><td>${rupiah(totalPrice)}</td></tr></tbody></table>` : ''}`;
  const cleanup = () => document.body.classList.remove('printing-products');
  window.addEventListener('afterprint', cleanup, { once: true });
  document.body.classList.add('printing-products');
  window.print();
}

function printListTable({ title, filters, headers, rows, widths, rightAligned, totalLabelSpan, totalValues }) {
  const printRoot = $('#listPrintRoot');
  if (!printRoot) throw new Error('Print view is unavailable');
  const columns = ['No.', ...headers];
  const columnGroup = `<colgroup>${widths.map((width) => `<col style="width:${width}%">`).join('')}</colgroup>`;
  const cellClass = (index) => rightAligned.includes(index) ? ' class="print-number"' : '';
  const tableRows = rows.length
    ? rows.map((row, rowIndex) => `<tr><td${cellClass(0)}>${rowIndex + 1}</td>${row.map((value, index) => `<td${cellClass(index + 1)}>${escapeHtml(value)}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${columns.length}">No records match the selected filters.</td></tr>`;
  const totalRow = rows.length && totalValues
    ? `<table class="list-print-total">${columnGroup}<tbody><tr><th colspan="${totalLabelSpan}">Total</th>${totalValues.map((value, index) => `<td${cellClass(totalLabelSpan + index)}>${escapeHtml(value)}</td>`).join('')}</tr></tbody></table>`
    : '';
  printRoot.innerHTML = `
    <header class="product-print-heading">
      <div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(filters)}</p></div>
      <p>Printed ${new Intl.DateTimeFormat('en-GB').format(new Date())}</p>
    </header>
    <table class="list-print-table">
      ${columnGroup}
      <thead><tr>${columns.map((column, index) => `<th${cellClass(index)}>${escapeHtml(column)}</th>`).join('')}</tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
    ${totalRow}`;
  const cleanup = () => document.body.classList.remove('printing-list');
  window.addEventListener('afterprint', cleanup, { once: true });
  document.body.classList.add('printing-list');
  window.print();
}

function printFilterSummary(dateFrom, dateTo, storeName, search) {
  const dateRange = dateFrom || dateTo
    ? `${dateFrom ? formatDate(dateFrom) : 'Any date'} - ${dateTo ? formatDate(dateTo) : 'Any date'}`
    : 'All dates';
  return [`Date: ${dateRange}`, `Store: ${storeName}`, ...(search ? [`Search: ${search}`] : [])].join(' | ');
}

function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char])); }
function formatDate(value) { return new Intl.DateTimeFormat('en-GB').format(new Date(`${value}T00:00:00`)); }
function formatPaymentDate(value) { return value ? formatDate(String(value).slice(0, 10)) : '-'; }
function today() { return new Date().toISOString().slice(0, 10); }
function parseMoneyInput(value) { return Number(String(value).replace(/[^0-9]/g, '')) || 0; }

function requestPaymentDate() {
  const dialog = $('#paymentDateDialog');
  const form = $('#paymentDateForm');
  const input = $('#paymentDateInput');
  if (!dialog || !form || !input) throw new Error('Payment date dialog is unavailable');

  const localToday = new Date();
  localToday.setMinutes(localToday.getMinutes() - localToday.getTimezoneOffset());
  input.value = localToday.toISOString().slice(0, 10);
  dialog.returnValue = 'cancel';

  return new Promise((resolve) => {
    const onSubmit = (event) => {
      event.preventDefault();
      if (input.value) dialog.close('confirm');
    };
    const onClose = () => {
      form.removeEventListener('submit', onSubmit);
      resolve(dialog.returnValue === 'confirm' ? input.value : null);
    };
    form.addEventListener('submit', onSubmit);
    dialog.addEventListener('close', onClose, { once: true });
    dialog.showModal();
  });
}

$('#cancelPaymentDate')?.addEventListener('click', () => $('#paymentDateDialog').close('cancel'));

function renderInvoiceLines() {
  const stockByProduct = new Map(state.stock.map((product) => [product.product_id, product]));
  $('#invoiceItems').innerHTML = invoiceLines.map((line, index) => `
    <div class="invoice-line" data-index="${index}">
      <label class="quantity-with-unit"><input class="invoice-quantity" type="number" min="1" max="${line.maxQuantity || ''}" step="1" value="${line.quantity || ''}" placeholder="Qty" aria-label="Quantity"></label>
      <span class="invoice-unit">${escapeHtml(line.unit || 'PCK')}</span>
      <input class="invoice-product" list="invoiceProductOptions" value="${escapeHtml(line.productName)}" placeholder="Search product" aria-label="Product">
      <input class="invoice-description" type="text" value="${escapeHtml(line.description || '')}" placeholder="Optional" aria-label="Description">
      <input class="invoice-price" type="text" inputmode="numeric" value="${line.unitPrice || ''}" placeholder="50000" aria-label="Unit price">
      <strong class="invoice-line-total">${rupiah(line.quantity * line.unitPrice)}</strong>
      <button class="remove-line" type="button" data-index="${index}" title="Remove line" aria-label="Remove line">×</button>
    </div>`).join('');
  if (!$('#invoiceProductOptions')) {
    const dataList = document.createElement('datalist');
    dataList.id = 'invoiceProductOptions';
    document.body.appendChild(dataList);
  }
  $('#invoiceProductOptions').innerHTML = state.products.filter((product) => (stockByProduct.get(product.id)?.qty_on_hand || 0) > 0).map((product) => {
    const stock = stockByProduct.get(product.id);
    const quantity = stock?.qty_on_hand || 0;
    return `<option value="${escapeHtml(product.name)}" label="${quantity} ${escapeHtml(product.unit)} available"></option>`;
  }).join('');
  $('#invoiceTotal').textContent = rupiah(invoiceLines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
}

function saveInvoiceDraft() {
  if (!$('#invoiceForm')) return;
  const draft = {
    invoiceDate: $('#invoiceDate').value,
    customer: $('#invoiceCustomer').value,
    address: $('#invoiceAddress').value,
    receiver: $('#invoiceReceiver').value,
    notes: $('#invoiceNotes').value,
    doNumber: $('#invoiceDoNumber').value,
    lines: invoiceLines.map((line) => ({
      productId: line.productId,
      productName: line.productName,
      quantity: line.quantity,
      unit: line.unit,
      description: line.description,
      unitPrice: line.unitPrice,
    })),
  };
  localStorage.setItem(invoiceDraftKey, JSON.stringify(draft));
}

function restoreInvoiceDraft() {
  const rawDraft = localStorage.getItem(invoiceDraftKey);
  if (!rawDraft) return false;
  try {
    const draft = JSON.parse(rawDraft);
    if (!draft || !Array.isArray(draft.lines) || !draft.lines.length) return false;
    $('#invoiceDate').value = draft.invoiceDate || today();
    $('#invoiceCustomer').value = draft.customer || '';
    $('#invoiceAddress').value = draft.address || '';
    syncInvoiceAutocomplete('restore');
    $('#invoiceReceiver').value = draft.receiver || '';
    $('#invoiceNotes').value = draft.notes || '';
    $('#invoiceDoNumber').value = draft.doNumber || '';
    invoiceLines = draft.lines.map((line) => {
      const product = state.products.find((item) => item.id === line.productId)
        || state.products.find((item) => item.name.toLowerCase() === String(line.productName || '').toLowerCase());
      const stock = product && state.stock.find((item) => item.product_id === product.id);
      return {
        productId: product?.id || null,
        productName: product?.name || line.productName || '',
        quantity: Number(line.quantity) || 0,
        unit: product?.unit || line.unit || 'PCK',
        description: line.description || '',
        maxQuantity: Number(stock?.qty_on_hand || 0),
        unitPrice: Number(line.unitPrice) || 0,
      };
    });
    renderInvoiceLines();
    return true;
  } catch (error) {
    localStorage.removeItem(invoiceDraftKey);
    return false;
  }
}

function resetInvoice() {
  $('#invoiceForm').reset();
  $('#invoiceDate').value = today();
  renderInvoiceAutocompleteOptions();
  invoiceLines = [{ quantity: 0, productId: null, productName: '', unit: 'PCK', description: '', maxQuantity: 0, unitPrice: 0 }];
  $('#invoiceError').textContent = '';
  renderInvoiceLines();
}

function clearInvoiceDraft() {
  localStorage.removeItem(invoiceDraftKey);
  resetInvoice();
}

function addInvoiceLine(focusQuantity = false) {
  const activeInput = document.activeElement;
  if (activeInput.matches('.invoice-line input')) readInvoiceLine(activeInput);
  invoiceLines.push({ quantity: 0, productId: null, productName: '', unit: 'PCK', description: '', maxQuantity: 0, unitPrice: 0 });
  renderInvoiceLines();
  saveInvoiceDraft();
  if (focusQuantity) $('#invoiceItems .invoice-line:last-child .invoice-quantity')?.focus();
}

async function downloadInvoicePdf(invoiceId) {
  const response = await fetch(`/api/invoices/${invoiceId}/pdf`);
  if (!response.ok) throw new Error('Invoice created, but PDF could not be generated');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `invoice-${invoiceId}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function readInvoiceLine(element) {
  const row = element.closest('.invoice-line');
  const index = Number(row.dataset.index);
  const productInput = row.querySelector('.invoice-product');
  const selectedProduct = state.products.find((product) => product.name.toLowerCase() === productInput.value.trim().toLowerCase());
  const stock = selectedProduct && state.stock.find((item) => item.product_id === selectedProduct.id);
  const selectedStock = Number(stock?.qty_on_hand || 0);
  invoiceLines[index] = {
    productId: selectedProduct?.id || null,
    quantity: Number(row.querySelector('.invoice-quantity').value) || 0,
    productName: selectedProduct?.name || productInput.value,
    unit: selectedProduct?.unit || 'PCK',
    description: row.querySelector('.invoice-description').value.trim(),
    maxQuantity: selectedStock,
    unitPrice: parseMoneyInput(row.querySelector('.invoice-price').value),
  };
  row.querySelector('.invoice-unit').textContent = invoiceLines[index].unit;
  row.querySelector('.invoice-quantity').max = selectedStock || '';
  row.querySelector('.invoice-line-total').textContent = rupiah(invoiceLines[index].quantity * invoiceLines[index].unitPrice);
  $('#invoiceTotal').textContent = rupiah(invoiceLines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
}

function showPage(page) {
  document.querySelectorAll('[data-page-view]').forEach((view) => { view.hidden = view.dataset.pageView !== page; });
  document.querySelectorAll('.nav-item[data-page]').forEach((item) => item.classList.toggle('active', item.dataset.page === page));
  document.title = page === 'invoice' ? 'Makmur | Invoice' : 'Makmur | Product';
  if (page === 'invoice' && !invoiceLines.length) resetInvoice();
}

async function loadData() {
  [state.purchases, state.stores, state.products, state.stock] = await Promise.all([api('/api/purchases'), api('/api/stores'), api('/api/products'), api('/api/stock')]);
  renderStores(); renderInvoiceAutocompleteOptions(); renderRows();
  if ($('#invoiceItems') && !restoreInvoiceDraft()) renderInvoiceLines();
}

function openDialog() {
  editingPurchaseId = null;
  $('#dialogEyebrow').textContent = 'NEW STOCK LOT';
  $('#dialogTitle').textContent = 'Add Item';
  $('#saveItemButton').textContent = 'Save item';
  $('#addItemForm').reset();
  $('#itemDate').value = today();
  $('#itemUnit').value = 'PCK';
  $('#itemUnit').disabled = false;
  $('#itemUnitHint').hidden = true;
  $('#formError').textContent = '';
  $('#addItemDialog').showModal();
}
function closeDialog() { $('#addItemDialog').close(); }

function openEditDialog(purchase) {
  editingPurchaseId = purchase.id;
  $('#dialogEyebrow').textContent = 'EDIT STOCK LOT';
  $('#dialogTitle').textContent = 'Edit Item';
  $('#saveItemButton').textContent = 'Save changes';
  $('#itemStore').value = purchase.store_name;
  $('#itemProduct').value = purchase.product_name;
  $('#itemDate').value = purchase.purchase_date;
  $('#itemUnit').value = purchase.unit;
  $('#itemUnit').disabled = true;
  $('#itemUnitHint').hidden = false;
  $('#itemQuantity').value = purchase.quantity;
  $('#itemPrice').value = purchase.unit_price;
  $('#itemNote').value = purchase.note || '';
  $('#formError').textContent = '';
  $('#addItemDialog').showModal();
}

$('#addItemButton')?.addEventListener('click', openDialog);
$('#closeDialog')?.addEventListener('click', closeDialog);
$('#cancelDialog')?.addEventListener('click', closeDialog);
['searchInput', 'dateFromFilter', 'dateToFilter', 'storeFilter'].forEach((id) => $(`#${id}`)?.addEventListener('input', renderRows));
$('#printProductsButton')?.addEventListener('click', printProductsAsPdf);
$('#purchaseRows')?.addEventListener('click', async (event) => {
  const action = event.target.closest('.edit-purchase, .delete-purchase');
  if (!action) return;
  const purchase = state.purchases.find((row) => row.id === Number(action.dataset.id));
  if (!purchase) return;
  if (action.classList.contains('edit-purchase')) {
    openEditDialog(purchase);
    return;
  }
  if (!window.confirm(`Delete ${purchase.product_name} from ${purchase.store_name}?`)) return;
  try {
    await api(`/api/purchases/${purchase.id}`, { method: 'DELETE' });
    await loadData();
  } catch (error) {
    window.alert(error.message);
  }
});
$('#addItemForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  $('#formError').textContent = '';
  try {
    const payload = {
      storeName: $('#itemStore').value.trim(), productName: $('#itemProduct').value.trim(),
      unit: $('#itemUnit').value.trim(), purchaseDate: $('#itemDate').value,
      quantity: Number($('#itemQuantity').value),
      unitPrice: Number($('#itemPrice').value), note: $('#itemNote').value || null,
    };
    await api(editingPurchaseId ? `/api/purchases/${editingPurchaseId}` : '/api/purchases', {
      method: editingPurchaseId ? 'PATCH' : 'POST', body: JSON.stringify(payload),
    });
    event.target.reset(); closeDialog(); await loadData();
  } catch (error) { $('#formError').textContent = error.message; }
});

loadData().catch((error) => {
  if ($('#purchaseRows')) $('#purchaseRows').innerHTML = `<tr><td class="empty-state" colspan="8">${escapeHtml(error.message)}</td></tr>`;
});

$('#addInvoiceLine')?.addEventListener('click', () => addInvoiceLine());
$('#invoiceItems')?.addEventListener('input', (event) => { readInvoiceLine(event.target); saveInvoiceDraft(); });
$('#invoiceItems')?.addEventListener('change', (event) => { readInvoiceLine(event.target); saveInvoiceDraft(); });
$('#invoiceItems')?.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.target.matches('.invoice-line input')) return;
  event.preventDefault();
  addInvoiceLine(true);
});
$('#invoiceItems')?.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || !event.target.matches('.invoice-line input')) return;
  const input = event.target;
  const atBoundary = input.type === 'number'
    || (event.key === 'ArrowLeft'
      ? input.selectionStart === 0 && input.selectionEnd === 0
      : input.selectionStart === input.value.length && input.selectionEnd === input.value.length);
  if (!atBoundary) return;
  const inputs = [...$('#invoiceItems').querySelectorAll('.invoice-line input')];
  const targetIndex = inputs.indexOf(input) + (event.key === 'ArrowLeft' ? -1 : 1);
  if (targetIndex < 0 || targetIndex >= inputs.length) return;
  event.preventDefault();
  inputs[targetIndex].focus();
});
$('#invoiceItems')?.addEventListener('click', (event) => {
  if (!event.target.classList.contains('remove-line')) return;
  invoiceLines.splice(Number(event.target.dataset.index), 1);
  if (!invoiceLines.length) invoiceLines.push({ quantity: 0, productId: null, productName: '', unit: 'PCK', description: '', maxQuantity: 0, unitPrice: 0 });
  renderInvoiceLines();
  saveInvoiceDraft();
});
$('#resetInvoice')?.addEventListener('click', clearInvoiceDraft);
$('#invoiceCustomer')?.addEventListener('input', () => syncInvoiceAutocomplete('customer'));
$('#invoiceAddress')?.addEventListener('input', () => syncInvoiceAutocomplete('address'));
$('#invoiceForm')?.addEventListener('input', (event) => {
  if (!event.target.closest('#invoiceItems')) saveInvoiceDraft();
});
$('#invoiceForm')?.addEventListener('change', (event) => {
  if (!event.target.closest('#invoiceItems')) saveInvoiceDraft();
});
$('#invoiceForm')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.target.matches('textarea')) event.preventDefault();
});
$('#invoiceForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  $('#invoiceError').textContent = '';
  try {
    const customerName = $('#invoiceCustomer').value.trim();
    const customerAddress = $('#invoiceAddress').value.trim();
    const matchingCustomers = invoiceCustomers().filter((store) => store.name.toLowerCase() === customerName.toLowerCase()
      && String(store.address || '').trim().toLowerCase() === customerAddress.toLowerCase());
    const sameNameCustomers = invoiceCustomers().filter((store) => store.name.toLowerCase() === customerName.toLowerCase());
    if (!customerName) throw new Error('Enter a customer name');
    if (!customerAddress && sameNameCustomers.length > 1) throw new Error('Enter the customer address to distinguish customers with the same name');
    const payload = {
      invoiceDate: $('#invoiceDate').value,
      ...(matchingCustomers.length === 1
        ? { storeId: matchingCustomers[0].id }
        : { storeName: customerName, address: customerAddress || null }),
      receiverName: $('#invoiceReceiver').value.trim() || null,
      poNumber: $('#invoiceNotes').value.trim() || null,
      doNumber: $('#invoiceDoNumber').value.trim() || undefined,
      items: invoiceLines.map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
        description: line.description,
      })),
    };
    if (invoiceLines.some((line) => !line.productId || line.quantity < 1 || line.quantity > line.maxQuantity || line.unitPrice < 0)) {
      throw new Error('Choose a stocked product and enter a quantity within available stock');
    }
    const requested = new Map();
    for (const line of invoiceLines) requested.set(line.productId, (requested.get(line.productId) || 0) + line.quantity);
    for (const [productId, quantity] of requested) {
      const stock = state.stock.find((item) => item.product_id === productId);
      if (!stock || quantity > stock.qty_on_hand) throw new Error(`Stock available for ${stock?.product_name || 'product'}: ${stock?.qty_on_hand || 0} ${stock?.unit || ''}`);
    }
    const numberCheck = await api(`/api/invoices/validate-numbers?doNumber=${encodeURIComponent(payload.doNumber || '')}&poNumber=${encodeURIComponent(payload.poNumber || '')}`);
    if (numberCheck.duplicateDo) throw new Error('D/O number already exists');
    if (numberCheck.duplicatePo) throw new Error('PO customer number already exists');
    const invoice = await api('/api/invoices', { method: 'POST', body: JSON.stringify(payload) });
    await downloadInvoicePdf(invoice.id);
    window.alert(`Invoice ${invoice.do_number} created and downloaded as PDF`);
    clearInvoiceDraft();
    await loadData();
  } catch (error) { $('#invoiceError').textContent = error.message; }
});

if (document.querySelector('[data-page-view]')) {
  showPage(window.location.hash === '#invoice' ? 'invoice' : 'product');
} else if ($('#invoiceForm')) {
  resetInvoice();
}

async function loadTransactions() {
  if (!$('#transactionRows')) return;
  const history = new URLSearchParams(window.location.search).get('history') === '1';
  const detailId = new URLSearchParams(window.location.search).get('id');
  if (detailId) { $('#transactionListView').hidden = true; $('#transactionDetailView').hidden = false; await renderTransactionDetail(Number(detailId)); return; }
  const [invoices, stores] = await Promise.all([api(`/api/invoices?status=${history ? 'paid' : 'unpaid'}`), api('/api/stores')]);
  let visibleRows = [];
  $('#transactionTitle').textContent = history ? 'History' : 'Transaction Page';
  document.querySelectorAll('.transaction-tab').forEach((tab) => tab.classList.toggle('active', history === tab.href.includes('history=1')));
  $('#transactionRows').closest('table').querySelector('thead tr').innerHTML = `<th>From</th><th>Date</th>${history ? '<th>Paid Date</th>' : ''}<th>D/O</th><th>Cust</th><th>Total Price</th><th>Status</th><th aria-label="Actions"></th>`;
  $('#transactionStore').innerHTML = '<option value="">All stores</option>' + stores.map((store) => `<option value="${store.id}">${escapeHtml(store.name)}</option>`).join('');
  const render = () => {
    const storeId = $('#transactionStore').value;
    const query = $('#transactionSearch').value.toLowerCase().trim();
    const dateFrom = $('#transactionFromDate').value;
    const dateTo = $('#transactionToDate').value;
    visibleRows = invoices.filter((invoice) => {
      const dateMatch = (!dateFrom || invoice.invoice_date >= dateFrom)
        && (!dateTo || invoice.invoice_date <= dateTo);
      return dateMatch
        && (!storeId || String(invoice.store_id) === storeId)
        && (!query || `${invoice.store_name} ${invoice.do_number} ${invoice.po_number || ''}`.toLowerCase().includes(query));
    });
    $('#transactionRows').innerHTML = visibleRows.length ? visibleRows.map((invoice) => `<tr><td>${escapeHtml(invoice.store_name)}</td><td>${formatDate(invoice.invoice_date)}</td>${history ? `<td>${formatPaymentDate(invoice.last_paid_at)}</td>` : ''}<td>${escapeHtml(invoice.do_number)}</td><td>${escapeHtml(invoice.po_number || '-')}</td><td>${rupiah(invoice.total_amount)}</td><td><span class="transaction-status ${history ? 'paid' : 'unpaid'}">${history ? 'PAID' : invoice.status}</span></td><td><div class="transaction-actions"><button class="transaction-action download-pdf" type="button" data-id="${invoice.id}" title="Download PDF" aria-label="Download PDF">⤓</button><a class="transaction-action" title="Open detail" href="/transaction.html?id=${invoice.id}">◉</a></div></td></tr>`).join('') : `<tr><td class="empty-state" colspan="${history ? 8 : 7}">No transactions found.</td></tr>`;
  };
  render();
  ['transactionSearch', 'transactionFromDate', 'transactionToDate'].forEach((id) => $(`#${id}`)?.addEventListener('input', render));
  $('#transactionStore')?.addEventListener('change', render);
  $('#printTransactionsButton')?.addEventListener('click', () => {
    const totalPrice = visibleRows.reduce((sum, invoice) => sum + Number(invoice.total_amount || 0), 0);
    printListTable({
      title: history ? 'Transaction History' : 'Transaction Summary',
      filters: printFilterSummary(
        $('#transactionFromDate').value,
        $('#transactionToDate').value,
        $('#transactionStore').selectedOptions[0]?.textContent || 'All stores',
        $('#transactionSearch').value.trim(),
      ),
      headers: ['From', 'Date', ...(history ? ['Paid Date'] : []), 'D/O', 'Cust', 'Total Price', 'Status'],
      rows: visibleRows.map((invoice) => [
        invoice.store_name,
        formatDate(invoice.invoice_date),
        ...(history ? [formatPaymentDate(invoice.last_paid_at)] : []),
        invoice.do_number,
        invoice.po_number || '-',
        rupiah(invoice.total_amount),
        history ? 'PAID' : invoice.status.toUpperCase(),
      ]),
      widths: history ? [4, 13, 9, 10, 11, 17, 22, 14] : [5, 16, 12, 13, 19, 21, 14],
      rightAligned: [history ? 6 : 5],
      totalLabelSpan: history ? 6 : 5,
      totalValues: [rupiah(totalPrice), ''],
    });
  });
}

async function renderTransactionDetail(invoiceId) {
  const invoice = await api(`/api/invoices/${invoiceId}`);
  const renderPrintPage = (items, total) => {
    const formatAmount = (value) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value || 0);
    const priceWidth = Math.max(...items.map((item) => formatAmount(item.sell_price).length), 1);
    const totalWidth = Math.max(...items.map((item) => formatAmount(item.line_total).length), 1);
    return `<div class="transaction-print-page">
      <div class="detail-head"><div class="detail-brand"><div class="company-logo">M</div><div><h2>REZEKI MAKMUR</h2><p>Plastics and Other Resto Supplies</p></div></div><div class="detail-do"><strong>D/O NO.</strong><span>${escapeHtml(invoice.do_number)}</span></div><div class="detail-meta"><div><strong>TGL.</strong>${formatDate(invoice.invoice_date)}</div><div><strong>D/O NO.</strong>${escapeHtml(invoice.do_number)}</div><div><strong>Kepada</strong>${escapeHtml(invoice.store_name)}</div><div><strong>Alamat</strong>${escapeHtml(invoice.store_address || '-')}</div></div></div>
      <table class="detail-items"><thead><tr><th>QTY</th><th>Unit</th><th>Item</th><th>DESC</th><th>Price</th><th>Total Price</th></tr></thead><tbody>${items.map((item) => `<tr><td>${item.quantity}</td><td>${escapeHtml(item.unit)}</td><td>${escapeHtml(item.product_name)}</td><td>${escapeHtml(item.description || '')}</td><td>${printRupiah(item.sell_price, priceWidth)}</td><td>${printRupiah(item.line_total, totalWidth)}</td></tr>`).join('')}</tbody></table>
      <div class="detail-bottom"><div class="detail-po"><strong>PO CUST.</strong><span>${escapeHtml(invoice.po_number || '-')}</span></div><div class="detail-total"><span>Total Rp.</span><strong>${rupiah(total)}</strong></div></div>
      <div class="detail-footer"><div><span>Yang menerima.</span><div class="detail-signature">${escapeHtml(invoice.receiver_name || '')}</div></div><div><span>Hormat kami.</span><div class="detail-signature"></div></div></div>
    </div>`;
  };
  const printPages = [];
  for (let index = 0; index < invoice.items.length; index += 12) {
    const items = invoice.items.slice(index, index + 12);
    const total = index === 0 && invoice.items.length > 12
      ? items.reduce((sum, item) => sum + Number(item.line_total || 0), 0)
      : invoice.total_amount;
    printPages.push(renderPrintPage(items, total));
  }
  const hasMultiplePages = printPages.length > 1;
  $('#transactionDetail').classList.toggle('multi-page-source', hasMultiplePages);
  const formatAmount = (value) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value || 0);
  const priceWidth = Math.max(...invoice.items.map((item) => formatAmount(item.sell_price).length), 1);
  const totalWidth = Math.max(...invoice.items.map((item) => formatAmount(item.line_total).length), 1);
  $('#transactionDetail').innerHTML = `<div class="detail-head"><div class="detail-brand"><div class="company-logo">M</div><div><h2>REZEKI MAKMUR</h2><p>Plastics and Other Resto Supplies</p></div></div><div class="detail-do"><strong>D/O NO.</strong><span>${escapeHtml(invoice.do_number)}</span></div><div class="detail-meta"><div><strong>TGL.</strong>${formatDate(invoice.invoice_date)}</div><div><strong>D/O NO.</strong>${escapeHtml(invoice.do_number)}</div><div><strong>Kepada</strong>${escapeHtml(invoice.store_name)}</div><div><strong>Alamat</strong>${escapeHtml(invoice.store_address || '-')}</div></div></div><table class="detail-items"><thead><tr><th>QTY</th><th>Unit</th><th>Item</th><th>DESC</th><th>Price</th><th>Total Price</th></tr></thead><tbody>${invoice.items.map((item) => `<tr><td>${item.quantity}</td><td>${escapeHtml(item.unit)}</td><td>${escapeHtml(item.product_name)}</td><td>${escapeHtml(item.description || '')}</td><td>${printRupiah(item.sell_price, priceWidth)}</td><td>${printRupiah(item.line_total, totalWidth)}</td></tr>`).join('')}</tbody></table><div class="detail-bottom"><div class="detail-po"><strong>PO CUST.</strong><span>${escapeHtml(invoice.po_number || '-')}</span></div><div class="detail-total"><span>Total Rp.</span><strong>${rupiah(invoice.total_amount)}</strong></div></div><p id="detailError" class="detail-error"></p><div class="detail-footer"><div><span>Yang menerima.</span><div class="detail-signature">${escapeHtml(invoice.receiver_name || '')}</div></div><button id="markPaidButton" class="paid-button" type="button">PAID</button><div><span>Hormat kami.</span><div class="detail-signature"></div></div></div>`;
  $('#transactionDetail').insertAdjacentHTML('beforebegin', `<div id="transactionPrintPages" class="${hasMultiplePages ? 'has-multiple-pages' : ''}">${printPages.join('')}</div>`);
  $('#transactionDetail').insertAdjacentHTML('beforeend', '<div class="detail-actions"><button id="wrongInputButton" class="secondary-button" type="button">Wrong input</button><button id="deleteInvoiceButton" class="danger-button" type="button">Delete</button></div>');
  $('#markPaidButton').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const paymentDate = await requestPaymentDate();
      if (!paymentDate) return;
      await api(`/api/invoices/${invoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: invoice.balance, method: 'cash', paymentDate }),
      });
      window.location.href = '/transaction.html?history=1';
    } catch (error) { $('#detailError').textContent = error.message; }
    finally { button.disabled = false; }
  });
  const removeInvoice = async (message, destination) => { if (!window.confirm(message)) return; try { await api(`/api/invoices/${invoice.id}`, { method: 'DELETE' }); window.location.href = destination; } catch (error) { $('#detailError').textContent = error.message; } };
  $('#wrongInputButton').addEventListener('click', () => removeInvoice('This invoice is wrong input. Delete it and return stock?', '/invoice.html'));
  $('#deleteInvoiceButton').addEventListener('click', () => removeInvoice('Delete this invoice permanently?', '/transaction.html'));
  $('#printTransaction').addEventListener('click', () => window.print());
  $('#downloadTransactionPdf')?.addEventListener('click', () => downloadInvoicePdf(invoice.id).catch((error) => window.alert(error.message)));
}

loadTransactions().catch((error) => {
  if ($('#transactionRows')) {
    const columnCount = $('#transactionRows').closest('table').querySelector('thead tr').cells.length;
    $('#transactionRows').innerHTML = `<tr><td class="empty-state" colspan="${columnCount}">${escapeHtml(error.message)}</td></tr>`;
  }
  if ($('#transactionDetail')) $('#transactionDetail').innerHTML = `<p class="detail-error">${escapeHtml(error.message)}</p>`;
});

document.addEventListener('click', (event) => {
  const downloadButton = event.target.closest('.download-pdf');
  if (!downloadButton) return;
  downloadInvoicePdf(Number(downloadButton.dataset.id)).catch((error) => window.alert(error.message));
});

async function loadPayments() {
  if (!$('#paymentRows')) return;
  const history = new URLSearchParams(window.location.search).get('history') === '1';
  const purchases = await api(`/api/purchases?status=${history ? 'paid' : 'unpaid'}`);
  let visibleRows = [];
  $('#paymentTitle').textContent = history ? 'History' : 'Payment Page';
  document.querySelectorAll('.payment-tab').forEach((tab) => {
    tab.classList.toggle('active', history === tab.href.includes('history=1'));
  });
  $('#paymentRows').closest('table').querySelector('thead tr').innerHTML = `<th>From</th><th>Date</th>${history ? '<th>Paid Date</th>' : ''}<th>Name</th><th>QTY</th><th>Price</th><th>Total Price</th>${history ? '' : '<th>Balance</th>'}<th>Status</th><th aria-label="Actions"></th>`;
  const stores = [...new Map(purchases.map((purchase) => [purchase.store_id, purchase.store_name])).entries()];
  $('#paymentStore').innerHTML = '<option value="">All stores</option>' + stores.map(([id, name]) => `<option value="${id}">${escapeHtml(name)}</option>`).join('');
  const render = () => {
    const search = $('#paymentSearch').value.toLowerCase().trim();
    const storeId = $('#paymentStore').value;
    const dateFrom = $('#paymentFromDate').value;
    const dateTo = $('#paymentToDate').value;
    visibleRows = purchases.filter((purchase) => {
      const dateMatch = (!dateFrom || purchase.purchase_date >= dateFrom)
        && (!dateTo || purchase.purchase_date <= dateTo);
      return dateMatch
        && (!storeId || String(purchase.store_id) === storeId)
        && (!search || `${purchase.store_name} ${purchase.product_name}`.toLowerCase().includes(search));
    });
    $('#paymentRows').innerHTML = visibleRows.length ? visibleRows.map((purchase) => `<tr><td>${escapeHtml(purchase.store_name)}</td><td>${formatDate(purchase.purchase_date)}</td>${history ? `<td>${formatPaymentDate(purchase.last_paid_at)}</td>` : ''}<td>${escapeHtml(purchase.product_name)}</td><td>${purchase.quantity} ${escapeHtml(purchase.unit)}</td><td>${rupiah(purchase.unit_price)}</td><td>${rupiah(purchase.total_amount)}</td>${history ? '' : `<td>${rupiah(purchase.balance)}</td>`}<td><span class="payment-status ${purchase.status}">${purchase.status}</span></td><td>${history ? '' : `<button class="pay-button" type="button" data-id="${purchase.id}" data-balance="${purchase.balance}">Pay</button>`}</td></tr>`).join('') : '<tr><td class="payment-empty" colspan="9">No payments found.</td></tr>';
  };
  render();
  ['paymentSearch', 'paymentFromDate', 'paymentToDate'].forEach((id) => $(`#${id}`).addEventListener('input', render));
  $('#paymentStore').addEventListener('change', render);
  $('#printPaymentsButton')?.addEventListener('click', () => {
    const totalPrice = visibleRows.reduce((sum, purchase) => sum + Number(purchase.total_amount || 0), 0);
    printListTable({
      title: history ? 'Payment History' : 'Payment Summary',
      filters: printFilterSummary(
        $('#paymentFromDate').value,
        $('#paymentToDate').value,
        $('#paymentStore').selectedOptions[0]?.textContent || 'All stores',
        $('#paymentSearch').value.trim(),
      ),
      headers: ['From', 'Date', ...(history ? ['Paid Date'] : []), 'Name', 'QTY', 'Unit', 'Price', 'Total Price', 'Status'],
      rows: visibleRows.map((purchase) => [
        purchase.store_name,
        formatDate(purchase.purchase_date),
        ...(history ? [formatPaymentDate(purchase.last_paid_at)] : []),
        purchase.product_name,
        Number(purchase.quantity).toLocaleString('id-ID'),
        purchase.unit,
        rupiah(purchase.unit_price),
        rupiah(purchase.total_amount),
        history ? 'PAID' : purchase.status.toUpperCase(),
      ]),
      widths: history ? [5, 11, 9, 10, 17, 9, 8, 10, 13, 8] : [5, 14, 10, 20, 10, 8, 11, 14, 8],
      rightAligned: history ? [5, 7, 8] : [4, 6, 7],
      totalLabelSpan: history ? 8 : 7,
      totalValues: [rupiah(totalPrice), ''],
    });
  });
  $('#paymentRows').addEventListener('click', async (event) => {
    const button = event.target.closest('.pay-button');
    if (!button) return;
    button.disabled = true;
    try {
      const paymentDate = await requestPaymentDate();
      if (!paymentDate) return;
      await api(`/api/purchases/${button.dataset.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(button.dataset.balance), method: 'cash', paymentDate }),
      });
      window.location.href = '/payment.html?history=1';
    } catch (error) { window.alert(error.message); }
    finally { button.disabled = false; }
  });
}

loadPayments().catch((error) => {
  if ($('#paymentRows')) {
    const columnCount = $('#paymentRows').closest('table').querySelector('thead tr').cells.length;
    $('#paymentRows').innerHTML = `<tr><td class="payment-empty" colspan="${columnCount}">${escapeHtml(error.message)}</td></tr>`;
  }
});

const incomeState = { board: null, expenses: [], categories: [] };
const outcomeState = { expenses: [], categories: [] };
const incomeMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const incomeColors = { sales: '#2f9b6a', cogs: '#e0a58f', expenses: '#6f7c93' };
const compactMoney = (value) => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value || 0);
const monthTitle = (period) => `${incomeMonths[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}`;

function renderBarChart(container, points, { signed = false, labelEvery = 1, empty = 'No data yet.' } = {}) {
  if (!container) return;
  if (!points.length) { container.innerHTML = `<p class="chart-empty">${escapeHtml(empty)}</p>`; return; }
  const width = 320;
  const height = 190;
  const pad = { top: 20, right: 6, bottom: 20, left: 6 };
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const totals = points.map((point) => (signed
    ? Math.abs(point.value)
    : point.segments.reduce((sum, segment) => sum + segment.value, 0)));
  const max = Math.max(0, ...totals);
  const range = max || 1;
  const scale = (value) => pad.top + (max - value) / range * innerHeight;
  const slot = innerWidth / points.length;
  const barWidth = Math.max(3, Math.min(26, slot * 0.58));
  const guides = [...new Set([max, max / 2, 0])];
  const grid = guides.map((value) => {
    const duplicateValue = points.some((point) => (signed ? Math.abs(point.value) : point.value) === value);
    return `<line class="${value === 0 ? 'chart-axis' : 'chart-grid'}" x1="${pad.left}" y1="${scale(value).toFixed(1)}" x2="${width - pad.right}" y2="${scale(value).toFixed(1)}"></line>`
      + (duplicateValue ? '' : `<text class="chart-label" x="${pad.left}" y="${(scale(value) - 3).toFixed(1)}">${compactMoney(value)}</text>`);
  }).join('');
  const bars = points.map((point, index) => {
    const x = pad.left + slot * index + (slot - barWidth) / 2;
    const valueY = scale(totals[index]) - 5;
    let cursor = 0;
    const segments = point.segments.map((segment) => {
      if (segment.value === 0 || (!signed && segment.value < 0)) return '';
      const segmentValue = signed ? Math.abs(segment.value) : segment.value;
      const from = scale(signed ? 0 : cursor);
      const to = scale(signed ? segmentValue : cursor + segmentValue);
      if (!signed) cursor += segment.value;
      const segmentTitle = `${point.title || point.label} - ${segment.label}: ${rupiah(segment.value)}`;
      const segmentValueLabel = `<text class="chart-value" x="${(x + barWidth / 2).toFixed(1)}" y="${valueY.toFixed(1)}" text-anchor="middle">${compactMoney(segment.value)}</text>`;
      return `<g class="chart-segment" tabindex="0" aria-label="${escapeHtml(segmentTitle)}"><title>${escapeHtml(segmentTitle)}</title><rect x="${x.toFixed(1)}" y="${Math.min(from, to).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(1, Math.abs(to - from)).toFixed(1)}" rx="2" fill="${segment.color}"></rect>${segmentValueLabel}</g>`;
    }).join('');
    const label = index % labelEvery === 0 || index === points.length - 1
      ? `<text class="chart-label" x="${(x + barWidth / 2).toFixed(1)}" y="${height - 6}" text-anchor="middle">${escapeHtml(point.label)}</text>` : '';
    return `<g>${segments}${label}</g>`;
  }).join('');
  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(empty)}">${grid}${bars}</svg>`;
}

const emptyRow = () => ({ sales: 0, cogs: 0, operating_expenses: 0 });
const sumRows = (rows) => rows.reduce((total, row) => ({
  sales: total.sales + row.sales,
  cogs: total.cogs + row.cogs,
  operating_expenses: total.operating_expenses + row.operating_expenses,
}), emptyRow());
const rowWithTotals = (row) => ({
  ...row,
  gross_profit: row.sales - row.cogs,
  net_profit: row.sales - row.cogs - row.operating_expenses,
});
const profitPoints = (items, metric, label) => items.map((item) => ({
  label: item.label, title: item.period, value: item.row[metric],
  segments: [{ label, value: item.row[metric], color: item.row[metric] < 0 ? '#b34f45' : '#2f9b6a' }],
}));

function renderIncomePage() {
  if (!$('#incomeChart') || !incomeState.board) return;
  const { year, month, monthly, daily } = incomeState.board;
  const byPeriod = (rows, period) => rowWithTotals(rows.find((row) => row.period === period) || emptyRow());
  const yearRows = incomeMonths.map((name, index) => {
    const period = `${year}-${String(index + 1).padStart(2, '0')}`;
    return { period, label: name, row: byPeriod(monthly, period) };
  });
  const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
  const dayRows = Array.from({ length: daysInMonth }, (_, index) => {
    const period = `${year}-${month}-${String(index + 1).padStart(2, '0')}`;
    return { period, label: String(index + 1), row: byPeriod(daily, period) };
  });
  const monthTotal = rowWithTotals(sumRows(dayRows.map((day) => day.row)));

  $('#incomeKpi').textContent = rupiah(monthTotal.sales);
  $('#cogsKpi').textContent = rupiah(monthTotal.cogs);
  $('#grossProfitKpi').textContent = rupiah(monthTotal.gross_profit);
  $('#outcomeKpi').textContent = rupiah(monthTotal.operating_expenses);
  const profitKpi = $('#netKpi');
  profitKpi.textContent = rupiah(monthTotal.net_profit);
  profitKpi.className = monthTotal.net_profit < 0 ? 'negative' : 'positive';
  $('#grossProfitKpi').className = monthTotal.gross_profit < 0 ? 'negative' : 'positive';
  $('#monthProfitCaption').textContent = `${monthTitle(`${year}-${month}`)} - ${rupiah(monthTotal.gross_profit)}`;
  $('#yearProfitCaption').textContent = `${year} - ${rupiah(yearRows.reduce((sum, item) => sum + item.row.net_profit, 0))}`;

  renderBarChart($('#monthProfitChart'), profitPoints(dayRows, 'gross_profit', 'Gross profit'), { signed: true, labelEvery: 5, empty: 'No gross profit recorded in this month yet.' });
  renderBarChart($('#yearProfitChart'), profitPoints(yearRows, 'net_profit', 'Net profit'), { signed: true, empty: 'No net profit recorded in this year yet.' });
  renderBarChart($('#incomeChart'), yearRows.map((item) => ({
    label: item.label, title: item.period, value: item.row.sales,
    segments: [{ label: 'Sales', value: item.row.sales, color: incomeColors.sales }],
  })), { labelEvery: 1, empty: 'No sales recorded in this year yet.' });
  renderBarChart($('#cogsChart'), yearRows.map((item) => ({
    label: item.label, title: item.period, value: item.row.cogs,
    segments: [{ label: 'Cost of goods sold', value: item.row.cogs, color: incomeColors.cogs }],
  })), { labelEvery: 1, empty: 'No inventory cost used this year yet.' });
  renderBarChart($('#outcomeChart'), yearRows.map((item) => ({
    label: item.label, title: item.period, value: item.row.operating_expenses,
    segments: [{ label: 'Operating expenses', value: item.row.operating_expenses, color: incomeColors.expenses }],
  })), { labelEvery: 1, empty: 'No operational expenses recorded in this year yet.' });
  renderOthers(year, month);
}

function renderOthers(year, month) {
  const prefix = `${year}-${month}`;
  const rows = incomeState.expenses.filter((expense) => String(expense.expense_date).startsWith(prefix));
  $('#othersList').innerHTML = rows.length ? rows.map((expense) => `
    <li><time>${formatDate(expense.expense_date)}</time><span>${escapeHtml(expense.description)}</span>
      <strong>${rupiah(expense.amount)}</strong>
      <button class="others-remove" type="button" data-id="${expense.id}" title="Delete cost" aria-label="Delete cost">&times;</button></li>`).join('')
    : '<li class="others-empty">No Others cost in this month.</li>';
}

async function loadIncomePage() {
  if (!$('#incomeChart')) return;
  const now = new Date();
  incomeState.board = await api(`/api/reports/profit-board?year=${now.getFullYear()}&month=${String(now.getMonth() + 1).padStart(2, '0')}`);
  [incomeState.expenses, incomeState.categories] = await Promise.all([api('/api/expenses'), api('/api/expense-categories')]);
  const years = [...new Set([String(now.getFullYear()), ...incomeState.board.monthly.map((row) => row.period.slice(0, 4))])].sort().reverse();
  $('#incomeYear').innerHTML = years.map((year) => `<option value="${year}">${year}</option>`).join('');
  $('#incomeYear').value = incomeState.board.year;
  $('#incomeMonth').innerHTML = incomeMonths.map((name, index) => `<option value="${String(index + 1).padStart(2, '0')}">${name}</option>`).join('');
  $('#incomeMonth').value = incomeState.board.month;
  $('#othersDate').value = today();
  $('#othersCategory').innerHTML = incomeState.categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join('');
  renderIncomePage();
}

const reloadIncomePage = async () => {
  const year = $('#incomeYear').value;
  const month = $('#incomeMonth').value;
  incomeState.board = await api(`/api/reports/profit-board?year=${year}&month=${month}`);
  incomeState.expenses = await api('/api/expenses');
  renderIncomePage();
};

$('#incomeYear')?.addEventListener('change', () => { reloadIncomePage().catch((error) => window.alert(error.message)); });
$('#incomeMonth')?.addEventListener('change', () => { reloadIncomePage().catch((error) => window.alert(error.message)); });
$('#addOthersButton')?.addEventListener('click', () => {
  $('#othersForm').reset();
  $('#othersError').textContent = '';
  $('#othersDate').value = `${$('#incomeYear').value}-${$('#incomeMonth').value}-01`;
  $('#othersCategory').innerHTML = incomeState.categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join('');
  $('#othersDialog').showModal();
});
$('#closeOthersDialog')?.addEventListener('click', () => $('#othersDialog').close());
$('#cancelOthersDialog')?.addEventListener('click', () => $('#othersDialog').close());
$('#othersForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  $('#othersError').textContent = '';
  try {
    await api('/api/expenses', {
      method: 'POST',
      body: JSON.stringify({
        expenseDate: $('#othersDate').value, categoryId: Number($('#othersCategory').value),
        description: $('#othersDescription').value.trim(), amount: parseMoneyInput($('#othersAmount').value),
        note: $('#othersNote').value.trim() || null,
      }),
    });
    $('#othersDialog').close();
    await reloadIncomePage();
  } catch (error) { $('#othersError').textContent = error.message; }
});
$('#othersList')?.addEventListener('click', async (event) => {
  const button = event.target.closest('.others-remove');
  if (!button || !window.confirm('Delete this operational cost?')) return;
  try {
    await api(`/api/expenses/${button.dataset.id}`, { method: 'DELETE' });
    await reloadIncomePage();
  } catch (error) { window.alert(error.message); }
});

loadIncomePage().catch((error) => { if ($('#incomeChart')) $('#incomeChart').innerHTML = `<p class="chart-empty">${escapeHtml(error.message)}</p>`; });

function getVisibleOutcomeExpenses() {
  const search = $('#outcomeSearch').value.trim().toLowerCase();
  const fromDate = $('#outcomeFromDate').value;
  const toDate = $('#outcomeToDate').value;
  const categoryId = $('#outcomeCategoryFilter').value;
  return outcomeState.expenses.filter((expense) => {
    const textMatch = !search || `${expense.category_name} ${expense.description} ${expense.note || ''}`.toLowerCase().includes(search);
    const dateMatch = (!fromDate || expense.expense_date >= fromDate) && (!toDate || expense.expense_date <= toDate);
    return textMatch && dateMatch && (!categoryId || String(expense.category_id) === categoryId);
  });
}

function renderOutcomePage() {
  if (!$('#outcomeRows')) return;
  const categories = [...outcomeState.categories].sort((a, b) => a.name.localeCompare(b.name));
  const selectedCategory = $('#outcomeCategoryFilter').value;
  $('#outcomeCategoryFilter').innerHTML = '<option value="">All categories</option>' + categories
    .map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join('');
  $('#outcomeCategoryFilter').value = selectedCategory;
  $('#outcomeCategoryOptions').innerHTML = categories
    .map((category) => `<option value="${escapeHtml(category.name)}"></option>`).join('');
  const expenses = getVisibleOutcomeExpenses();
  $('#outcomeCount').textContent = expenses.length.toLocaleString('id-ID');
  $('#outcomeTotal').textContent = rupiah(expenses.reduce((total, expense) => total + Number(expense.amount), 0));
  $('#outcomeRows').innerHTML = expenses.length ? expenses.map((expense) => `
    <tr>
      <td>${formatDate(expense.expense_date)}</td>
      <td>${escapeHtml(expense.category_name)}</td>
      <td class="outcome-description">${escapeHtml(expense.description)}</td>
      <td class="outcome-note">${escapeHtml(expense.note || '-')}</td>
      <td class="outcome-amount">${rupiah(expense.amount)}</td>
      <td><button class="action-button delete-outcome" type="button" data-id="${expense.id}" title="Delete cost" aria-label="Delete operational cost">&times;</button></td>
    </tr>`).join('') : '<tr><td class="empty-state" colspan="6">No operational costs match the selected filters.</td></tr>';
}

function printOutcomeSummary() {
  const expenses = getVisibleOutcomeExpenses();
  const groupedExpenses = new Map();
  expenses.forEach((expense) => {
    const name = String(expense.description || '').trim().replace(/\s+/g, ' ');
    const key = name.toLocaleLowerCase();
    const grouped = groupedExpenses.get(key) || { name, categories: new Set(), count: 0, amount: 0 };
    grouped.categories.add(expense.category_name);
    grouped.count += 1;
    grouped.amount += Number(expense.amount) || 0;
    groupedExpenses.set(key, grouped);
  });
  const rows = [...groupedExpenses.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((expense) => [[...expense.categories].join(', '), expense.name, expense.count.toLocaleString('id-ID'), rupiah(expense.amount)]);
  const dateFrom = $('#outcomeFromDate').value;
  const dateTo = $('#outcomeToDate').value;
  const dateRange = dateFrom || dateTo
    ? `${dateFrom ? formatDate(dateFrom) : 'Any date'} - ${dateTo ? formatDate(dateTo) : 'Any date'}`
    : 'All dates';
  const category = $('#outcomeCategoryFilter').selectedOptions[0]?.textContent || 'All categories';
  const search = $('#outcomeSearch').value.trim();
  const filters = [`Date: ${dateRange}`, `Category: ${category}`, ...(search ? [`Search: ${search}`] : [])].join(' | ');
  const totalEntries = expenses.length;
  const totalAmount = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  printListTable({
    title: 'Operational Cost Summary',
    filters,
    headers: ['Category', 'Expense name', 'Entries', 'Total amount'],
    rows,
    widths: [6, 18, 38, 12, 26],
    rightAligned: [0, 3, 4],
    totalLabelSpan: 3,
    totalValues: [totalEntries.toLocaleString('id-ID'), rupiah(totalAmount)],
  });
}

async function loadOutcomePage() {
  if (!$('#outcomeRows')) return;
  [outcomeState.expenses, outcomeState.categories] = await Promise.all([
    api('/api/expenses'),
    api('/api/expense-categories'),
  ]);
  renderOutcomePage();
}

$('#outcomeSearch')?.addEventListener('input', renderOutcomePage);
$('#outcomeFromDate')?.addEventListener('change', renderOutcomePage);
$('#outcomeToDate')?.addEventListener('change', renderOutcomePage);
$('#outcomeCategoryFilter')?.addEventListener('change', renderOutcomePage);
$('#printOutcomeButton')?.addEventListener('click', printOutcomeSummary);
$('#addOutcomeButton')?.addEventListener('click', () => {
  $('#outcomeForm').reset();
  $('#outcomeDate').value = today();
  $('#outcomeCategory').value = outcomeState.categories[0]?.name || 'Others';
  $('#outcomeError').textContent = '';
  $('#outcomeDialog').showModal();
});
$('#closeOutcomeDialog')?.addEventListener('click', () => $('#outcomeDialog').close());
$('#cancelOutcomeDialog')?.addEventListener('click', () => $('#outcomeDialog').close());
$('#outcomeForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  $('#outcomeError').textContent = '';
  try {
    await api('/api/expenses', {
      method: 'POST',
      body: JSON.stringify({
        expenseDate: $('#outcomeDate').value,
        categoryName: $('#outcomeCategory').value.trim(),
        description: $('#outcomeDescription').value.trim(),
        amount: parseMoneyInput($('#outcomeAmount').value),
        note: $('#outcomeNote').value.trim() || null,
      }),
    });
    $('#outcomeDialog').close();
    await loadOutcomePage();
  } catch (error) {
    $('#outcomeError').textContent = error.message;
  }
});
$('#outcomeRows')?.addEventListener('click', async (event) => {
  const button = event.target.closest('.delete-outcome');
  if (!button || !window.confirm('Delete this operational cost?')) return;
  try {
    await api(`/api/expenses/${button.dataset.id}`, { method: 'DELETE' });
    await loadOutcomePage();
  } catch (error) {
    window.alert(error.message);
  }
});
loadOutcomePage().catch((error) => {
  if ($('#outcomeRows')) $('#outcomeRows').innerHTML = `<tr><td class="outcome-error-row" colspan="6">${escapeHtml(error.message)}</td></tr>`;
});
