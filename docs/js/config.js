// رابط سكريبت Google (Web app) بتاع برنامج الإحالة - بينتهي بـ /exec
// الرابط ده مش سري: كل الطلبات المهمة محمية بباسورد اللوحة أو بمفتاح صفحة العميل.
window.REFERRAL_CONFIG = {
  API_URL: ''
};

// على الجهاز (للتجربة) بنكلم سيرفر التجربة المحلي
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.REFERRAL_CONFIG.API_URL = '/api';
