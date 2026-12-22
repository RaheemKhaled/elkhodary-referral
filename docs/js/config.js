// رابط سكريبت Google (Web app) بتاع برنامج الإحالة - بينتهي بـ /exec
// الرابط ده مش سري: كل الطلبات المهمة محمية بباسورد اللوحة أو بمفتاح صفحة العميل.
window.REFERRAL_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxt79JyTqbKspAPzY15IhJhKISwCn9OVaLbUZfnYAy3lG9arebldPBqoaSmBJK_3TbCTw/exec'
};

// على الجهاز (للتجربة) بنكلم سيرفر التجربة المحلي
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.REFERRAL_CONFIG.API_URL = '/api';
