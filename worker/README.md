# Cloudflare Worker لسابقة (الخطة المجانية)

يعطي الموقع: أصواتاً مشتركة بين كل المستخدمين، وسجل أسئلة بلا جواب، وبحثاً عاماً (اختياري)، وقراءة منتديات تحترم robots.txt.
بدونه يعمل الموقع كاملاً على جهاز المستخدم فقط.

## الطريقة أ: لوحة تحكم Cloudflare من المتصفح (الأسهل من الهاتف)
أسماء القوائم قد تتغير قليلاً. فعّل "Desktop site" في المتصفح إن لزم.
1. سجّل في dash.cloudflare.com.
2. Workers & Pages ثم Create ثم Worker. الاسم: `sabiqa-proxy`. اضغط Deploy (بالكود الافتراضي).
3. اضغط Edit code. احذف كل الكود والصق محتوى `worker/src/index.js` كاملاً. اضغط Deploy.
   - من Termux للنسخ: `pkg install termux-api` (مع تطبيق Termux:API) ثم `cat worker/src/index.js | termux-clipboard-set`.
4. أنشئ قاعدة البيانات: Storage & Databases ثم D1 ثم Create database. الاسم: `sabiqa`.
5. افتح القاعدة، تبويب Console، ونفّذ محتوى `worker/schema.sql` (جملة CREATE TABLE واحدة في كل مرة إن رفض الجمع).
6. اربطها بالـWorker: افتح Worker ثم Settings ثم Bindings ثم Add ثم D1 database. اسم المتغير **DB** تماماً، واختر `sabiqa`.
7. المتغيرات: Settings ثم Variables and secrets:
   - `ALLOWED_ORIGIN` (نص) = `https://azizyonas139-sketch.github.io` (بلا مسار وبلا / في النهاية).
   - `BRAVE_KEY` (Secret) = مفتاح Brave Search API. اختياري. بدونه يعمل كل شيء ما عدا "البحث العام" عبر الويب.
8. اضغط Deploy ثم انسخ رابط الـWorker (`https://sabiqa-proxy.xxxx.workers.dev`).
9. تحقق: افتح `رابطك/health` ← يجب أن ترى `{"ok":true,"search":...,"db":true}`.
10. في موقع سابقة: الإعدادات ثم الصق الرابط في خانة Cloudflare Worker ثم حفظ.

## الطريقة ب: wrangler من Termux (قد لا تعمل على الأندرويد، لم تُجرَّب)
    npm i -g wrangler
    export CLOUDFLARE_API_TOKEN=...        # قالب Edit Cloudflare Workers
    export CLOUDFLARE_ACCOUNT_ID=...
    cd worker
    npx wrangler d1 create sabiqa          # ضع database_id الناتج في wrangler.toml
    npx wrangler d1 execute sabiqa --remote --file=schema.sql
    npx wrangler secret put BRAVE_KEY
    npx wrangler deploy

## الخصوصية والحدود
- الأصوات مرتبطة بمعرّف عشوائي مجهول لكل متصفح؛ الأسئلة غير المحلولة تُخزَّن كنص بلا هوية في قاعدتك أنت.
- حدود الخطة المجانية (حسب وثائق Cloudflare التي راجعتُها): 100 ألف طلب يومياً، و10 ملّي ثانية معالج للطلب، و50 طلباً خارجياً لكل استدعاء. تحقق منها عند الإعداد.
- /fetch يرفض: غير https، عناوين IP، localhost والشبكات الداخلية، ما تمنعه robots.txt، وأنواع المحتوى غير النصية، وما يتجاوز 400KB.
- التزييف ممكن: لا يوجد تحقق من هوية المصوّت، ويمكن تزوير Origin من غير المتصفحات. الأصوات تُحسب كأدلة لكنها ليست مصدراً وحيداً للحقيقة.
