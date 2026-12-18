"use strict";

// =====================================================================
// NEW FEATURE: Light / Dark Mode (الوضع الفاتح والداكن)
// ---------------------------------------------------------------------
// الشرح: نضع الخاصية data-theme على عنصر <html> بقيمة "dark" أو "light".
// ملف extras.css يغيّر متغيرات الألوان حسب هذه الخاصية، فيتغير شكل
// الصفحة كلها. نحفظ اختيار المستخدم في localStorage ليبقى بعد إعادة
// فتح الصفحة، وإن لم يوجد اختيار سابق نبدأ بالثيم الداكن الأصلي.
// =====================================================================

const Theme = (() => {
    const STORAGE_KEY = 'easycpu_theme';

    // قراءة الاختيار المحفوظ؛ وإن لم يوجد نبدأ بالثيم الداكن (التصميم الأصلي لـ EasyCPU)
    function initialTheme() {
        let saved = null;
        try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) { /* التخزين غير متاح */ }
        if (saved === 'light' || saved === 'dark') return saved;
        return 'dark';
    }

    // تطبيق الثيم وتحديث شكل الزر ونصه التوضيحي
    function apply(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        const btn = document.getElementById('btn-theme');
        if (btn) {
            btn.textContent = theme === 'dark' ? '☀' : '🌙';   // أيقونة فقط لتوفير مساحة الشريط
            btn.setAttribute('data-tip', theme === 'dark'
                ? 'Switch to Light Mode (bright background, easier in daylight).'
                : 'Switch to Dark Mode (dark background, easier on the eyes at night).');
        }
    }

    // تبديل الثيم الحالي وحفظه
    function toggle() {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        apply(next);
        try { localStorage.setItem(STORAGE_KEY, next); } catch (e) { /* تجاهل */ }
    }

    // نطبّق الثيم مبكراً قبل تحميل باقي الصفحة لتجنب وميض الألوان
    apply(initialTheme());

    document.addEventListener('DOMContentLoaded', () => {
        apply(document.documentElement.getAttribute('data-theme'));
        const btn = document.getElementById('btn-theme');
        if (btn) btn.addEventListener('click', toggle);
    });

    return { toggle, apply };
})();
