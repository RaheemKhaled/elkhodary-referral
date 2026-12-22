// بيانات تجريبية: نسخة وهمية من شيت المركز + عرض ومكافآت وعضو واحد
const fs = require('fs');
const path = require('path');

function seed(dataDir) {
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });
  const cust = [['كود العميل', 'اسم العميل', 'رقم التليفون', 'ملاحظات', 'تاريخ التسجيل', 'آخر تحديث']];
  const maint = [['كود الفاتورة', 'كود العميل', 'اسم العميل', 'رقم التليفون', 'السيارة', 'نمرة اللوحة', 'التاريخ', 'المشكلة', 'التشخيص', 'إجمالي الفاتورة', 'نقدي', 'فودافون', 'إنستا باي', 'المدفوع', 'المتبقي', 'حالة الدفع', 'العمالة', 'الخدمات', 'قطع الغيار', 'الخصم', 'بيانات الفاتورة (JSON)', 'تاريخ المتابعة', 'رأي العميل']];
  const people = [['CUST-1', 'أحمد محمود', '01001234821'], ['CUST-2', 'سامح عادل', '01120000937'], ['CUST-3', 'كريم سعيد', '01234567890']];
  people.forEach(([id, n, p]) => {
    cust.push([id, n, p, '', '2026-10-01T10:00:00.000Z', '']);
    const inv = { id: 'INV-' + id, customerId: id, customerName: n, customerPhone: p, date: '2026-10-01T10:00:00.000Z', netTotal: 650 };
    maint.push([inv.id, id, n, p, 'تويوتا كورولا', 'أ ب ج 123', inv.date, '', '', 650, 650, 0, 0, 650, 0, 'paid', '', '', '', 0, JSON.stringify(inv), '', '']);
  });
  fs.writeFileSync(path.join(dataDir, 'center.json'), JSON.stringify({ Customers: cust, Maintenance: maint }));
}

// يضيف فاتورة جديدة في "شيت المركز" الوهمي (كأن الصاحب جه المركز)
function addCenterInvoice(dataDir, { phone, name, total, date }) {
  const f = path.join(dataDir, 'center.json');
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const id = 'CUST-' + phone.slice(-4);
  if (!d.Customers.some(r => r[2] === phone)) d.Customers.push([id, name, phone, '', date, '']);
  const inv = { id: 'INV-' + Date.now(), customerId: id, customerName: name, customerPhone: phone, date, netTotal: total };
  d.Maintenance.push([inv.id, id, name, phone, '', '', date, '', '', total, total, 0, 0, total, 0, 'paid', '', '', '', 0, JSON.stringify(inv), '', '']);
  fs.writeFileSync(f, JSON.stringify(d));
  return inv.id;
}

module.exports = { seed, addCenterInvoice };
