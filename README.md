# سابقة (Sabiqa) — ابحث عمّا نجح فعلاً

GitHub Pages فقط: ملفات ثابتة، لا خادم. المحرك (`engine/`) يعمل في المتصفح وفي Node بنفس الشيفرة.

## النشر على GitHub Pages
1. أنشئ مستودعاً **عاماً** باسم `sabiqa` (الصفحات في المستودعات الخاصة قد تتطلب خطة مدفوعة — تحقق).
2. من Termux داخل المجلد:
   git init && git add . && git commit -m "init" && git branch -M main
   git remote add origin https://github.com/USERNAME/sabiqa.git && git push -u origin main
3. في المستودع: Settings ثم Pages ثم Source = Deploy from a branch ثم Branch = main و Folder = / (root) ثم Save.
4. بعد دقائق: https://USERNAME.github.io/sabiqa/  (التدقيق: /audit.html)

## Cloudflare Worker (اختياري، يفتح الأصوات المشتركة والبحث العام والمنتديات)
شرح النشر بالتفصيل: worker/README.md. بعد نشره الصق رابطه في إعدادات الموقع.

## المفاتيح (اختيارية، تُحفظ في متصفحك فقط)
- YouTube Data API v3 (Google Cloud Console): يفتح العربية وكل المواضيع. **قيّد المفتاح بـ HTTP referrer = https://USERNAME.github.io/*** .
- Gemini (Google AI Studio): يترجم السؤال العربي لبحث إنجليزي في Stack Exchange.
- بدون مفاتيح: يعمل Stack Exchange للأسئلة المكتوبة بالإنجليزية فقط.

## الاختبار والمقارنة
    node --test                              # 65 اختباراً، لا اعتماديات
    node tools/bench.js eval/dataset.json    # يقارن ترتيب الأدلة بالترتيب بالأصوات/ترتيب البحث (dataset من audit.html)

السجل الكامل والقرارات والحدود: DEVELOPMENT_LOG.md

## بنية المحرك
text, classify (قابل للاستبدال), aggregate, scoring (Wilson), safety, router, store, brain, sources/{stackexchange,youtube}, llm (اختياري), eval.
قاعدة واحدة: لا يُعرض حل إلا إذا أبلغ شخص واحد على الأقل عن نتيجته، وإلا يقول المحرك «لا دليل».

## قيود معروفة
- الأصوات محلية على كل جهاز (لا خادم مشترك على GitHub Pages).
- لم تُجرَّب الاستدعاءات الحية (Stack Exchange, YouTube, Gemini) هنا؛ المنطق مختبَر بردود وهمية.
- مصنِّف التعليقات كلمات مفتاحية (خط أساس). قِس دقته بـ audit.html قبل أن تثق به.
- محتوى Stack Exchange مرخّص CC BY-SA: الاسم والرابط ظاهران في كل دليل.
