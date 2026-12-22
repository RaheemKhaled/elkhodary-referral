// أدوات مشتركة بين الصفحات
(function () {
  const API = () => (window.REFERRAL_CONFIG || {}).API_URL;

  async function api(action, data) {
    const url = API();
    if (!url) return { ok: false, error: 'no_api', message: 'البرنامج لسه مش متوصل بالسيرفر (API_URL فاضي في config.js)' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        // text/plain عشان Google Apps Script يقبل الطلب من غير preflight
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action }, data || {})),
        redirect: 'follow'
      });
      return await res.json();
    } catch (e) {
      return { ok: false, error: 'network', message: 'مفيش اتصال بالنت، جرّب تاني' };
    }
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n || 0).toLocaleString('en-US');

  // رابط الموقع نفسه (من غير اسم الصفحة)
  function siteBase() {
    return location.origin + location.pathname.replace(/[^/]*$/, '');
  }
  const inviteUrl = code => siteBase() + '?r=' + encodeURIComponent(code);
  const memberUrl = (code, token) => siteBase() + '?c=' + encodeURIComponent(code) + '&t=' + encodeURIComponent(token);

  // سطر حالة تجميع النقاط في العرض
  function pointsPeriod(o) {
    if (!o || !o.pointsPerFriend) return '';
    if (o.pointsState === 'before') return `تجميع النقاط هيبدأ يوم ${dateAr(o.pointsFrom)}`;
    if (o.pointsState === 'after') return `تجميع النقاط خلص يوم ${dateAr(o.pointsTo)}`;
    return `تجميع النقاط شغال لحد ${dateAr(o.pointsTo)}`;
  }

  // نص الخصم: "خصم 10%" أو "خصم 150 جنيه"
  function discountText(o) {
    if (!o) return '';
    return o.discountType === 'fixed' ? `خصم ${fmt(o.discountValue)} جنيه` : `خصم ${fmt(o.discountValue)}%`;
  }
  function discountDetails(o) {
    if (!o) return '';
    const parts = [];
    if (o.discountType !== 'fixed' && Number(o.maxDiscount) > 0) parts.push(`لحد ${fmt(o.maxDiscount)} جنيه`);
    if (Number(o.minInvoice) > 0) parts.push(`على فاتورة ${fmt(o.minInvoice)} جنيه أو أكتر`);
    return parts.join(' · ');
  }

  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  function dateAr(s, withYear) {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return s;
    return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` + (withYear ? ` ${m[1]}` : '');
  }
  function timeAgo(iso) {
    if (!iso) return 'لسه متعملتش';
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'من ثواني';
    if (s < 3600) return `من ${Math.round(s / 60)} دقيقة`;
    if (s < 86400) return `من ${Math.round(s / 3600)} ساعة`;
    return `من ${Math.round(s / 86400)} يوم`;
  }

  function waLink(text, phone) {
    const p = phone ? String(phone).replace(/\D/g, '').replace(/^0/, '20') : '';
    return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
  }

  let toastTimer;
  function toast(msg, bad) {
    let el = document.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.toggle('bad', !!bad);
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('اتنسخ ✓'); }
    catch (e) {
      const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); toast('اتنسخ ✓'); } catch (_) { toast('مقدرتش أنسخ', true); }
      t.remove();
    }
  }

  window.R = { api, esc, fmt, siteBase, inviteUrl, memberUrl, pointsPeriod, discountText, discountDetails, dateAr, timeAgo, waLink, toast, copy };
})();
